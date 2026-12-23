import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  checkConfig,
  fullBucket,
  refill,
  take,
  type BucketConfig,
} from "../src/core/token-bucket.ts";

const config: BucketConfig = { capacity: 4, refillPerSecond: 2 };

describe("token bucket", () => {
  it("starts full and allows a burst of its capacity", () => {
    let state = fullBucket(config, 0);
    const allowed: boolean[] = [];
    for (let n = 0; n < 5; n += 1) {
      const result = take(state, config, 0);
      allowed.push(result.allowed);
      state = result.state;
    }
    expect(allowed).toEqual([true, true, true, true, false]);
  });

  it("says how long to wait for the next token", () => {
    let state = fullBucket(config, 0);
    for (let n = 0; n < 4; n += 1) state = take(state, config, 0).state;
    const refused = take(state, config, 100);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterMs).toBe(400);
    expect(take(refused.state, config, 100 + refused.retryAfterMs).allowed).toBe(true);
  });

  it("refills at its rate and never past its capacity", () => {
    const empty = { tokens: 0, updatedAt: 0 };
    expect(refill(empty, config, 500).tokens).toBe(1);
    expect(refill(empty, config, 60_000).tokens).toBe(4);
  });

  it("gains nothing when time runs backwards", () => {
    const state = { tokens: 1, updatedAt: 1000 };
    expect(refill(state, config, 0)).toEqual(state);
  });

  it("reports whole tokens left and the time until it is full", () => {
    const first = take(fullBucket(config, 0), config, 0);
    expect(first.remaining).toBe(3);
    expect(first.resetMs).toBe(500);
  });

  it("refuses a config that could never allow a call", () => {
    expect(() => checkConfig({ capacity: 0, refillPerSecond: 1 })).toThrow(RangeError);
    expect(() => checkConfig({ capacity: 1, refillPerSecond: 0 })).toThrow(RangeError);
  });

  const configs = fc.record({
    capacity: fc.integer({ min: 1, max: 50 }),
    refillPerSecond: fc.double({ min: 0.1, max: 100, noNaN: true }),
  });
  const gaps = fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 200 });

  it("never allows more calls than its capacity plus what the elapsed time refilled", () => {
    fc.assert(
      fc.property(configs, gaps, (generated, waits) => {
        let now = 0;
        let state = fullBucket(generated, now);
        let allowed = 0;
        for (const wait of waits) {
          now += wait;
          const result = take(state, generated, now);
          state = result.state;
          if (result.allowed) allowed += 1;
          expect(state.tokens).toBeGreaterThanOrEqual(0);
          expect(state.tokens).toBeLessThanOrEqual(generated.capacity);
        }
        // A small allowance for floating point in the sum of many partial refills.
        expect(allowed).toBeLessThanOrEqual(
          generated.capacity + (now / 1000) * generated.refillPerSecond + 1e-6,
        );
      }),
    );
  });

  it("allows the call that waits out retryAfterMs", () => {
    fc.assert(
      fc.property(configs, gaps, (generated, waits) => {
        let now = 0;
        let state = fullBucket(generated, now);
        for (const wait of waits) {
          now += wait;
          const result = take(state, generated, now);
          state = result.state;
          if (!result.allowed) {
            expect(result.retryAfterMs).toBeGreaterThan(0);
            expect(take(state, generated, now + result.retryAfterMs).allowed).toBe(true);
          }
        }
      }),
    );
  });
});
