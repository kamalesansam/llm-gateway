import type { Clock } from "./clock.ts";

export interface BreakerConfig {
  /** This many failures in a row open the breaker. */
  readonly failures: number;
  /** An open breaker lets nothing through for this long. Then one call goes through as a probe. */
  readonly openMs: number;
}

export const DEFAULT_BREAKER: BreakerConfig = { failures: 5, openMs: 30_000 };

/**
 * Closed lets calls through and counts the failures in a row. Open lets none through until its time
 * is up. Half-open has one probe out and waits to hear how it went.
 *
 * `turn` goes up with every change of kind, so the result of a call sent before the change can be
 * told from one sent after it.
 */
export type BreakerState =
  | { readonly kind: "closed"; readonly turn: number; readonly failures: number }
  | { readonly kind: "open"; readonly turn: number; readonly until: number }
  | { readonly kind: "half-open"; readonly turn: number };

/**
 * What a try says about its provider: it answered, it is in trouble, or nothing at all, because the
 * caller went away before it was over.
 */
export type Verdict = "up" | "down" | "unknown";

export const closedBreaker: BreakerState = { kind: "closed", turn: 0, failures: 0 };

export function checkBreaker({ failures, openMs }: BreakerConfig): void {
  if (!Number.isInteger(failures) || failures < 1)
    throw new RangeError(`failures must be a whole number of 1 or more, got ${failures}`);
  if (!(openMs > 0)) throw new RangeError(`openMs must be above 0, got ${openMs}`);
}

export function wouldAdmit(state: BreakerState, now: number): boolean {
  return state.kind === "closed" || (state.kind === "open" && now >= state.until);
}

/** Asks to send one try. The first one after an open breaker's time is up becomes the probe. */
export function admit(
  state: BreakerState,
  now: number,
): { readonly state: BreakerState; readonly allowed: boolean } {
  if (!wouldAdmit(state, now)) return { state, allowed: false };
  if (state.kind === "closed") return { state, allowed: true };
  return { state: { kind: "half-open", turn: state.turn + 1 }, allowed: true };
}

/**
 * Records how a try went. `turn` is the state's turn when the try was admitted: a result that
 * belongs to an earlier turn is old news and changes nothing.
 */
export function settle(
  state: BreakerState,
  config: BreakerConfig,
  verdict: Verdict,
  turn: number,
  now: number,
): BreakerState {
  if (turn !== state.turn || state.kind === "open") return state;
  const open = (until: number): BreakerState => ({ kind: "open", turn: turn + 1, until });
  if (state.kind === "half-open") {
    if (verdict === "up") return { kind: "closed", turn: turn + 1, failures: 0 };
    // A probe that told us nothing leaves the breaker open, and the next call is the probe.
    return open(verdict === "down" ? now + config.openMs : now);
  }
  if (verdict === "unknown") return state;
  const failures = verdict === "up" ? 0 : state.failures + 1;
  return failures >= config.failures ? open(now + config.openMs) : { ...state, failures };
}

/** The wait to suggest while a probe is out, when no one knows yet how it will end. */
const PROBE_WAIT_MS = 1000;

export interface BreakerEvent {
  readonly at: number;
  readonly provider: string;
  readonly from: BreakerState["kind"];
  readonly to: BreakerState["kind"];
}

/** One breaker for each provider, shared by every key and model that uses it. */
export class Breakers {
  private readonly states = new Map<string, BreakerState>();
  private readonly config: BreakerConfig;
  private readonly clock: Clock;
  private readonly onChange: ((event: BreakerEvent) => void) | undefined;

  constructor(config: BreakerConfig, clock: Clock, onChange?: (event: BreakerEvent) => void) {
    checkBreaker(config);
    this.config = config;
    this.clock = clock;
    this.onChange = onChange;
  }

  wouldAdmit(provider: string): boolean {
    return wouldAdmit(this.state(provider), this.clock.now());
  }

  /** The turn to settle the try with, or null when the provider is to be skipped. */
  admit(provider: string): number | null {
    const { state, allowed } = admit(this.state(provider), this.clock.now());
    this.move(provider, state);
    return allowed ? state.turn : null;
  }

  settle(provider: string, turn: number, verdict: Verdict): void {
    const now = this.clock.now();
    this.move(provider, settle(this.state(provider), this.config, verdict, turn, now));
  }

  /** How long a caller should wait before a provider that is being left alone may be up. */
  waitMs(provider: string): number {
    const state = this.state(provider);
    if (state.kind === "half-open") return PROBE_WAIT_MS;
    return state.kind === "open" ? Math.max(0, state.until - this.clock.now()) : 0;
  }

  private state(provider: string): BreakerState {
    return this.states.get(provider) ?? closedBreaker;
  }

  private move(provider: string, to: BreakerState): void {
    const from = this.state(provider);
    this.states.set(provider, to);
    if (from.kind !== to.kind)
      this.onChange?.({ at: this.clock.now(), provider, from: from.kind, to: to.kind });
  }
}
