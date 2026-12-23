import type { Clock } from "./clock.ts";
import {
  checkConfig,
  fullBucket,
  take,
  type BucketConfig,
  type BucketState,
  type TakeResult,
} from "./token-bucket.ts";

/** One token bucket per name, each starting full the first time its name is seen. */
export class RateLimiter {
  private readonly buckets = new Map<string, BucketState>();
  private readonly clock: Clock;

  constructor(clock: Clock) {
    this.clock = clock;
  }

  take(name: string, config: BucketConfig): TakeResult {
    checkConfig(config);
    const now = this.clock.now();
    const result = take(this.buckets.get(name) ?? fullBucket(config, now), config, now);
    this.buckets.set(name, result.state);
    return result;
  }
}
