import { describe, expect, it } from "vitest";
import { ManualClock } from "../src/core/clock.ts";
import { createGateway, type GatewayEvent, type KeyConfig } from "../src/core/gateway.ts";
import type { Provider, ProviderResult } from "../src/core/provider.ts";
import { simulated } from "../src/providers/simulated.ts";

const SECRET = "test-key-helpdesk";

function setup(options: { providers?: (clock: ManualClock) => Provider[] } = {}) {
  const clock = new ManualClock();
  const events: GatewayEvent[] = [];
  const keys = new Map<string, KeyConfig>([
    [SECRET, { name: "helpdesk", limit: { capacity: 2, refillPerSecond: 1 } }],
  ]);
  const providers = options.providers?.(clock) ?? [
    simulated({
      name: "Line A",
      models: ["atlas-large"],
      limit: { capacity: 100, refillPerSecond: 100 },
      latency: { minMs: 300, maxMs: 900 },
      seed: 7,
      clock,
    }),
  ];
  const gateway = createGateway({ keys, providers, clock, onEvent: (event) => events.push(event) });
  const chat = (body: unknown, secret: string | null = SECRET) =>
    gateway.handle(
      new Request("http://gateway.test/v1/chat/completions", {
        method: "POST",
        headers: secret === null ? {} : { authorization: `Bearer ${secret}` },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  return { clock, events, gateway, chat };
}

const hello = { model: "atlas-large", messages: [{ role: "user", content: "Hello" }] };

function fixed(name: string, models: string[], result: ProviderResult): Provider {
  return { name, models, complete: () => Promise.resolve(result) };
}

describe("gateway", () => {
  it("answers a chat completion in the OpenAI format and names the provider", async () => {
    const { chat, events } = setup();
    const response = await chat(hello);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-gateway-provider")).toBe("Line A");
    expect(response.headers.get("x-ratelimit-limit-requests")).toBe("2");
    expect(response.headers.get("x-ratelimit-remaining-requests")).toBe("1");
    const body = (await response.json()) as {
      object: string;
      model: string;
      choices: { message: { role: string } }[];
    };
    expect(body.object).toBe("chat.completion");
    expect(body.model).toBe("atlas-large");
    expect(body.choices[0]?.message.role).toBe("assistant");
    expect(events).toMatchObject([
      { key: "helpdesk", outcome: "answered", provider: "Line A", remaining: 1 },
    ]);
  });

  it("holds a key that is over its limit, says when to come back, and lets it through then", async () => {
    const { chat, clock, events } = setup();
    await chat(hello);
    await chat(hello);
    const held = await chat(hello);
    expect(held.status).toBe(429);
    expect(held.headers.get("retry-after")).toBe("1");
    expect(held.headers.get("x-ratelimit-remaining-requests")).toBe("0");
    expect(await held.json()).toMatchObject({
      error: { type: "rate_limit_error", code: "rate_limit_exceeded" },
    });
    expect(events.at(-1)).toMatchObject({ outcome: "held", provider: null, retryAfterMs: 1000 });
    clock.set(1000);
    expect((await chat(hello)).status).toBe(200);
  });

  it("does not call the provider for a held call", async () => {
    let calls = 0;
    const counting: Provider = {
      name: "Counting",
      models: ["atlas-large"],
      complete: () => {
        calls += 1;
        return Promise.resolve({ ok: false, status: 500, message: "down", latencyMs: 0 });
      },
    };
    const { chat } = setup({ providers: () => [counting] });
    await chat(hello);
    await chat(hello);
    await chat(hello);
    expect(calls).toBe(2);
  });

  it("keeps one bucket per key", async () => {
    const clock = new ManualClock();
    const limit = { capacity: 1, refillPerSecond: 1 };
    const keys = new Map<string, KeyConfig>([
      ["key-one", { name: "one", limit }],
      ["key-two", { name: "two", limit }],
    ]);
    const line = fixed("Line A", ["atlas-large"], {
      ok: true,
      latencyMs: 1,
      body: { id: "x", object: "chat.completion", created: 0, model: "atlas-large", choices: [] },
    });
    const gateway = createGateway({ keys, providers: [line], clock });
    const send = (secret: string) =>
      gateway.handle(
        new Request("http://gateway.test/v1/chat/completions", {
          method: "POST",
          headers: { authorization: `Bearer ${secret}` },
          body: JSON.stringify(hello),
        }),
      );
    expect((await send("key-one")).status).toBe(200);
    expect((await send("key-one")).status).toBe(429);
    expect((await send("key-two")).status).toBe(200);
  });

  it("refuses a missing or unknown key before anything else", async () => {
    const { chat, events } = setup();
    for (const secret of [null, "not-a-key"]) {
      const response = await chat(hello, secret);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
      expect(await response.json()).toMatchObject({ error: { code: "invalid_api_key" } });
    }
    expect(events).toEqual([]);
  });

  it("rejects a body that is not JSON, a body with no messages, and a model nobody serves", async () => {
    const { chat } = setup();
    const notJson = await chat("{");
    expect(notJson.status).toBe(400);
    expect(await notJson.json()).toMatchObject({ error: { code: "invalid_json" } });
    const { clock, chat: second } = setup();
    clock.set(0);
    const empty = await second({ model: "atlas-large", messages: [] });
    expect(empty.status).toBe(400);
    expect(await empty.json()).toMatchObject({
      error: { code: "invalid_request", param: "messages" },
    });
    const unknown = await second({ ...hello, model: "no-such-model" });
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({
      error: { code: "model_not_found", param: "model" },
    });
  });

  it("says plainly that streaming is not supported yet", async () => {
    const { chat } = setup();
    const response = await chat({ ...hello, stream: true });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: "unsupported", param: "stream" },
    });
  });

  it("passes a provider's own rate limit on as 429 with its wait", async () => {
    const limited = fixed("Line A", ["atlas-large"], {
      ok: false,
      status: 429,
      message: "Line A is over its rate limit",
      latencyMs: 0,
      retryAfterMs: 2500,
    });
    const { chat, events } = setup({ providers: () => [limited] });
    const response = await chat(hello);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("3");
    expect(await response.json()).toMatchObject({ error: { type: "upstream_rate_limit_error" } });
    expect(events.at(-1)).toMatchObject({ outcome: "refused", provider: "Line A" });
  });

  it("turns any other provider failure into 502", async () => {
    const down = fixed("Line A", ["atlas-large"], {
      ok: false,
      status: 503,
      message: "Line A is down",
      latencyMs: 12,
    });
    const { chat, events } = setup({ providers: () => [down] });
    const response = await chat(hello);
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      error: { type: "upstream_error", message: "Line A is down" },
    });
    expect(events.at(-1)).toMatchObject({ outcome: "failed", status: 502 });
  });

  it("routes a model to the first provider that lists it", async () => {
    const body = {
      id: "x",
      object: "chat.completion" as const,
      created: 0,
      model: "shared",
      choices: [],
    };
    const first = fixed("First", ["shared"], { ok: true, latencyMs: 1, body });
    const second = fixed("Second", ["shared", "only-second"], { ok: true, latencyMs: 1, body });
    const { chat } = setup({ providers: () => [first, second] });
    expect((await chat({ ...hello, model: "shared" })).headers.get("x-gateway-provider")).toBe(
      "First",
    );
    expect((await chat({ ...hello, model: "only-second" })).headers.get("x-gateway-provider")).toBe(
      "Second",
    );
  });

  it("lists every model once, and answers the health check without a key", async () => {
    const { gateway } = setup();
    const models = await gateway.handle(
      new Request("http://gateway.test/v1/models", {
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    );
    expect(await models.json()).toEqual({
      object: "list",
      data: [{ id: "atlas-large", object: "model", owned_by: "Line A" }],
    });
    expect((await gateway.handle(new Request("http://gateway.test/healthz"))).status).toBe(200);
    expect((await gateway.handle(new Request("http://gateway.test/v2/other"))).status).toBe(404);
    const wrongMethod = await gateway.handle(
      new Request("http://gateway.test/v1/chat/completions", {
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    );
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get("allow")).toBe("POST");
  });
});
