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
}

export interface Routed {
  /** The answer, or the last failure when no provider answered. */
  readonly result: ProviderResult;
  readonly tries: readonly Try[];
}

export interface RouteContext {
  readonly clock: Clock;
  readonly policy: RetryPolicy;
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

const TIMED_OUT = 504;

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
      tried: { ...base, outcome: "timed-out", status: TIMED_OUT, latencyMs },
    };
  }
  const { latencyMs } = first;
  if (first.ok)
    return { result: first, tried: { ...base, outcome: "answered", status: 200, latencyMs } };
  const outcome = first.status === 429 ? "refused" : "failed";
  return { result: first, tried: { ...base, outcome, status: first.status, latencyMs } };
}

/**
 * Sends one call to the first provider in the list, and on trouble tries again there or moves on:
 *
 * - a failure is tried again on the same provider after a backoff, then on the next one;
 * - a provider over its own limit is left for the next one at once, and only the last in the list
 *   is waited for;
 * - a try that timed out goes to the next provider, since the slow one may still be working on it;
 * - a request the provider calls invalid is not sent again.
 *
 * It stops at the first answer, and when the caller has gone away.
 */
export async function route(
  providers: readonly Provider[],
  request: ChatRequest,
  context: RouteContext,
): Promise<Routed> {
  const { clock, policy, random, signal } = context;
  const tries: Try[] = [];
  let last: ProviderResult | undefined;
  for (const [index, provider] of providers.entries()) {
    const isLast = index === providers.length - 1;
    for (let n = 0; n < policy.triesPerProvider; n += 1) {
      const { result, tried } = await sendOnce(provider, request, context);
      tries.push(tried);
      last = result;
      if (result.ok || !worthAnotherTry(result.status) || signal?.aborted) return { result, tries };
      const asked = result.retryAfterMs ?? 0;
      const leave =
        tried.outcome === "timed-out" ||
        (tried.outcome === "refused" && !isLast) ||
        asked > policy.maxDelayMs ||
        n === policy.triesPerProvider - 1;
      if (leave) break;
      await clock.sleep(Math.max(asked, backoffMs(policy, n, random)), signal);
      if (signal?.aborted) return { result, tries };
    }
  }
  if (last === undefined) throw new RangeError("a call needs at least one provider");
  return { result: last, tries };
}
