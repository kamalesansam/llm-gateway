import type { BreakerConfig } from "../core/breaker.ts";
import { ManualClock } from "../core/clock.ts";
import { createGateway, type GatewayEvent, type KeyConfig, type Outcome } from "../core/gateway.ts";
import type { Provider } from "../core/provider.ts";
import type { Skip, Try } from "../core/route.ts";
import { simulated } from "../providers/simulated.ts";
import { mulberry32 } from "./random.ts";
import { CALLERS, LINES, SCENARIO, type Call, type CallerName } from "./scenario.ts";

/** What happened to one call of the stream. */
export interface Traced extends Call {
  readonly outcome: Outcome;
  /** The provider that answered, or the last one tried. Null when the call was held at the gate. */
  readonly line: string | null;
  /** Every time the call was sent to a provider. */
  readonly tries: readonly Try[];
  /** Every provider the call passed over because its breaker was open. */
  readonly skips: readonly Skip[];
  /** Tokens left in the caller's bucket after the call. Null when there is no gateway. */
  readonly remaining: number | null;
  readonly retryAfterMs: number;
  /** From the call's arrival to its answer. */
  readonly latencyMs: number;
}

export interface Tally {
  readonly sent: number;
  readonly answered: number;
  /** Those of the answered that needed more than one try. */
  readonly rescued: number;
  readonly held: number;
  readonly refused: number;
  readonly failed: number;
}

/** A spell in which a provider's breaker let nothing through but its probes. */
export interface Closure {
  readonly line: string;
  readonly fromMs: number;
  /** When a probe was answered, or null if none was before the replay ended. */
  readonly toMs: number | null;
}

export interface Replay {
  /** Calls a second allowed for each key, or null when the stream went straight to the providers. */
  readonly rate: number | null;
  readonly calls: readonly Traced[];
  readonly closures: readonly Closure[];
  readonly byCaller: Readonly<Record<CallerName, Tally>>;
  readonly total: Tally;
}

export const rescued = (call: Traced): boolean =>
  call.outcome === "answered" && call.tries.length > 1;

function providers(clock: ManualClock): Provider[] {
  return LINES.map((line, index) =>
    simulated({
      name: line.name,
      models: LINES.map(({ model }) => model),
      limit: SCENARIO.providerLimit,
      latency: SCENARIO.providerLatency,
      trouble: SCENARIO.trouble[line.name],
      seed: SCENARIO.seed + index + 1,
      clock,
    }),
  );
}

export function tally(calls: readonly Traced[]): Tally {
  const count = (outcome: Outcome) => calls.filter((call) => call.outcome === outcome).length;
  return {
    sent: calls.length,
    answered: count("answered"),
    rescued: calls.filter(rescued).length,
    held: count("held"),
    refused: count("refused"),
    failed: count("failed"),
  };
}

/**
 * Plays the stream on a clock that `send` shares: each call starts at its arrival time, while the
 * calls before it may still be waiting for their answers. `send` says when a call has reached a
 * provider or been turned away, because reading a request's body is the one step that does not run
 * on that clock.
 */
async function play(
  rate: number | null,
  clock: ManualClock,
  stream: readonly Call[],
  send: (call: Call) => { settled: Promise<Traced>; started: Promise<unknown> },
): Promise<Omit<Replay, "closures">> {
  const pending: Promise<Traced>[] = [];
  for (const call of stream) {
    await clock.advanceTo(call.at);
    const { settled, started } = send(call);
    pending.push(settled);
    await Promise.race([settled, started]);
  }
  const calls = await clock.run(Promise.all(pending));
  const byCaller = Object.fromEntries(
    CALLERS.map((caller) => [caller, tally(calls.filter((call) => call.caller === caller))]),
  ) as Record<CallerName, Tally>;
  return { rate, calls, byCaller, total: tally(calls) };
}

/** The stream sent straight to the providers, every caller on the same account, one try for each call. */
export async function replayDirect(stream: readonly Call[]): Promise<Replay> {
  const clock = new ManualClock();
  const lines = providers(clock);
  const home = new Map<string, Provider>(LINES.map((line, index) => [line.model, lines[index]!]));
  const played = await play(null, clock, stream, (call) => {
    const line = home.get(call.model)!;
    const settled = line
      .complete({ model: call.model, messages: [{ role: "user", content: "Generated call." }] })
      .then((result): Traced => {
        const outcome = result.ok ? "answered" : result.status === 429 ? "refused" : "failed";
        const { latencyMs } = result;
        const status = result.ok ? 200 : result.status;
        return {
          ...call,
          outcome,
          line: line.name,
          skips: [],
          tries: [{ at: call.at, provider: line.name, outcome, status, latencyMs }],
          remaining: null,
          retryAfterMs: result.ok ? 0 : (result.retryAfterMs ?? 0),
          latencyMs,
        };
      });
    return { settled, started: Promise.resolve() };
  });
  return { ...played, closures: [] };
}

/**
 * The same stream through the gateway: real HTTP requests handed to the same `handle` the server
 * uses, on a clock that only the replay moves. The replay's callers do not try again themselves.
 * With `breaker` null, no provider is ever left alone.
 */
export async function replayThroughGateway(
  stream: readonly Call[],
  rate: number,
  breaker: BreakerConfig | null = SCENARIO.breaker,
): Promise<Replay> {
  const clock = new ManualClock();
  const limit = { capacity: rate * SCENARIO.burstSeconds, refillPerSecond: rate };
  const keys = new Map<string, KeyConfig>(
    CALLERS.map((caller) => [`replay-${caller}`, { name: caller, limit }]),
  );
  let reached = () => {};
  const watched = providers(clock).map((provider): Provider => ({
    ...provider,
    complete: (request, signal) => {
      reached();
      return provider.complete(request, signal);
    },
  }));
  // An app sends one call at a time, so its name and the arrival time tell every event apart.
  const events = new Map<string, GatewayEvent>();
  const closures: Closure[] = [];
  const gateway = createGateway({
    keys,
    providers: watched,
    routes: new Map(
      LINES.map((line) => [
        line.model,
        [line.name, ...LINES.filter((other) => other !== line).map((other) => other.name)],
      ]),
    ),
    policy: SCENARIO.policy,
    breaker,
    onBreaker: ({ at, provider, from, to }) => {
      if (from === "closed") closures.push({ line: provider, fromMs: at, toMs: null });
      if (to !== "closed") return;
      const open = closures.findIndex((each) => each.line === provider && each.toMs === null);
      closures[open] = { ...closures[open]!, toMs: at };
    },
    random: mulberry32(SCENARIO.seed),
    clock,
    onEvent: (event) => events.set(`${event.key} ${event.at}`, event),
  });
  const played = await play(rate, clock, stream, (call) => {
    const started = new Promise<void>((resolve) => (reached = resolve));
    const settled = gateway
      .handle(
        new Request("http://gateway.invalid/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: `Bearer replay-${call.caller}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: call.model,
            messages: [{ role: "user", content: "Generated call." }],
          }),
        }),
      )
      .then((): Traced => {
        const event = events.get(`${call.caller} ${call.at}`);
        if (!event) throw new Error(`call ${call.id} left no event`);
        const { outcome, provider, tries, skips, remaining, retryAfterMs, latencyMs } = event;
        const how = { outcome, line: provider, tries, skips };
        return { ...call, ...how, remaining, retryAfterMs, latencyMs };
      });
    return { settled, started };
  });
  return { ...played, closures };
}
