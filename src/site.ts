import { featured, graphRows, proofRows, strip, tallyRows, ticket } from "./render.ts";
import { replayDirect, replayThroughGateway } from "./sim/replay.ts";
import { generateStream, SCENARIO } from "./sim/scenario.ts";

/**
 * Everything the build writes into index.html, so the first view needs no script: the graph, the
 * tables, the proof and the ticket at the default rate, and every number the copy quotes.
 * A claim the copy makes in words is checked here, and the build fails if it stops being true.
 */
export async function siteSlots(): Promise<Record<string, string>> {
  const stream = generateStream();
  const direct = await replayDirect(stream);
  const through = await replayThroughGateway(stream, SCENARIO.defaultRate);
  const steady = (["helpdesk", "search"] as const).map((caller) => ({
    direct: direct.byCaller[caller],
    through: through.byCaller[caller],
  }));
  const steadySent = steady.reduce((sum, app) => sum + app.direct.sent, 0);
  const steadyRefused = steady.reduce((sum, app) => sum + app.direct.refused, 0);
  const steadyAnswered = steady.reduce((sum, app) => sum + app.through.answered, 0);
  const batch = {
    direct: direct.byCaller["nightly-batch"],
    through: through.byCaller["nightly-batch"],
  };

  const claims: [string, boolean][] = [
    [
      "with no gateway, the providers refuse some calls from the two steady apps",
      steadyRefused > 0,
    ],
    [
      "through the gateway, every call from the two steady apps is answered",
      steadyAnswered === steadySent,
    ],
    ["through the gateway, no provider refuses a call", through.total.refused === 0],
    [
      "the batch job gets fewer answers through the gateway",
      batch.through.answered < batch.direct.answered,
    ],
    ["the batch job has calls held at the gate", batch.through.held > 0],
  ];
  const broken = claims.filter(([, holds]) => !holds).map(([claim]) => claim);
  if (broken.length > 0)
    throw new Error(`The page says this, and the replay no longer does: ${broken.join("; ")}`);

  const selected = featured(through);
  return {
    calls: String(stream.length),
    seconds: String(SCENARIO.durationMs / 1000),
    seed: String(SCENARIO.seed),
    "default-rate": String(SCENARIO.defaultRate),
    "provider-rate": String(SCENARIO.providerLimit.refillPerSecond),
    "burst-calls": String(SCENARIO.burst.calls),
    "burst-seconds": String((SCENARIO.burst.toMs - SCENARIO.burst.fromMs) / 1000),
    "steady-sent": String(steadySent),
    "steady-refused": String(steadyRefused),
    "batch-direct": String(batch.direct.answered),
    "batch-through": String(batch.through.answered),
    "batch-held": String(batch.through.held),
    graph: graphRows(through),
    tally: tallyRows(through),
    proof: proofRows(direct, through),
    strip: strip(through, selected),
    ticket: ticket(through.calls[selected]!, through),
  };
}

/** Replaces every <!--slot:name--> in the page. A slot with no value fails the build. */
export function fillSlots(html: string, slots: Record<string, string>): string {
  return html.replaceAll(/<!--slot:([a-z-]+)-->/g, (_match, name: string) => {
    const value = slots[name];
    if (value === undefined)
      throw new Error(`index.html asks for a slot the build does not fill: ${name}`);
    return value;
  });
}
