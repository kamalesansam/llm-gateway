import { describe, expect, it } from "vitest";
import { steps } from "../src/render.ts";
import { replayThroughGateway, type Traced } from "../src/sim/replay.ts";
import { generateStream, SCENARIO } from "../src/sim/scenario.ts";

describe("the ticket's last step", () => {
  const base = { at: 0, status: 200, latencyMs: 400 };
  const answered = { ...base, provider: "Line A", outcome: "answered" } as const;

  async function lastStep(call: Partial<Traced>): Promise<string> {
    const replay = await replayThroughGateway(generateStream(), SCENARIO.defaultRate);
    return steps({ ...replay.calls[0]!, outcome: "answered", ...call }, replay)[2];
  }

  it("tells what a call passed over before who answered it, in the same millisecond", async () => {
    const skips = [{ at: 0, provider: "Line B", afterTries: 0 }];
    const text = await lastStep({ line: "Line A", tries: [answered], skips });
    expect(text).toMatch(/^Line B was closed, so it was passed over\. Line A answered\./);
  });

  it("tells of a refusal first when the closed line came after it", async () => {
    const refused = { ...answered, outcome: "refused", status: 429, latencyMs: 0 } as const;
    const skips = [{ at: 0, provider: "Line B", afterTries: 1 }];
    const text = await lastStep({ outcome: "refused", line: "Line A", tries: [refused], skips });
    expect(text).toMatch(/^Line A was over its limit\. Line B was closed/);
  });
});
