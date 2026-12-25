import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Breakers } from "../src/core/breaker.ts";
import { ManualClock } from "../src/core/clock.ts";
import type { Provider, ProviderResult } from "../src/core/provider.ts";
import { backoffMs, checkPolicy, route, type RetryPolicy } from "../src/core/route.ts";

const request = { model: "shared", messages: [{ role: "user" as const, content: "Hello" }] };
const policy: RetryPolicy = {
  triesPerProvider: 3,
  baseDelayMs: 100,
  maxDelayMs: 1000,
  timeoutMs: 500,
};

/** What a scripted provider does with one try. "silent" never answers and ignores the abort. */
type Step = { status: number; takesMs: number; retryAfterMs?: number } | "silent" | "throws";

/** A provider that plays its steps in order, repeats the last one, and notes when each try arrived. */
function scripted(name: string, steps: readonly Step[], clock: ManualClock) {
  const seen: { at: number; signal: AbortSignal | undefined }[] = [];
  const provider: Provider = {
    name,
    models: ["shared"],
    async complete(_request, signal): Promise<ProviderResult> {
      const step = steps[Math.min(seen.length, steps.length - 1)]!;
      seen.push({ at: clock.now(), signal });
      if (step === "silent") return new Promise(() => {});
      if (step === "throws") throw new TypeError("broken adapter");
      await clock.sleep(step.takesMs, signal);
      const latencyMs = step.takesMs;
      if (step.status === 200) {
        const body = { id: name, object: "chat.completion" as const, created: 0, model: "shared" };
        return { ok: true, latencyMs, body: { ...body, choices: [] } };
      }
      const wait = step.retryAfterMs === undefined ? {} : { retryAfterMs: step.retryAfterMs };
      return { ok: false, status: step.status, message: `${name} failed`, latencyMs, ...wait };
    },
  };
  return { provider, seen };
}

function send(scripts: readonly (readonly Step[])[], options: Partial<RetryPolicy> = {}) {
  const clock = new ManualClock();
  const lines = scripts.map((steps, index) => scripted(`P${index}`, steps, clock));
  const caller = new AbortController();
  const work = route(
    lines.map((line) => line.provider),
    request,
    { clock, policy: { ...policy, ...options }, random: () => 0.5, signal: caller.signal },
  );
  return { clock, lines, caller, work, done: () => clock.run(work) };
}

const good: Step = { status: 200, takesMs: 10 };
const down: Step = { status: 503, takesMs: 10 };
const outcomes = (tries: readonly { provider: string; outcome: string }[]) =>
  tries.map((each) => `${each.provider} ${each.outcome}`);

describe("route", () => {
  it("sends a call once when the first provider answers", async () => {
    const { done, lines } = send([[good], [good]]);
    const { result, tries } = await done();
    expect(result.ok).toBe(true);
    expect(outcomes(tries)).toEqual(["P0 answered"]);
    expect(lines[1]!.seen).toHaveLength(0);
  });

  it("tries a failed call again after a wait that doubles, then moves to the next provider", async () => {
    const { done, lines } = send([[down], [good]]);
    expect(outcomes((await done()).tries)).toEqual([
      "P0 failed",
      "P0 failed",
      "P0 failed",
      "P1 answered",
    ]);
    // 10 ms for each try, with waits of half of 100 and half of 200 between them.
    expect(lines[0]!.seen.map((each) => each.at)).toEqual([0, 60, 170]);
    expect(lines[1]!.seen.map((each) => each.at)).toEqual([180]);
  });

  it("leaves a provider over its limit at once when there is another", async () => {
    const limited: Step = { status: 429, takesMs: 0, retryAfterMs: 400 };
    const { done } = send([[limited], [good]]);
    expect(outcomes((await done()).tries)).toEqual(["P0 refused", "P1 answered"]);
  });

  it("waits as long as the last provider asks, but never past the longest wait allowed", async () => {
    const soon = send([[{ status: 429, takesMs: 0, retryAfterMs: 400 }, good]]);
    await soon.done();
    expect(soon.lines[0]!.seen.map((each) => each.at)).toEqual([0, 400]);
    const late = send([[{ status: 429, takesMs: 0, retryAfterMs: 1001 }, good]]);
    const { result } = await late.done();
    expect(result).toMatchObject({ ok: false, status: 429, retryAfterMs: 1001 });
    expect(late.lines[0]!.seen).toHaveLength(1);
  });

  it("abandons a try that takes too long, aborts it, and does not send it there again", async () => {
    const { done, lines, clock } = send([["silent"], [good]]);
    expect(outcomes((await done()).tries)).toEqual(["P0 timed-out", "P1 answered"]);
    expect(lines[0]!.seen[0]!.signal?.aborted).toBe(true);
    expect(clock.now()).toBe(510);
  });

  it("does not repeat a request the provider calls invalid", async () => {
    const { done, lines } = send([[{ status: 400, takesMs: 0 }], [good]]);
    expect((await done()).result).toMatchObject({ ok: false, status: 400 });
    expect(lines[1]!.seen).toHaveLength(0);
  });

  it("treats an adapter that throws as a provider it could not reach", async () => {
    const { done } = send([["throws"], [good]]);
    expect(outcomes((await done()).tries).at(-1)).toBe("P1 answered");
  });

  it("stops when the caller goes away, during a try and during a wait", async () => {
    const trying = send([[{ status: 503, takesMs: 400 }], [good]]);
    await trying.clock.advanceTo(100);
    trying.caller.abort();
    expect((await trying.done()).tries).toHaveLength(1);
    const waiting = send([[down], [good]]);
    await waiting.clock.advanceTo(30);
    waiting.caller.abort();
    expect((await waiting.done()).tries).toHaveLength(1);
    expect(waiting.clock.now()).toBe(30);
  });

  it("refuses a policy that makes no sense, and an empty list of providers", async () => {
    for (const bad of [{ triesPerProvider: 0 }, { timeoutMs: 0 }, { baseDelayMs: -1 }])
      expect(() => checkPolicy({ ...policy, ...bad })).toThrow(RangeError);
    await expect(send([]).done()).rejects.toThrow(RangeError);
  });
});

