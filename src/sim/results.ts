import {
  replayDirect,
  replayThroughGateway,
  tally,
  type Replay,
  type Tally,
  type Traced,
} from "./replay.ts";
import { generateStream, LINES, SCENARIO, type CallerName } from "./scenario.ts";

/** The two apps that keep an even pace, taken together: the ones the gateway is there to protect. */
export interface Steady extends Tally {
  /** Answered calls as a share of those sent, to three places. */
  readonly successRate: number;
  /** Of the answered calls, from arrival to answer. */
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly slowestMs: number;
}

/** What the scripted outage cost, for the calls that asked for that provider while it was down. */
export interface OutageCost {
  readonly calls: number;
  /** Tries sent to the provider while it was down. Not one could be answered. */
  readonly wastedTries: number;
  /** Times a call passed over the provider, over the whole stream. */
  readonly skips: number;
  /** Those of the skips that came after the provider was back. */
  readonly lateSkips: number;
  /** From arrival to answer. */
  readonly medianMs: number;
  readonly slowestMs: number;
  /** When the provider was left alone, or null when it never was. */
  readonly closedFromMs: number | null;
  readonly closedToMs: number | null;
}

export interface Summary {
  readonly rate: number | null;
  readonly byCaller: Readonly<Record<CallerName, Tally>>;
  readonly total: Tally;
  readonly steady: Steady;
}

/** The counts the page and the README quote. The calls themselves are rebuilt from the seed. */
export interface Results {
  readonly what: string;
  readonly scenario: typeof SCENARIO;
  readonly calls: number;
  readonly direct: Summary;
  readonly gateway: readonly Summary[];
  /** The default rate, with the breakers on and with them off. */
  readonly outage: {
    readonly line: string;
    readonly withBreaker: OutageCost;
    readonly withoutBreaker: OutageCost;
  };
}

/** The smallest value that at least this share of the sorted values does not exceed (nearest rank). */
function percentile(sorted: readonly number[], share: number): number {
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
}

export function steadyApps(calls: readonly Traced[]): Steady {
  const steady = calls.filter((call) => call.caller !== SCENARIO.burst.caller);
  const counts = tally(steady);
  const waits = steady
    .filter((call) => call.outcome === "answered")
    .map((call) => call.latencyMs)
    .toSorted((a, b) => a - b);
  return {
    ...counts,
    successRate: Math.round((counts.answered / counts.sent) * 1000) / 1000,
    medianMs: percentile(waits, 0.5),
    p95Ms: percentile(waits, 0.95),
    slowestMs: percentile(waits, 1),
  };
}

export const OUTAGE = { line: LINES[0], ...SCENARIO.trouble["Line A"][0]! };

export function outageCost({ calls, closures }: Replay): OutageCost {
  const { line, fromMs, toMs } = OUTAGE;
  const during = (at: number) => at >= fromMs && at < toMs;
  const hit = calls.filter((call) => call.model === line.model && during(call.at));
  const waits = hit.map((call) => call.latencyMs).toSorted((a, b) => a - b);
  const skips = calls.flatMap((call) => call.skips).filter((skip) => skip.provider === line.name);
  const closure = closures.find((each) => each.line === line.name);
  return {
    calls: hit.length,
    wastedTries: calls
      .flatMap((call) => call.tries)
      .filter((each) => each.provider === line.name && during(each.at)).length,
    skips: skips.length,
    lateSkips: skips.filter((skip) => skip.at >= toMs).length,
    medianMs: percentile(waits, 0.5),
    slowestMs: percentile(waits, 1),
    closedFromMs: closure?.fromMs ?? null,
    closedToMs: closure?.toMs ?? null,
  };
}

const summary = ({ rate, calls, byCaller, total }: Replay): Summary => ({
  rate,
  byCaller,
  total,
  steady: steadyApps(calls),
});

export async function buildResults(): Promise<Results> {
  const stream = generateStream();
  const gateway: Summary[] = [];
  for (const rate of SCENARIO.rates)
    gateway.push(summary(await replayThroughGateway(stream, rate)));
  return {
    what: "A seeded stream of generated calls replayed against two simulated providers with scripted trouble, straight and through the gateway. Rebuilt by npm run replay.",
    scenario: SCENARIO,
    calls: stream.length,
    direct: summary(await replayDirect(stream)),
    gateway,
    outage: {
      line: OUTAGE.line.name,
      withBreaker: outageCost(await replayThroughGateway(stream, SCENARIO.defaultRate)),
      withoutBreaker: outageCost(await replayThroughGateway(stream, SCENARIO.defaultRate, null)),
    },
  };
}
