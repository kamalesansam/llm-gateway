import {
  budgetAt,
  charge,
  freshBudget,
  left,
  reserve,
  resetsAt,
  type BudgetConfig,
  type BudgetState,
  type Reserved,
} from "./budget.ts";
import type { Clock } from "./clock.ts";
import type { TokenCount } from "./prices.ts";

/** Everything one key has used since the gateway started. */
export interface Usage extends TokenCount {
  readonly answered: number;
  readonly costNanos: number;
  /** Answers with no cost in `costNanos`: no price is known for the model or its tier, or no count came. */
  readonly uncosted: number;
  /**
   * Tries with no usable answer that the provider may still bill: given up at the timeout, cut off
   * when the caller hung up, or answered with something that could not be read. They are not in `costNanos`, and a budget pays the most each could cost.
   */
  readonly abandoned: number;
}

export const NO_USAGE: Usage = {
  answered: 0,
  promptTokens: 0,
  completionTokens: 0,
  costNanos: 0,
  uncosted: 0,
  abandoned: 0,
};

/** What one call used. */
export interface Used {
  readonly answered: boolean;
  /** Null when no answer came, or the provider sent no count with it. */
  readonly tokens: TokenCount | null;
  /** Null when it is not known. */
  readonly costNanos: number | null;
  readonly abandoned: number;
}

export function addUsage(usage: Usage, used: Used): Usage {
  return {
    answered: usage.answered + (used.answered ? 1 : 0),
    promptTokens: usage.promptTokens + (used.tokens?.promptTokens ?? 0),
    completionTokens: usage.completionTokens + (used.tokens?.completionTokens ?? 0),
    costNanos: usage.costNanos + (used.costNanos ?? 0),
    uncosted: usage.uncosted + (used.answered && used.costNanos === null ? 1 : 0),
    abandoned: usage.abandoned + used.abandoned,
  };
}

/** The usage and the budget of every key, kept in memory. */
export class Ledger {
  private readonly usages = new Map<string, Usage>();
  private readonly budgets = new Map<string, BudgetState>();
  private readonly clock: Clock;

  constructor(clock: Clock) {
    this.clock = clock;
  }

  reserve(name: string, config: BudgetConfig, most: number): Reserved {
    const result = reserve(this.stored(name), config, most, this.clock.now());
    this.budgets.set(name, result.state);
    return result;
  }

  charge(name: string, config: BudgetConfig, setAside: number, cost: number): void {
    const state = charge(this.stored(name), config, setAside, cost, this.clock.now());
    this.budgets.set(name, state);
  }

  record(name: string, used: Used): void {
    this.usages.set(name, addUsage(this.usage(name), used));
  }

  usage(name: string): Usage {
    return this.usages.get(name) ?? NO_USAGE;
  }

  /** The key's budget now, with what is left of it and when it starts again. */
  budget(name: string, config: BudgetConfig) {
    const state = budgetAt(this.stored(name), config, this.clock.now());
    return { ...state, left: left(state, config), resetsAt: resetsAt(state, config) };
  }

  private stored(name: string): BudgetState {
    return this.budgets.get(name) ?? freshBudget;
  }
}
