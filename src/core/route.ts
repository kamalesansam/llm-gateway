import type { Breakers, Verdict } from "./breaker.ts";
import type { Clock } from "./clock.ts";
import type { Provider, ProviderResult } from "./provider.ts";
import type { ChatRequest } from "./schema.ts";

export interface RetryPolicy {
  /** The most times one call is sent to one provider. */
  readonly triesPerProvider: number;
  /** The first retry waits up to this long, and each one after it up to twice as long. */
  readonly baseDelayMs: number;
  /** No wait is longer than this. A provider that asks for a longer one is left for the next. */
  readonly maxDelayMs: number;
  /** A try with no answer after this long is abandoned. */
  readonly timeoutMs: number;
}

export const DEFAULT_POLICY: RetryPolicy = {
  triesPerProvider: 2,
  baseDelayMs: 200,
  maxDelayMs: 2000,
  timeoutMs: 30_000,
};

export type TryOutcome = "answered" | "refused" | "failed" | "timed-out";

/** One time a call was sent to a provider. */
export interface Try {
  readonly at: number;
  readonly provider: string;
  readonly outcome: TryOutcome;
  readonly status: number;
  readonly latencyMs: number;
  /** True for a try with no usable answer that the provider may have done the work for. */
  readonly mayBeBilled?: boolean;
}

/** One time a call passed over a provider, because its breaker was open. */
export interface Skip {
  readonly at: number;
  readonly provider: string;
  /** How many tries the call had made by then, since a try and a skip can share a millisecond. */
  readonly afterTries: number;
}

export interface Routed {
  /** The answer, or the last failure when no provider answered. */
  readonly result: ProviderResult;
  /** Empty when every provider was passed over. */
  readonly tries: readonly Try[];
  readonly skips: readonly Skip[];
}

export interface RouteContext {
  readonly clock: Clock;
  readonly policy: RetryPolicy;
  /** Without them, every provider is tried however often it failed. */
  readonly breakers?: Breakers | undefined;
  /** A number from 0 up to 1, for the jitter. */
  readonly random: () => number;
  /** Aborts when the caller has gone away. */
  readonly signal?: AbortSignal;
}

export function checkPolicy(policy: RetryPolicy): void {
  if (!Number.isInteger(policy.triesPerProvider) || policy.triesPerProvider < 1)
    throw new RangeError(
      `triesPerProvider must be a whole number of 1 or more, got ${policy.triesPerProvider}`,
    );
  if (!(policy.timeoutMs > 0))
    throw new RangeError(`timeoutMs must be above 0, got ${policy.timeoutMs}`);
  if (!(policy.baseDelayMs >= 0) || !(policy.maxDelayMs >= 0))
    throw new RangeError("the delays must be 0 or more");
}

/**
 * Exponential backoff with full jitter: a random wait between 0 and a ceiling that doubles with
 * each retry, so calls that failed together do not come back together. `retry` counts from 0.
 */
export function backoffMs(policy: RetryPolicy, retry: number, random: () => number): number {
  return Math.round(random() * Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** retry));
}

