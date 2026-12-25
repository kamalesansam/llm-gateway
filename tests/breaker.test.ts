import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  admit,
  Breakers,
  checkBreaker,
  closedBreaker,
  settle,
  type BreakerConfig,
  type BreakerEvent,
  type BreakerState,
  type Verdict,
} from "../src/core/breaker.ts";
import { ManualClock } from "../src/core/clock.ts";

const config: BreakerConfig = { failures: 3, openMs: 1000 };

function fail(state: BreakerState, times: number, now: number): BreakerState {
  let next = state;
  for (let n = 0; n < times; n += 1) next = settle(next, config, "down", next.turn, now);
  return next;
}

describe("circuit breaker", () => {
  it("opens after enough failures in a row, and an answer starts the count again", () => {
    const two = fail(closedBreaker, 2, 0);
    expect(two).toMatchObject({ kind: "closed", failures: 2 });
    const cleared = settle(two, config, "up", two.turn, 0);
    expect(fail(cleared, 2, 0).kind).toBe("closed");
    expect(fail(cleared, 3, 50)).toMatchObject({ kind: "open", until: 1050 });
  });

  it("lets nothing through while it is open, then exactly one probe", () => {
    const open = fail(closedBreaker, 3, 0);
    expect(admit(open, 999).allowed).toBe(false);
    const probe = admit(open, 1000);
    expect(probe).toMatchObject({ allowed: true, state: { kind: "half-open" } });
    expect(admit(probe.state, 5000).allowed).toBe(false);
  });

  it("closes when the probe is answered, and waits all over again when it fails", () => {
    const { state } = admit(fail(closedBreaker, 3, 0), 1000);
    expect(settle(state, config, "up", state.turn, 1200)).toMatchObject({
      kind: "closed",
      failures: 0,
    });
    expect(settle(state, config, "down", state.turn, 1200)).toMatchObject({
      kind: "open",
      until: 2200,
    });
  });

  it("gives the next call the probe when a probe's caller went away", () => {
    const { state } = admit(fail(closedBreaker, 3, 0), 1000);
    const after = settle(state, config, "unknown", state.turn, 1200);
    expect(admit(after, 1200)).toMatchObject({ allowed: true, state: { kind: "half-open" } });
  });

  it("ignores the result of a try sent before the last change", () => {
    const open = fail(closedBreaker, 3, 0);
    expect(settle(open, config, "up", closedBreaker.turn, 10)).toBe(open);
    const { state: probing } = admit(open, 1000);
    expect(settle(probing, config, "up", closedBreaker.turn, 1010)).toBe(probing);
    const closed = settle(probing, config, "up", probing.turn, 1100);
    expect(settle(closed, config, "down", closedBreaker.turn, 1200)).toBe(closed);
  });

  it("refuses settings that make no sense", () => {
    for (const bad of [{ failures: 0 }, { failures: 1.5 }, { openMs: 0 }])
      expect(() => checkBreaker({ ...config, ...bad })).toThrow(RangeError);
  });

  it("keeps one breaker for each provider, reports each change and says how long to wait", () => {
    const clock = new ManualClock();
    const events: BreakerEvent[] = [];
    const breakers = new Breakers(config, clock, (event) => events.push(event));
    for (let n = 0; n < 3; n += 1) breakers.settle("A", breakers.admit("A")!, "down");
    clock.set(400);
    expect(breakers.waitMs("A")).toBe(600);
    expect(breakers.admit("A")).toBeNull();
    expect(breakers.admit("B")).not.toBeNull();
    clock.set(1000);
    const probe = breakers.admit("A")!;
    expect(breakers.waitMs("A")).toBe(1000);
    breakers.settle("A", probe, "up");
    expect(events.map(({ at, from, to }) => [at, from, to])).toEqual([
      [0, "closed", "open"],
      [1000, "open", "half-open"],
      [1000, "half-open", "closed"],
    ]);
  });
});

describe("circuit breaker, on generated histories", () => {
  type Step = { waitMs: number } & ({ send: true } | { verdict: Verdict; which: number });
  const step: fc.Arbitrary<Step> = fc.oneof(
    fc.record({ waitMs: fc.integer({ min: 0, max: 700 }), send: fc.constant(true as const) }),
    fc.record({
      waitMs: fc.integer({ min: 0, max: 700 }),
      verdict: fc.constantFrom<Verdict>("up", "down", "unknown"),
      which: fc.nat(5),
    }),
  );

  // Tries overlap and end in any order, as they do behind a gateway.
  it("never has two probes out, and lets no try through before an open breaker's time is up", () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 80 }), (steps) => {
        let state = closedBreaker;
        let now = 0;
        let out: { turn: number; probe: boolean }[] = [];
        for (const each of steps) {
          now += each.waitMs;
          if ("send" in each) {
            const before = state;
            const { state: after, allowed } = admit(state, now);
            state = after;
            if (before.kind === "open") expect(allowed).toBe(now >= before.until);
            if (before.kind === "half-open") expect(allowed).toBe(false);
            if (allowed) out.push({ turn: state.turn, probe: state.kind === "half-open" });
          } else if (out.length > 0) {
            const done = out[each.which % out.length]!;
            out = out.filter((other) => other !== done);
            state = settle(state, config, each.verdict, done.turn, now);
          }
          const probes = out.filter((other) => other.probe).length;
          expect(probes).toBe(state.kind === "half-open" ? 1 : 0);
          if (state.kind === "closed") expect(state.failures).toBeLessThan(config.failures);
        }
      }),
    );
  });
});
