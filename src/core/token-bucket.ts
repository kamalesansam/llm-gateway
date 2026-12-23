/**
 * A token bucket as pure functions. A bucket holds up to `capacity` tokens and gains
 * `refillPerSecond` tokens each second. A call takes one token, and a call that finds none is
 * refused and told how long to wait.
 */
export interface BucketConfig {
  readonly capacity: number;
  readonly refillPerSecond: number;
}

export interface BucketState {
  readonly tokens: number;
  readonly updatedAt: number;
}

export interface TakeResult {
  readonly state: BucketState;
  readonly allowed: boolean;
  /** Whole tokens left after this call. */
  readonly remaining: number;
  /** How long until one token is there. Zero when the call was allowed. */
  readonly retryAfterMs: number;
  /** How long until the bucket is full again. */
  readonly resetMs: number;
}

export function checkConfig(config: BucketConfig): void {
  if (!(config.capacity >= 1))
    throw new RangeError(`capacity must be 1 or more, got ${config.capacity}`);
  if (!(config.refillPerSecond > 0)) {
    throw new RangeError(`refillPerSecond must be above 0, got ${config.refillPerSecond}`);
  }
}

export function fullBucket(config: BucketConfig, now: number): BucketState {
  return { tokens: config.capacity, updatedAt: now };
}

/** The bucket as it stands at `now`. Time that runs backwards adds nothing. */
export function refill(state: BucketState, config: BucketConfig, now: number): BucketState {
  const elapsedMs = Math.max(0, now - state.updatedAt);
  const tokens = Math.min(
    config.capacity,
    state.tokens + (elapsedMs / 1000) * config.refillPerSecond,
  );
  return { tokens, updatedAt: Math.max(now, state.updatedAt) };
}

export function take(state: BucketState, config: BucketConfig, now: number): TakeResult {
  const filled = refill(state, config, now);
  const msPerToken = 1000 / config.refillPerSecond;
  if (filled.tokens >= 1) {
    const tokens = filled.tokens - 1;
    return {
      state: { tokens, updatedAt: filled.updatedAt },
      allowed: true,
      remaining: Math.floor(tokens),
      retryAfterMs: 0,
      resetMs: Math.ceil((config.capacity - tokens) * msPerToken),
    };
  }
  return {
    state: filled,
    allowed: false,
    remaining: 0,
    retryAfterMs: Math.ceil((1 - filled.tokens) * msPerToken),
    resetMs: Math.ceil((config.capacity - filled.tokens) * msPerToken),
  };
}
