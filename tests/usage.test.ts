import { describe, expect, it } from "vitest";
import type { BudgetConfig } from "../src/core/budget.ts";
import { ManualClock } from "../src/core/clock.ts";
import { createGateway, type GatewayEvent } from "../src/core/gateway.ts";
import type { Price } from "../src/core/prices.ts";
import type { Provider, ProviderResult } from "../src/core/provider.ts";
import type { ChatRequest } from "../src/core/schema.ts";
import { simulated } from "../src/providers/simulated.ts";

const SECRET = "test-key-batch";
const OTHER = "test-key-other";
const MODEL = "atlas-large";
/** A dollar a million both ways: every token costs 1,000 nanodollars. */
const FLAT: Price = { input: 1, output: 1 };
const DAY: BudgetConfig = { limitNanos: 1_000_000, periodMs: 86_400_000 };

const answer = (usage?: unknown): ProviderResult => ({
  ok: true,
  latencyMs: 0,
  body: {
    id: "x",
    object: "chat.completion",
    created: 0,
    model: MODEL,
    choices: [{ index: 0, message: { role: "assistant", content: "Hi" }, finish_reason: "stop" }],
    ...(usage === undefined ? {} : { usage: usage as never }),
  },
});
const counted = (prompt: number, completion: number) =>
  answer({
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: prompt + completion,
  });

function setup(
  reply: (
    request: ChatRequest,
    clock: ManualClock,
    signal?: AbortSignal,
  ) => ProviderResult | Promise<ProviderResult>,
  {
    budget = DAY,
    prices = new Map([[MODEL, FLAT]]),
  }: { budget?: BudgetConfig | null; prices?: Map<string, Price> } = {},
) {
  const clock = new ManualClock();
  const events: GatewayEvent[] = [];
  const sent: ChatRequest[] = [];
  const provider: Provider = {
    name: "Line A",
    models: [MODEL],
    complete: async (request, signal) => {
      sent.push(request);
      return reply(request, clock, signal);
    },
  };
  const limit = { capacity: 50, refillPerSecond: 50 };
  const gateway = createGateway({
    keys: new Map([
      [SECRET, { name: "batch", limit, ...(budget ? { budget } : {}) }],
      [OTHER, { name: "other", limit }],
    ]),
    providers: [provider],
    prices,
    breaker: null,
    policy: { triesPerProvider: 1, baseDelayMs: 0, maxDelayMs: 0, timeoutMs: 1000 },
    clock,
    onEvent: (event) => events.push(event),
  });
  const send = (extra: object = {}, secret = SECRET, signal?: AbortSignal) =>
    gateway.handle(
      new Request("http://gateway.test/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
        ...(signal ? { signal } : {}),
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: "user", content: "Hi" }],
          ...extra,
        }),
      }),
    );
  const chat = (extra?: object, secret?: string) => clock.run(send(extra, secret));
  const usage = async (secret = SECRET) => {
    const response = await gateway.handle(
      new Request("http://gateway.test/v1/usage", {
        headers: { authorization: `Bearer ${secret}` },
      }),
    );
    return (await response.json()) as Record<string, unknown>;
  };
  return { clock, events, gateway, sent, send, chat, usage };
}

