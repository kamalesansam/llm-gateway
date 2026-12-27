import { mulberry32 } from "../sim/random.ts";

export interface LoadSettings {
  readonly seed: number;
  /** Each round drives both servers, and every other round starts with the other one. */
  readonly rounds: number;
  readonly warmUpSeconds: number;
  /** For the time added to a call: calls sent at their own moments, however slow the answers are. */
  readonly steady: { readonly perSecond: number; readonly seconds: number };
  /** For the most it can carry: this many callers, each sending its next call when it has an answer. */
  readonly flatOut: { readonly callers: number; readonly seconds: number };
  readonly promptChars: number;
  readonly maxTokens: number;
}

/**
 * Everything the load test is set to. The load itself was chosen before the first run. After it the
 * spells were made shorter, so that a run takes about a minute. Nothing was tuned to its result.
 */
export const LOAD: LoadSettings = {
  seed: 20261227,
  rounds: 5,
  warmUpSeconds: 2,
  steady: { perSecond: 500, seconds: 5 },
  flatOut: { callers: 32, seconds: 2 },
  /** The size of a help desk call in the replay, at four characters for each token. */
  promptChars: 2400,
  maxTokens: 300,
};

export interface Percentiles {
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
}

/** The middle round of an odd number of them, with the lowest and the highest beside it. */
export interface Spread {
  readonly median: number;
  readonly low: number;
  readonly high: number;
}

export interface Round {
  readonly latencyMs: Percentiles;
  readonly callsPerSecond: number;
  /** The share of the flat-out spell in which the server's one thread was busy. */
  readonly busy: number;
}

export interface TargetResult {
  readonly latencyMs: Readonly<Record<keyof Percentiles, Spread>>;
  readonly callsPerSecond: Spread;
  readonly busy: Spread;
  readonly rounds: readonly Round[];
}

export interface LoadResults {
  readonly measuredOn: string;
  readonly machine: {
    readonly cpu: string;
    readonly cores: number;
    readonly system: string;
    readonly node: string;
  };
  /** The workflow run that measured it, or null when it was run by hand. */
  readonly run: string | null;
  readonly settings: LoadSettings;
  /** Straight to the stand-in provider, which reads each call and sends back a fixed answer at once. */
  readonly direct: TargetResult;
  /** The same calls through the gateway to the same provider. */
  readonly gateway: TargetResult;
}

/** The smallest reading that at least `share` of all readings do not pass (nearest rank). */
export function percentile(sorted: ArrayLike<number>, share: number): number {
  if (sorted.length === 0) throw new RangeError("no readings");
  if (!(share > 0 && share <= 1)) throw new RangeError(`share must be in (0, 1], got ${share}`);
  return sorted[Math.ceil(share * sorted.length) - 1]!;
}

export function percentiles(readings: readonly number[]): Percentiles {
  const sorted = Float64Array.from(readings).sort();
  return {
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
  };
}

/** When each call is sent, in milliseconds. The gaps are random, as they are when callers do not know of each other. */
export function arrivals(seed: number, perSecond: number, seconds: number): number[] {
  const random = mulberry32(seed);
  const times: number[] = [];
  const gap = () => (-Math.log(1 - random()) * 1000) / perSecond;
  for (let at = gap(); at < seconds * 1000; at += gap()) times.push(at);
  return times;
}

const rounded = (value: number) => Number(value.toFixed(3));

function spread(values: readonly number[]): Spread {
  const sorted = values.toSorted((a, b) => a - b);
  return {
    median: rounded(percentile(sorted, 0.5)),
    low: rounded(sorted[0]!),
    high: rounded(sorted.at(-1)!),
  };
}

export function summarise(rounds: readonly Round[]): TargetResult {
  const over = (read: (round: Round) => number) => spread(rounds.map(read));
  return {
    latencyMs: {
      p50: over((round) => round.latencyMs.p50),
      p95: over((round) => round.latencyMs.p95),
      p99: over((round) => round.latencyMs.p99),
    },
    callsPerSecond: over((round) => round.callsPerSecond),
    busy: over((round) => round.busy),
    rounds: rounds.map(({ latencyMs: { p50, p95, p99 }, callsPerSecond, busy }) => ({
      latencyMs: { p50: rounded(p50), p95: rounded(p95), p99: rounded(p99) },
      callsPerSecond: rounded(callsPerSecond),
      busy: rounded(busy),
    })),
  };
}
