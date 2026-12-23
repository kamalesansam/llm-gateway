import { ManualClock } from "../core/clock.ts";
import { createGateway, type GatewayEvent, type KeyConfig, type Outcome } from "../core/gateway.ts";
import type { Provider } from "../core/provider.ts";
import { simulated } from "../providers/simulated.ts";
import { CALLERS, LINES, SCENARIO, type Call, type CallerName } from "./scenario.ts";

/** What happened to one call of the stream. */
export interface Traced extends Call {
  readonly outcome: Outcome;
  readonly status: number;
  /** The provider the call reached, or null when it was held at the gate. */
  readonly line: string | null;
  /** Tokens left in the caller's bucket after the call. Null when there is no gateway. */
  readonly remaining: number | null;
  readonly retryAfterMs: number;
  readonly latencyMs: number;
}

export interface Tally {
  readonly sent: number;
  readonly answered: number;
  readonly held: number;
  readonly refused: number;
}

export interface Replay {
  /** Calls a second allowed for each key, or null when the stream went straight to the providers. */
  readonly rate: number | null;
  readonly calls: readonly Traced[];
  readonly byCaller: Readonly<Record<CallerName, Tally>>;
  readonly total: Tally;
}

function providers(clock: ManualClock): Provider[] {
  return LINES.map((line, index) =>
    simulated({
      name: line.name,
      models: [line.model],
      limit: SCENARIO.providerLimit,
      latency: SCENARIO.providerLatency,
      seed: SCENARIO.seed + index + 1,
      clock,
    }),
  );
}

function tally(calls: readonly Traced[]): Tally {
  const count = (outcome: Outcome) => calls.filter((call) => call.outcome === outcome).length;
  return {
    sent: calls.length,
    answered: count("answered"),
    held: count("held"),
    refused: count("refused"),
  };
}

function summarise(rate: number | null, calls: readonly Traced[]): Replay {
  const byCaller = Object.fromEntries(
    CALLERS.map((caller) => [caller, tally(calls.filter((call) => call.caller === caller))]),
  ) as Record<CallerName, Tally>;
  return { rate, calls, byCaller, total: tally(calls) };
}

/** The stream sent straight to the providers, every caller on the same account. */
export async function replayDirect(stream: readonly Call[]): Promise<Replay> {
  const clock = new ManualClock();
  const lines = providers(clock);
  const calls: Traced[] = [];
  for (const call of stream) {
    clock.set(call.at);
    const line = lines.find((provider) => provider.models.includes(call.model))!;
    const result = await line.complete({
      model: call.model,
      messages: [{ role: "user", content: "Generated call." }],
    });
    calls.push({
      ...call,
      outcome: result.ok ? "answered" : "refused",
      status: result.ok ? 200 : result.status,
      line: line.name,
      remaining: null,
      retryAfterMs: result.ok ? 0 : (result.retryAfterMs ?? 0),
      latencyMs: result.latencyMs,
    });
  }
  return summarise(null, calls);
}

/**
 * The same stream through the gateway: real HTTP requests handed to the same `handle` the server
 * uses, on a clock set to each call's arrival time. The replay's callers do not try again.
 */
export async function replayThroughGateway(stream: readonly Call[], rate: number): Promise<Replay> {
  const clock = new ManualClock();
  const limit = { capacity: rate * SCENARIO.burstSeconds, refillPerSecond: rate };
  const keys = new Map<string, KeyConfig>(
    CALLERS.map((caller) => [`replay-${caller}`, { name: caller, limit }]),
  );
  let last: GatewayEvent | undefined;
  const gateway = createGateway({
    keys,
    providers: providers(clock),
    clock,
    onEvent: (event) => (last = event),
  });
  const calls: Traced[] = [];
  for (const call of stream) {
    clock.set(call.at);
    last = undefined;
    await gateway.handle(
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
    );
    const event = last as GatewayEvent | undefined;
    if (!event) throw new Error(`call ${call.id} left no event`);
    calls.push({
      ...call,
      outcome: event.outcome,
      status: event.status,
      line: event.provider,
      remaining: event.remaining,
      retryAfterMs: event.retryAfterMs,
      latencyMs: event.latencyMs,
    });
  }
  return summarise(rate, calls);
}
