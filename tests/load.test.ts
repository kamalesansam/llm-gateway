import { fork } from "node:child_process";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import committed from "../results/load.json" with { type: "json" };
import { arrivals, LOAD, percentile, percentiles, summarise } from "../src/load/measure.ts";

describe("percentiles", () => {
  const hundred = Array.from({ length: 100 }, (_, n) => n + 1);

  it("take the nearest rank, whatever order the readings come in", () => {
    expect(percentiles(hundred.toReversed())).toEqual({ p50: 50, p95: 95, p99: 99 });
    expect(percentiles([7])).toEqual({ p50: 7, p95: 7, p99: 7 });
  });

  it("refuse an empty set and a share that means nothing", () => {
    expect(() => percentile([], 0.5)).toThrow(RangeError);
    expect(() => percentile([1], 0)).toThrow(RangeError);
    expect(() => percentile([1], 1.1)).toThrow(RangeError);
  });
});

describe("the load test's stream", () => {
  it("is the same for the same seed, in order, and close to the rate asked for", () => {
    const due = arrivals(1, 500, 10);
    expect(due).toEqual(arrivals(1, 500, 10));
    expect(due).not.toEqual(arrivals(2, 500, 10));
    expect(due).toEqual(due.toSorted((a, b) => a - b));
    expect(due.at(-1)).toBeLessThan(10_000);
    // Four standard deviations of a Poisson count either side of 5,000.
    expect(Math.abs(due.length - 5000)).toBeLessThan(4 * Math.sqrt(5000));
  });
});

describe("the summary over rounds", () => {
  it("gives the middle round of each figure, with the lowest and the highest", () => {
    const round = (value: number) => ({
      latencyMs: { p50: value, p95: value * 2, p99: value * 3 },
      callsPerSecond: 1000 / value,
      busy: 0.9,
    });
    const result = summarise([round(4), round(1), round(2)]);
    expect(result.latencyMs.p95).toEqual({ median: 4, low: 2, high: 8 });
    expect(result.callsPerSecond).toEqual({ median: 500, low: 250, high: 1000 });
    expect(result.rounds).toHaveLength(3);
  });
});

describe("the committed result", () => {
  it("was measured with the settings in the code, and its summary is that of its rounds", () => {
    expect(committed.settings).toEqual(LOAD);
    for (const target of [committed.direct, committed.gateway]) {
      expect(target.rounds).toHaveLength(LOAD.rounds);
      expect(summarise(target.rounds)).toEqual(target);
    }
  });
});

describe("the servers under test", () => {
  it("answer a call, straight and through the gateway, and say how busy they were", async () => {
    const start = async (...args: string[]) => {
      const child = fork(new URL("../scripts/load-target.ts", import.meta.url), args);
      const [{ port }] = (await once(child, "message")) as [{ port: number }];
      return { child, url: `http://127.0.0.1:${port}/v1` };
    };
    const provider = await start();
    const gateway = await start(provider.url);
    for (const { child, url } of [provider, gateway]) {
      const answer = await fetch(`${url}/chat/completions`, {
        method: "POST",
        headers: { authorization: "Bearer load-test-key" },
        body: JSON.stringify({
          model: "atlas-large",
          messages: [{ role: "user", content: "Hello" }],
        }),
      });
      expect(answer.status).toBe(200);
      expect(await answer.json()).toMatchObject({ id: "stand-in", object: "chat.completion" });
      // The gateway counted the cost, so its budget was at work.
      expect(answer.headers.has("x-gateway-cost-usd")).toBe(child === gateway.child);
      child.send("busy");
      const [{ busy }] = (await once(child, "message")) as [{ busy: number }];
      expect(busy).toBeGreaterThan(0);
    }
    for (const { child } of [gateway, provider]) {
      child.disconnect();
      await once(child, "exit");
    }
  });
});
