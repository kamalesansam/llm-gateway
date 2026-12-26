import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { systemClock } from "../src/core/clock.ts";
import { createGateway, type GatewayEvent, type KeyConfig } from "../src/core/gateway.ts";
import type { Provider } from "../src/core/provider.ts";
import { simulated } from "../src/providers/simulated.ts";
import { fromEnvironment, serve } from "../src/server.ts";

// The gateway over real HTTP on a port the system picks, called with the platform's fetch.
describe("HTTP server", () => {
  const keys = new Map<string, KeyConfig>([
    ["test-key-http", { name: "http-test", limit: { capacity: 2, refillPerSecond: 0.01 } }],
  ]);
  const line = simulated({
    name: "Line A",
    models: ["atlas-large"],
    limit: { capacity: 100, refillPerSecond: 100 },
    latency: { minMs: 0, maxMs: 0 },
    seed: 3,
    clock: systemClock,
  });
  const server = serve(createGateway({ keys, providers: [line], clock: systemClock }));
  let base = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const chat = () =>
    fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: { authorization: "Bearer test-key-http", "content-type": "application/json" },
      body: JSON.stringify({
        model: "atlas-large",
        messages: [{ role: "user", content: "Hello" }],
      }),
    });

  it("answers the health check", async () => {
    const response = await fetch(`${base}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("serves two calls, then holds the third with retry-after", async () => {
    const first = await chat();
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(
      ((await first.json()) as { choices: { message: { content: string } }[] }).choices[0]?.message
        .content,
    ).toBe("Simulated answer from Line A.");
    expect((await chat()).status).toBe(200);
    const third = await chat();
    expect(third.status).toBe(429);
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("refuses a call with no key", async () => {
    const response = await fetch(`${base}/v1/models`);
    expect(response.status).toBe(401);
  });
});

describe("the server's settings", () => {
  const key = { name: "me", perSecond: 1, burst: 4 };
  const read = (keys: unknown, prices: unknown = {}) =>
    fromEnvironment({
      GATEWAY_KEYS: typeof keys === "string" ? keys : JSON.stringify(keys),
      MODEL_PRICES: JSON.stringify(prices),
    });

  it("turns a budget in dollars into one for each UTC day", () => {
    const { keys, prices } = read(
      { "a-secret": { ...key, budgetUsd: 0.5 } },
      { mine: { input: 0.125, output: 2 } },
    );
    expect(keys.get("a-secret")?.budget).toEqual({ limitNanos: 500_000_000, periodMs: 86_400_000 });
    expect(prices.get("mine")).toEqual({ input: 0.125, output: 2 });
    expect(prices.has("gpt-6-luna")).toBe(true);
  });

  it("turns down a misspelt or unusable key, and never prints its secret", () => {
    for (const bad of [
      { "a-secret": { ...key, budgetUSD: 5 } },
      { "a-secret": { ...key, budgetUsd: 0 } },
      { "a-secret": { ...key, burst: null } },
      '{"a-secret": oops',
    ]) {
      expect(() => read(bad)).toThrow(/^GATEWAY_KEYS(?!.*a-secret)/);
    }
  });

  it("turns down a price that would make a sum wrong", () => {
    for (const bad of [
      { input: null, output: null },
      { input: 0.0004, output: 1 },
      { input: -1, output: 1 },
      { input: 1, output: 1, long: { above: 10 } },
    ]) {
      expect(() => read({}, { mine: bad })).toThrow(/^MODEL_PRICES/);
    }
  });
});

describe("a caller that hangs up", () => {
  it("stops the call to the provider, and is not sent on to the next one", async () => {
    let fallbackCalls = 0;
    let stopped = () => {};
    const abandoned = new Promise<void>((resolve) => (stopped = resolve));
    let arrived = () => {};
    const reached = new Promise<void>((resolve) => (arrived = resolve));
    const silent: Provider = {
      name: "Silent",
      models: ["atlas-large"],
      complete: (_request, signal) =>
        new Promise((resolve) => {
          signal?.addEventListener("abort", () => {
            resolve({ ok: false, status: 0, message: "abandoned", latencyMs: 0 });
            stopped();
          });
          arrived();
        }),
    };
    const fallback: Provider = {
      name: "Fallback",
      models: ["atlas-large"],
      complete: () => {
        fallbackCalls += 1;
        return Promise.resolve({ ok: false, status: 500, message: "unused", latencyMs: 0 });
      },
    };
    const keys = new Map<string, KeyConfig>([
      ["test-key-gone", { name: "gone", limit: { capacity: 2, refillPerSecond: 1 } }],
    ]);
    let decided = (_event: GatewayEvent) => {};
    const event = new Promise<GatewayEvent>((resolve) => (decided = resolve));
    const server = serve(
      createGateway({
        keys,
        providers: [silent, fallback],
        clock: systemClock,
        onEvent: (each) => decided(each),
      }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const hangUp = new AbortController();
    const call = fetch(
      `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat/completions`,
      {
        method: "POST",
        headers: { authorization: "Bearer test-key-gone" },
        body: JSON.stringify({
          model: "atlas-large",
          messages: [{ role: "user", content: "Hello" }],
        }),
        signal: hangUp.signal,
      },
    );
    await reached;
    hangUp.abort();
    await expect(call).rejects.toThrow();
    await abandoned;
    expect((await event).tries).toHaveLength(1);
    expect(fallbackCalls).toBe(0);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
});