/** Trouble at the provider, which another try may get past. Any other 4xx is the request's own fault. */
function worthAnotherTry(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/** A provider that turns a call down is still up: only trouble and silence count against it. */
function verdictOn(result: ProviderResult, signal: AbortSignal | undefined): Verdict {
  if (result.ok) return "up";
  if (signal?.aborted) return "unknown";
  return result.status !== 429 && worthAnotherTry(result.status) ? "down" : "up";
}

const TIMED_OUT = 504;
const UNAVAILABLE = 503;

async function sendOnce(
  provider: Provider,
  request: ChatRequest,
  { clock, policy, signal }: RouteContext,
): Promise<{ result: ProviderResult; tried: Try }> {
  const at = clock.now();
  const abandon = new AbortController();
  const stopTimer = new AbortController();
  const answer = provider
    .complete(request, signal ? AbortSignal.any([signal, abandon.signal]) : abandon.signal)
    .catch((): ProviderResult => ({
      ok: false,
      status: 0,
      message: `could not reach ${provider.name}`,
      latencyMs: clock.now() - at,
    }));
  const timeout = clock.sleep(policy.timeoutMs, stopTimer.signal).then(() => null);
  const first = await Promise.race([answer, timeout]);
  stopTimer.abort();
  const base = { at, provider: provider.name };
  if (first === null) {
    abandon.abort();
    const latencyMs = clock.now() - at;
    return {
      result: {
        ok: false,
        status: TIMED_OUT,
        message: `${provider.name} did not answer in ${policy.timeoutMs} ms`,
        latencyMs,
      },
      tried: { ...base, outcome: "timed-out", status: TIMED_OUT, latencyMs, mayBeBilled: true },
    };
  }
  const { latencyMs } = first;
  if (first.ok)
    return { result: first, tried: { ...base, outcome: "answered", status: 200, latencyMs } };
  const outcome = first.status === 429 ? "refused" : "failed";
  // No status after the caller hung up means the try was cut off, and the provider may finish it.
  const mayBeBilled = first.mayBeBilled || (signal?.aborted === true && first.status === 0);
  const tried = { ...base, outcome, status: first.status, latencyMs } as const;
  return { result: first, tried: mayBeBilled ? { ...tried, mayBeBilled } : tried };
}

/**
 * Sends one call to the first provider in the list, and on trouble tries again there or moves on:
 *
 * - a failure is tried again on the same provider after a backoff, then on the next one;
 * - a provider over its own limit is left for the next one at once, and only the last in the list
 *   is waited for;
 * - a try that timed out goes to the next provider, since the slow one may still be working on it;
 * - a request the provider calls invalid is not sent again;
 * - a provider whose breaker is open is passed over without being called.
 *
 * It stops at the first answer, and when the caller has gone away.
 */
export async function route(
  providers: readonly Provider[],
  request: ChatRequest,
  context: RouteContext,
): Promise<Routed> {
  if (providers.length === 0) throw new RangeError("a call needs at least one provider");
  const { clock, policy, breakers, random, signal } = context;
  const tries: Try[] = [];
  const skips: Skip[] = [];
  let last: ProviderResult | undefined;
  for (const [index, provider] of providers.entries()) {
    for (let n = 0; n < policy.triesPerProvider; n += 1) {
      const turn = breakers?.admit(provider.name);
      if (turn === null) {
        if (n === 0)
          skips.push({ at: clock.now(), provider: provider.name, afterTries: tries.length });
        break;
      }
      const { result, tried } = await sendOnce(provider, request, context);
      if (turn !== undefined) breakers?.settle(provider.name, turn, verdictOn(result, signal));
      tries.push(tried);
      last = result;
      if (result.ok || !worthAnotherTry(result.status) || signal?.aborted)
        return { result, tries, skips };
      const isLast = !providers
        .slice(index + 1)
        .some((next) => breakers?.wouldAdmit(next.name) ?? true);
      const asked = result.retryAfterMs ?? 0;
      const leave =
        tried.outcome === "timed-out" ||
        (tried.outcome === "refused" && !isLast) ||
        asked > policy.maxDelayMs ||
        breakers?.wouldAdmit(provider.name) === false ||
        n === policy.triesPerProvider - 1;
      if (leave) break;
      await clock.sleep(Math.max(asked, backoffMs(policy, n, random)), signal);
      if (signal?.aborted) return { result, tries, skips };
    }
  }
  return { result: last ?? unavailable(providers, breakers), tries, skips };
}

/** The answer to a call that every provider was passed over for: come back when the first may be up. */
function unavailable(
  providers: readonly Provider[],
  breakers: Breakers | undefined,
): ProviderResult {
  const waits = providers.map((provider) => breakers?.waitMs(provider.name) ?? 0);
  return {
    ok: false,
    status: UNAVAILABLE,
    message: "Every provider for this model is failing. The gateway is waiting to try them again.",
    latencyMs: 0,
    retryAfterMs: Math.min(...waits),
  };
}
