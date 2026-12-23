import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { systemClock } from "../src/core/clock.ts";
import { createGateway, type KeyConfig } from "../src/core/gateway.ts";
import { simulated } from "../src/providers/simulated.ts";
import { serve } from "../src/server.ts";

// The gateway over real HTTP on a port the system picks, called with the platform's fetch.
describe("HTTP server", () => {
  const keys = new Map<string, KeyConfig>([
    ["test-key-http", { name: "http-test", limit: { capacity: 2, refillPerSecond: 0.01 } }],
  ]);
  const line = simulated({
    name: "Line A",
    models: ["atlas-large"],
    limit: { capacity: 100, refillPerSecond: 100 },
    latency: { minMs: 300, maxMs: 900 },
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
