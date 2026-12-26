/**
 * A spending limit as pure functions. Before a call is sent, the most it could cost is set aside.
 * When its answer is in, that is given back and the real cost is charged. So calls that are out at
 * the same time cannot pass the limit together.
 *
 * All amounts are whole nanodollars.
 */
export interface BudgetConfig {
  readonly limitNanos: number;
  /** The budget starts again each period, counted from the clock's zero: 86,400,000 is a UTC day. */
  readonly periodMs: number;
}

export interface BudgetState {
  /** Which period `spent` belongs to. */
  readonly period: number;
  readonly spent: number;
  /** Set aside for calls that are still out. It outlives the period. */
  readonly held: number;
}

/** From midnight to midnight, UTC. */
export const DAY_MS = 86_400_000;

export const freshBudget: BudgetState = { period: 0, spent: 0, held: 0 };

export function checkBudget({ limitNanos, periodMs }: BudgetConfig): void {
  if (!Number.isSafeInteger(limitNanos) || limitNanos <= 0)
    throw new RangeError(`limitNanos must be a whole number above 0, got ${limitNanos}`);
  if (!(periodMs > 0)) throw new RangeError(`periodMs must be above 0, got ${periodMs}`);
}

/** The budget as it stands at `now`: a new period starts with nothing spent. */
export function budgetAt(state: BudgetState, config: BudgetConfig, now: number): BudgetState {
  const period = Math.floor(now / config.periodMs);
  return period > state.period ? { ...state, period, spent: 0 } : state;
}

export const left = (state: BudgetState, config: BudgetConfig): number =>
  Math.max(0, config.limitNanos - state.spent - state.held);

export const resetsAt = (state: BudgetState, config: BudgetConfig): number =>
  (state.period + 1) * config.periodMs;

export interface Reserved {
  readonly state: BudgetState;
  readonly allowed: boolean;
  /** What the call had to fit into. */
  readonly leftNanos: number;
  /** How long until the call may fit, or null when it is larger than the whole budget. */
  readonly retryAfterMs: number | null;
  /** True when only calls that are still out stand in the way, so trying again soon may work. */
  readonly soon: boolean;
}

/** The wait to suggest when only the calls still out stand in the way: most cost less than was set aside. */
const SETTLE_WAIT_MS = 1000;

/** Sets `most` aside for one call, or says why not. */
export function reserve(
  before: BudgetState,
  config: BudgetConfig,
  most: number,
  now: number,
): Reserved {
  const state = budgetAt(before, config, now);
  const leftNanos = left(state, config);
  if (most <= leftNanos) {
    const held = state.held + most;
    return { state: { ...state, held }, allowed: true, leftNanos, retryAfterMs: 0, soon: false };
  }
  const soon = state.spent + most <= config.limitNanos;
  let retryAfterMs: number | null = null;
  if (soon) retryAfterMs = SETTLE_WAIT_MS;
  else if (most <= config.limitNanos) retryAfterMs = resetsAt(state, config) - now;
  return { state, allowed: false, leftNanos, retryAfterMs, soon };
}

/** Gives back what was set aside for a call, and charges what it cost. */
export function charge(
  before: BudgetState,
  config: BudgetConfig,
  setAside: number,
  cost: number,
  now: number,
): BudgetState {
  const state = budgetAt(before, config, now);
  return { ...state, held: state.held - setAside, spent: state.spent + cost };
}