describe("usage", () => {
  it("adds up each key's tokens and their cost, apart from the other keys", async () => {
    const { chat, usage, events } = setup(() => counted(100, 20));
    const response = await chat({ max_tokens: 50 });
    expect(response.headers.get("x-gateway-cost-usd")).toBe("0.000120000");
    await chat({ max_tokens: 50 });
    await chat({}, OTHER);
    expect(await usage()).toMatchObject({
      key: "batch",
      answered: 2,
      prompt_tokens: 200,
      completion_tokens: 40,
      cost_usd: "0.000240000",
      answers_without_cost: 0,
      budget: {
        limit_usd: "0.001000000",
        spent_usd: "0.000240000",
        set_aside_usd: "0.000000000",
        left_usd: "0.000760000",
        resets_at: "1970-01-02T00:00:00.000Z",
      },
    });
    expect(await usage(OTHER)).toMatchObject({ answered: 1, prompt_tokens: 100, budget: null });
    expect(events[0]).toMatchObject({
      tokens: { promptTokens: 100, completionTokens: 20 },
      costNanos: 120_000,
    });
  });

  it("says so when an answer has no price or no usable count", async () => {
    const unpriced = setup(() => counted(100, 20), { budget: null, prices: new Map() });
    const response = await unpriced.chat();
    expect(response.headers.get("x-gateway-cost-usd")).toBeNull();
    expect(await unpriced.usage()).toMatchObject({ prompt_tokens: 100, answers_without_cost: 1 });

    const odd = setup(() => answer({ prompt_tokens: -5, completion_tokens: "many" }), {
      budget: null,
    });
    await odd.chat();
    expect(await odd.usage()).toMatchObject({ prompt_tokens: 0, answers_without_cost: 1 });
  });

  it("counts a try abandoned at the timeout, and has the budget pay the most it could cost", async () => {
    const { chat, usage, events } = setup(async (_request, clock) => {
      await clock.sleep(5000);
      return counted(1, 1);
    });
    expect((await chat({ max_tokens: 50 })).status).toBe(504);
    const used = await usage();
    expect(used).toMatchObject({ abandoned_tries: 1, answered: 0, cost_usd: "0.000000000" });
    const spent = Number((used["budget"] as { spent_usd: string }).spent_usd);
    expect(spent).toBeCloseTo(events[0]!.mostNanos! / 1e9, 9);
    expect(spent).toBeGreaterThan(0);
  });

  it("does the same when the caller hangs up", async () => {
    const hangUp = new AbortController();
    const { clock, send, usage, events } = setup((_request, _clock, signal) => {
      hangUp.abort();
      expect(signal?.aborted).toBe(true);
      return { ok: false, status: 0, message: "gone", latencyMs: 0 };
    });
    await clock.run(send({ max_tokens: 50 }, SECRET, hangUp.signal));
    const used = await usage();
    expect(used).toMatchObject({ abandoned_tries: 1, budget: { set_aside_usd: "0.000000000" } });
    const spent = Number((used["budget"] as { spent_usd: string }).spent_usd);
    expect(spent).toBeCloseTo(events[0]!.mostNanos! / 1e9, 9);
  });

  it("does not count a faster service tier at the standard price", async () => {
    const { chat, usage, sent } = setup(() => counted(100, 20));
    expect((await chat({ service_tier: "priority" })).status).toBe(400);
    expect(sent).toHaveLength(0);
    expect((await chat({ service_tier: "priority" }, OTHER)).status).toBe(200);
    expect(await usage(OTHER)).toMatchObject({ answers_without_cost: 1 });
    expect((await chat({ service_tier: "default", max_tokens: 50 })).status).toBe(200);
  });

  it("does not trust the standard price when the answer reports a faster tier", async () => {
    const { chat, events } = setup(() => {
      const fast = counted(100, 20);
      return fast.ok ? { ...fast, body: { ...fast.body, service_tier: "fast" } } : fast;
    });
    await chat({ max_tokens: 50 });
    await chat({}, OTHER);
    expect(events[0]!.costNanos).toBe(events[0]!.mostNanos);
    expect(events[1]!.costNanos).toBeNull();
  });

  it("has the budget pay for an answer that could not be read", async () => {
    const { chat, usage } = setup(() => ({
      ok: false,
      status: 502,
      message: "cut off",
      latencyMs: 0,
      mayBeBilled: true,
    }));
    await chat({ max_tokens: 50 });
    const used = (await usage()) as { abandoned_tries: number; budget: { spent_usd: string } };
    expect(used.abandoned_tries).toBe(1);
    expect(Number(used.budget.spent_usd)).toBeGreaterThan(0);
  });

  it("needs a known key, and answers only GET", async () => {
    const { gateway } = setup(() => counted(1, 1));
    const ask = (method: string, secret: string) =>
      gateway.handle(
        new Request("http://gateway.test/v1/usage", {
          method,
          headers: { authorization: `Bearer ${secret}` },
        }),
      );
    expect((await ask("GET", "wrong")).status).toBe(401);
    expect((await ask("POST", SECRET)).status).toBe(405);
  });
});

