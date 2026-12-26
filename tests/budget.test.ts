import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { charge, checkBudget, freshBudget, left, reserve } from "../src/core/budget.ts";
import { costNanos, dollars, PRICE_TABLE } from "../src/core/prices.ts";

const config = { limitNanos: 100, periodMs: 1000 };

describe("budget", () => {
  it("sets the most a call could cost aside, then charges what it did cost", () => {
    const first = reserve(freshBudget, config, 60, 0);
    expect(first).toMatchObject({ allowed: true, leftNanos: 100 });
    expect(left(first.state, config)).toBe(40);
    const after = charge(first.state, config, 60, 10, 5);
    expect(after).toEqual({ period: 0, spent: 10, held: 0 });
  });

  it("stops a call that fits only if the calls still out cost less than they could, for a moment", () => {
    const { state } = reserve(freshBudget, config, 60, 0);
    expect(reserve(state, config, 50, 1)).toMatchObject({
      allowed: false,
      leftNanos: 40,
      retryAfterMs: 1000,
      soon: true,
    });
  });

  it("stops a call that the money already spent leaves no room for, until the next period", () => {
    const state = { period: 2, spent: 80, held: 0 };
    expect(reserve(state, config, 30, 2400)).toMatchObject({
      allowed: false,
      retryAfterMs: 600,
      soon: false,
    });
    expect(reserve(state, config, 30, 3000)).toMatchObject({ allowed: true, leftNanos: 100 });
  });

  it("gives no time to come back for a call larger than the whole budget", () => {
    expect(reserve(freshBudget, config, 101, 0)).toMatchObject({
      allowed: false,
      retryAfterMs: null,
      soon: false,
    });
  });

  it("keeps money set aside across the end of a period, and charges it to the new one", () => {
    const { state } = reserve(freshBudget, config, 60, 900);
    const next = reserve(state, config, 50, 1100);
    expect(next).toMatchObject({ allowed: false, leftNanos: 40 });
    expect(charge(next.state, config, 60, 25, 1200)).toEqual({ period: 1, spent: 25, held: 0 });
  });

  it("never spends more than the limit in a period, however the calls overlap", () => {
    const step = fc.record({
      wait: fc.integer({ min: 0, max: 400 }),
      most: fc.integer({ min: 0, max: 120 }),
      share: fc.double({ min: 0, max: 1, noNaN: true }),
      /** Which of the calls still out is answered before this one arrives, if any. */
      answers: fc.option(fc.nat({ max: 5 })),
    });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
        let state = freshBudget;
        let now = 0;
        const out: { most: number; cost: number }[] = [];
        for (const { wait, most, share, answers } of steps) {
          now += wait;
          const [done] = answers === null ? [] : out.splice(answers, 1);
          if (done) state = charge(state, config, done.most, done.cost, now);
          const reserved = reserve(state, config, most, now);
          state = reserved.state;
          if (reserved.allowed) out.push({ most, cost: Math.floor(most * share) });
          expect(state.spent + state.held).toBeLessThanOrEqual(config.limitNanos);
          expect(state.held).toBe(out.reduce((sum, call) => sum + call.most, 0));
        }
      }),
    );
  });

  it("refuses a budget that is not a whole amount above 0, or a period of no length", () => {
    expect(() => checkBudget({ limitNanos: 0, periodMs: 1 })).toThrow(RangeError);
    expect(() => checkBudget({ limitNanos: Number.NaN, periodMs: 1 })).toThrow(RangeError);
    expect(() => checkBudget({ limitNanos: 0.5, periodMs: 1 })).toThrow(RangeError);
    expect(() => checkBudget({ limitNanos: 1, periodMs: 0 })).toThrow(RangeError);
  });
});

describe("prices", () => {
  it("prices tokens in whole nanodollars", () => {
    const luna = PRICE_TABLE.models["gpt-6-luna"];
    expect(costNanos(luna, { promptTokens: 1, completionTokens: 0 })).toBe(100);
    expect(costNanos(luna, { promptTokens: 1_000_000, completionTokens: 0 })).toBe(200_000_000);
    const sol = PRICE_TABLE.models["gpt-6.2-sol"];
    expect(costNanos(sol, { promptTokens: 3000, completionTokens: 500 })).toBe(11_000_000);
  });

  it("uses the long rate for the whole request, only above the threshold", () => {
    const sol = PRICE_TABLE.models["gpt-6.2-sol"];
    expect(costNanos(sol, { promptTokens: 272_000, completionTokens: 1 })).toBe(544_010_000);
    expect(costNanos(sol, { promptTokens: 272_001, completionTokens: 1 })).toBe(1_088_019_000);
  });

  it("prints dollars to four places", () => {
    expect(dollars(73_107_000)).toBe("$0.0731");
  });
});
