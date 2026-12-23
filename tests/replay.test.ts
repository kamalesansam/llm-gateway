import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { replayDirect, replayThroughGateway } from "../src/sim/replay.ts";
import { buildResults } from "../src/sim/results.ts";
import { generateStream, SCENARIO } from "../src/sim/scenario.ts";

describe("generated stream", () => {
  it("is the same on every run", () => {
    expect(generateStream()).toEqual(generateStream());
  });

  it("arrives in order, inside the stream's length, with ids that count up", () => {
    const stream = generateStream();
    stream.forEach((call, index) => {
      expect(call.id).toBe(index);
      expect(call.at).toBeGreaterThanOrEqual(0);
      expect(call.at).toBeLessThan(SCENARIO.durationMs);
      if (index > 0) expect(call.at).toBeGreaterThanOrEqual(stream[index - 1]!.at);
    });
  });

  it("holds the burst the scenario describes", () => {
    const burst = generateStream().filter((call) => call.caller === SCENARIO.burst.caller);
    expect(burst).toHaveLength(SCENARIO.burst.calls);
    for (const call of burst) {
      expect(call.at).toBeGreaterThanOrEqual(SCENARIO.burst.fromMs);
      expect(call.at).toBeLessThanOrEqual(SCENARIO.burst.toMs);
    }
  });
});

describe("replay", () => {
  it("accounts for every call exactly once, in both modes", async () => {
    const stream = generateStream();
    for (const replay of [
      await replayDirect(stream),
      await replayThroughGateway(stream, SCENARIO.defaultRate),
    ]) {
      expect(replay.calls.map((call) => call.id)).toEqual(stream.map((call) => call.id));
      expect(replay.total.answered + replay.total.held + replay.total.refused).toBe(stream.length);
    }
  });

  it("holds nothing when there is no gateway, and sends a held call to no provider", async () => {
    const stream = generateStream();
    expect((await replayDirect(stream)).total.held).toBe(0);
    const through = await replayThroughGateway(stream, SCENARIO.defaultRate);
    for (const call of through.calls) expect(call.line === null).toBe(call.outcome === "held");
  });

  it("never lets a key pass more calls than its bucket allows", async () => {
    const stream = generateStream();
    for (const rate of SCENARIO.rates) {
      const through = await replayThroughGateway(stream, rate);
      const allowance = rate * SCENARIO.burstSeconds + rate * (SCENARIO.durationMs / 1000);
      for (const tally of Object.values(through.byCaller)) {
        expect(tally.sent - tally.held).toBeLessThanOrEqual(allowance);
      }
    }
  });

  // The page and the README say these in words. If the code stops making them true, this fails.
  it("backs the page's claims", async () => {
    const stream = generateStream();
    const direct = await replayDirect(stream);
    const through = await replayThroughGateway(stream, SCENARIO.defaultRate);
    for (const caller of ["helpdesk", "search"] as const) {
      expect(direct.byCaller[caller].refused).toBeGreaterThan(0);
      expect(through.byCaller[caller].answered).toBe(through.byCaller[caller].sent);
    }
    expect(through.byCaller["nightly-batch"].answered).toBeLessThan(
      direct.byCaller["nightly-batch"].answered,
    );
    expect(through.total.refused).toBe(0);
    expect(through.byCaller["nightly-batch"].held).toBeGreaterThan(0);
  });

  it("matches the committed results/replay.json", async () => {
    const committed: unknown = JSON.parse(
      await readFile(new URL("../results/replay.json", import.meta.url), "utf8"),
    );
    expect(JSON.parse(JSON.stringify(await buildResults()))).toEqual(committed);
  });
});