describe("route, with breakers", () => {
  function sendAll(scripts: readonly (readonly Step[])[], failures: number, openMs = 5000) {
    const clock = new ManualClock();
    const lines = scripts.map((steps, index) => scripted(`P${index}`, steps, clock));
    const breakers = new Breakers({ failures, openMs }, clock);
    const providers = lines.map((line) => line.provider);
    const caller = new AbortController();
    const context = { clock, policy, breakers, random: () => 0.5, signal: caller.signal };
    const one = () => route(providers, request, context);
    return { clock, lines, caller, breakers, one, call: () => clock.run(one()) };
  }

  it("stops trying a provider the moment its breaker opens, then passes over it", async () => {
    const { call, lines } = sendAll([[down], [good]], 2);
    expect(outcomes((await call()).tries)).toEqual(["P0 failed", "P0 failed", "P1 answered"]);
    const second = await call();
    expect(outcomes(second.tries)).toEqual(["P1 answered"]);
    expect(second.skips.map((skip) => skip.provider)).toEqual(["P0"]);
    expect(lines[0]!.seen).toHaveLength(2);
  });

  it("sends one probe when the time is up, however many calls arrive with it", async () => {
    const { call, one, lines, clock } = sendAll([[down, down, good], [good]], 2, 1000);
    await call();
    clock.set(2000);
    const both = await clock.run(Promise.all([one(), one()]));
    expect(both.map(({ tries }) => outcomes(tries))).toEqual([["P0 answered"], ["P1 answered"]]);
    expect(lines[0]!.seen).toHaveLength(3);
    expect(outcomes((await call()).tries)).toEqual(["P0 answered"]);
  });

  it("calls no one when every breaker is open, and says when the first may be up", async () => {
    const { call, lines } = sendAll([[down], [down]], 1, 1000);
    // P0 opens at 10 ms and P1 at 20 ms.
    await call();
    const { result, tries, skips } = await call();
    expect(result).toMatchObject({ ok: false, status: 503, retryAfterMs: 990 });
    expect(tries).toEqual([]);
    expect(skips).toHaveLength(2);
    expect(lines.map((line) => line.seen.length)).toEqual([1, 1]);
  });

  it("does not count a refusal, an invalid request or a caller that left as trouble", async () => {
    for (const step of [
      { status: 429, takesMs: 0 },
      { status: 400, takesMs: 0 },
    ]) {
      const { call, lines } = sendAll([[step], [good]], 1);
      await call();
      await call();
      expect(lines[0]!.seen).toHaveLength(2);
    }
    const left = sendAll([[{ status: 503, takesMs: 400 }], [good]], 1);
    const work = left.one();
    await left.clock.advanceTo(100);
    left.caller.abort();
    await left.clock.run(work);
    expect(left.breakers.wouldAdmit("P0")).toBe(true);
  });

  it("waits for a provider over its limit when the only other one is passed over", async () => {
    const limited: Step = { status: 429, takesMs: 0, retryAfterMs: 400 };
    const { call } = sendAll([[limited, limited, good], [down]], 1);
    expect(outcomes((await call()).tries)).toEqual(["P0 refused", "P1 failed"]);
    expect(outcomes((await call()).tries)).toEqual(["P0 refused", "P0 answered"]);
  });
});

describe("route, on generated scripts", () => {
  const step = fc.oneof(
    fc.record({
      status: fc.constantFrom(200, 400, 429, 500, 503),
      takesMs: fc.integer({ min: 0, max: 900 }),
      retryAfterMs: fc.integer({ min: 0, max: 1500 }),
    }),
    fc.constantFrom<Step>("silent", "throws"),
  );
  const scripts = fc.array(fc.array(step, { minLength: 1, maxLength: 4 }), {
    minLength: 1,
    maxLength: 3,
  });

  it("never sends a call again after an answer, and never passes the limit on tries", async () => {
    await fc.assert(
      fc.asyncProperty(scripts, fc.integer({ min: 1, max: 4 }), async (plan, triesPerProvider) => {
        const { done, lines } = send(plan, { triesPerProvider });
        const { result, tries } = await done();
        const sent = lines.reduce((sum, line) => sum + line.seen.length, 0);
        expect(sent).toBe(tries.length);
        for (const line of lines) expect(line.seen.length).toBeLessThanOrEqual(triesPerProvider);
        const answers = tries.filter((each) => each.outcome === "answered");
        expect(answers).toHaveLength(result.ok ? 1 : 0);
        if (result.ok) expect(tries.at(-1)?.outcome).toBe("answered");
      }),
    );
  });

  it("keeps every wait between 0 and a ceiling that doubles up to the longest allowed", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 40 }),
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        (retry, luck) => {
          const wait = backoffMs(policy, retry, () => luck);
          expect(wait).toBeGreaterThanOrEqual(0);
          expect(wait).toBeLessThanOrEqual(Math.min(1000, 100 * 2 ** retry));
        },
      ),
    );
  });
});