describe("a key's budget", () => {
  it("stops a call that could pass it, without calling the provider", async () => {
    const { chat, sent, events } = setup(() => counted(300, 400));
    expect((await chat({ max_tokens: 400 })).status).toBe(200);
    const stopped = await chat({ max_tokens: 400 });
    expect(stopped.status).toBe(429);
    expect(stopped.headers.get("retry-after")).toBe("86400");
    expect(stopped.headers.get("x-should-retry")).toBe("false");
    const { error } = (await stopped.json()) as { error: { code: string; message: string } };
    expect(error.code).toBe("insufficient_quota");
    expect(error.message).toContain("$0.0003 left of its $0.0010 budget");
    expect(sent).toHaveLength(1);
    expect(events[1]).toMatchObject({ outcome: "over-budget", tries: [], costNanos: null });
    expect((await chat({ max_tokens: 100 })).status).toBe(200);
  });

  it("holds when many calls arrive at the same moment", async () => {
    const { clock, send, usage, sent } = setup(async (_request, own) => {
      await own.sleep(100);
      return counted(50, 300);
    });
    const all = await clock.run(
      Promise.all(Array.from({ length: 10 }, () => send({ max_tokens: 300 }))),
    );
    expect(sent).toHaveLength(2);
    const stopped = all.filter((response) => response.status === 429);
    expect(stopped).toHaveLength(8);
    expect(stopped[0]!.headers.get("retry-after")).toBe("1");
    expect(stopped[0]!.headers.get("x-should-retry")).toBeNull();
    expect(await usage()).toMatchObject({ budget: { spent_usd: "0.000700000" } });
  });

  it("starts again with the next period", async () => {
    const { clock, chat } = setup(() => counted(300, 400));
    await chat({ max_tokens: 400 });
    expect((await chat({ max_tokens: 400 })).status).toBe(429);
    clock.set(DAY.periodMs);
    expect((await chat({ max_tokens: 400 })).status).toBe(200);
  });

  it("gives a call that names no limit one, and leaves a call without a budget as it is", async () => {
    const { chat, sent } = setup(() => counted(1, 1), {
      budget: { ...DAY, limitNanos: 1_000_000_000 },
    });
    await chat();
    await chat({ max_tokens: 7 });
    await chat({}, OTHER);
    expect(sent.map((request) => request.max_completion_tokens)).toEqual([
      4096,
      undefined,
      undefined,
    ]);
  });

  it("counts every answer the call asks for, and turns down a limit below 1", async () => {
    const { chat } = setup(() => counted(1, 1));
    expect((await chat({ max_tokens: 300, n: 2 })).status).toBe(200);
    expect((await chat({ max_tokens: 300, n: 4 })).status).toBe(429);
    expect((await chat({ max_tokens: -300 })).status).toBe(400);
    expect((await chat({ max_tokens: 300, n: 0 })).status).toBe(400);
  });

  it("charges the most a call could cost when the answer has no count", async () => {
    const { chat, events } = setup(() => answer());
    await chat({ max_tokens: 100 });
    expect(events[0]!.costNanos).toBe(events[0]!.mostNanos);
    expect(events[0]!.costNanos).toBeGreaterThan(100_000);
  });

  it("never keeps money set aside when handling an answer goes wrong", async () => {
    const { chat, usage } = setup(() => ({ ok: true, latencyMs: 0, body: null as never }));
    await expect(chat({ max_tokens: 100 })).rejects.toThrow();
    const { budget } = (await usage()) as { budget: { set_aside_usd: string; spent_usd: string } };
    expect(budget.set_aside_usd).toBe("0.000000000");
    expect(Number(budget.spent_usd)).toBeGreaterThan(0);
  });

  it("charges nothing for a call that failed", async () => {
    const { chat, usage } = setup(() => ({
      ok: false,
      status: 500,
      message: "down",
      latencyMs: 0,
    }));
    await chat({ max_tokens: 100 });
    expect(await usage()).toMatchObject({ budget: { left_usd: "0.001000000" } });
  });

  it("needs a price for every model at the start", () => {
    expect(() => setup(() => counted(1, 1), { prices: new Map() })).toThrow(/has no price/);
  });
});

describe("the simulated provider's token count", () => {
  it("counts the text it was sent, and keeps the answer inside its limit", async () => {
    const clock = new ManualClock();
    const line = simulated({
      name: "Line A",
      models: [MODEL],
      limit: { capacity: 100, refillPerSecond: 100 },
      latency: { minMs: 0, maxMs: 0 },
      seed: 5,
      clock,
    });
    for (let n = 0; n < 50; n += 1) {
      const result = await line.complete({
        model: MODEL,
        messages: [{ role: "user", content: "gen ".repeat(30) }],
        max_completion_tokens: 40,
      });
      const usage = result.ok ? result.body.usage! : undefined;
      expect(usage?.prompt_tokens).toBe(30);
      expect(usage?.completion_tokens).toBeGreaterThanOrEqual(10);
      expect(usage?.completion_tokens).toBeLessThanOrEqual(40);
    }
  });
});
