import type { BreakerConfig } from "../core/breaker.ts";
import type { BudgetConfig } from "../core/budget.ts";
import { NANOS_PER_DOLLAR, PRICE_TABLE } from "../core/prices.ts";
import type { RetryPolicy } from "../core/route.ts";
import type { Trouble } from "../providers/simulated.ts";
import { mulberry32 } from "./random.ts";

/** One generated call: when it arrives, who sends it and which model it asks for. */
export interface Call {
  readonly id: number;
  /** Milliseconds from the start of the stream. */
  readonly at: number;
  readonly caller: CallerName;
  readonly model: string;
}

export const CALLERS = ["helpdesk", "search", "nightly-batch"] as const;
export type CallerName = (typeof CALLERS)[number];

/** Both lines serve both models. Each is the first choice for one and the fallback for the other. */
export const LINES = [
  { name: "Line A", model: "atlas-large" },
  { name: "Line B", model: "brook-small" },
] as const;
export type LineName = (typeof LINES)[number]["name"];

/** What goes wrong at each provider. Set by hand, clear of the burst, so each effect can be seen alone. */
const TROUBLE: Record<LineName, readonly Trouble[]> = {
  "Line A": [{ kind: "down", fromMs: 18_000, toMs: 23_000 }],
  "Line B": [
    { kind: "slow", fromMs: 2000, toMs: 5000, latencyMs: 8000 },
    { kind: "flaky", fromMs: 25_000, toMs: 29_000, share: 0.5 },
  ],
};

const POLICY: RetryPolicy = {
  triesPerProvider: 2,
  baseDelayMs: 200,
  maxDelayMs: 1000,
  timeoutMs: 2000,
};

/** Short, to fit a stream of 30 seconds. The gateway's own default waits 30 seconds. */
const BREAKER: BreakerConfig = { failures: 3, openMs: 2000 };

/** How long each app's calls are: the tokens it sends, and the most it lets an answer run to. */
const SIZES: Record<CallerName, { promptTokens: number; maxTokens: number }> = {
  helpdesk: { promptTokens: 600, maxTokens: 300 },
  search: { promptTokens: 250, maxTokens: 80 },
  "nightly-batch": { promptTokens: 3000, maxTokens: 500 },
};

/** The invented models cost what two real ones do, so the sums are of a real size. */
const PRICED_AS = {
  "atlas-large": "gpt-6.2-sol",
  "brook-small": "gpt-6-luna",
} as const satisfies Record<(typeof LINES)[number]["model"], keyof typeof PRICE_TABLE.models>;

/** Ten cents, for a period longer than the stream. Set before the replay was run with it. */
const BUDGET: BudgetConfig = { limitNanos: NANOS_PER_DOLLAR / 10, periodMs: 60_000 };

/** Every figure of the generated stream in one place. The page and the README quote these. */
export const SCENARIO = {
  seed: 20261223,
  durationMs: 30_000,
  /** Two apps that call at a steady pace for the whole stream, each on its own model. */
  steady: [
    { caller: "helpdesk", model: "atlas-large", everyMs: 1000, jitterMs: 200 },
    { caller: "search", model: "brook-small", everyMs: 750, jitterMs: 150 },
  ],
  /** One job that sends a burst, alternating between the two models. */
  burst: { caller: "nightly-batch", fromMs: 8000, toMs: 16_000, calls: 96 },
  sizes: SIZES,
  pricedAs: PRICED_AS,
  /** Used only in the comparison that is about budgets. Everywhere else no key has one. */
  budget: { caller: "nightly-batch", ...BUDGET },
  /** Each simulated provider's own limit, shared by every caller. */
  providerLimit: { capacity: 5, refillPerSecond: 2.5 },
  providerLatency: { minMs: 300, maxMs: 900 },
  trouble: TROUBLE,
  policy: POLICY,
  breaker: BREAKER,
  /** A key's bucket holds this many seconds of its rate. */
  burstSeconds: 4,
  /** The per-key rates the page offers, in calls a second. The page opens on `defaultRate`. */
  rates: [1, 2, 5],
  defaultRate: 2,
} as const;

/** The stream, in arrival order. The same seed always gives the same calls. */
export function generateStream(): Call[] {
  const random = mulberry32(SCENARIO.seed);
  const calls: Omit<Call, "id">[] = [];
  for (const app of SCENARIO.steady) {
    for (let slot = app.everyMs / 2; slot < SCENARIO.durationMs; slot += app.everyMs) {
      const at = Math.round(slot + (random() * 2 - 1) * app.jitterMs);
      calls.push({ at, caller: app.caller, model: app.model });
    }
  }
  const { burst } = SCENARIO;
  for (let n = 0; n < burst.calls; n += 1) {
    const at = Math.round(burst.fromMs + random() * (burst.toMs - burst.fromMs));
    calls.push({ at, caller: burst.caller, model: LINES[n % LINES.length]!.model });
  }
  return calls
    .toSorted((a, b) => a.at - b.at || CALLERS.indexOf(a.caller) - CALLERS.indexOf(b.caller))
    .map((call, id) => ({ id, ...call }));
}
