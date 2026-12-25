import {
  callText,
  featured,
  graphRows,
  outageRows,
  proofRows,
  secondsText,
  strip,
  tallyRows,
  ticket,
} from "./render.ts";
import { replayDirect, replayThroughGateway } from "./sim/replay.ts";
import { OUTAGE, outageCost, steadyApps } from "./sim/results.ts";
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
  const unbroken = await replayThroughGateway(stream, SCENARIO.defaultRate, null);
  const outage = { with: outageCost(through), without: outageCost(unbroken) };
  const steady = { direct: steadyApps(direct.calls), through: steadyApps(through.calls) };
  const batch = {
    direct: direct.byCaller["nightly-batch"],
    through: through.byCaller["nightly-batch"],
  };

  const claims: [string, boolean][] = [
    [
      "with no gateway, the two steady apps lose calls to the burst and to failing providers",
      steady.direct.refused > 0 && steady.direct.failed > 0,
    ],
    [
      "through the gateway, every call from the two steady apps is answered",
      steady.through.answered === steady.through.sent,
    ],
    ["some of those answers took a later try", steady.through.rescued > 0],
    [
      "the slowest answer comes sooner through the gateway",
      steady.through.slowestMs < steady.direct.slowestMs,
    ],
    [
      "through the gateway, no call is lost at a provider",
      through.total.refused + through.total.failed === 0,
    ],
    [
      "the batch job gets fewer answers through the gateway",
      batch.through.answered < batch.direct.answered,
    ],
    ["the batch job has calls held at the gate", batch.through.held > 0],
    [
      "the breaker wastes fewer tries on the provider that is down",
      outage.with.wastedTries < outage.without.wastedTries,
    ],
    [
      "with and without the breaker, every call past the gate is answered",
      [through, unbroken].every(({ total }) => total.answered + total.held === total.sent),
    ],
    [
      "the line is closed once, and opens again after the provider is back",
      through.closures.length === 1 && (outage.with.closedToMs ?? 0) > OUTAGE.toMs,
    ],
    ["calls pass over the closed line", outage.with.skips > 0],
    [
      "the slowest answer in the outage comes sooner with the breaker",
      outage.with.slowestMs < outage.without.slowestMs,
    ],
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
    "steady-sent": String(steady.direct.sent),
    "steady-lost": String(steady.direct.refused + steady.direct.failed),
    "steady-refused": String(steady.direct.refused),
    "steady-failed": String(steady.direct.failed),
    "steady-rescued": String(steady.through.rescued),
    "slowest-direct": secondsText(steady.direct.slowestMs),
    "slowest-through": secondsText(steady.through.slowestMs),
    ...troubleSlots(),
    "down-seconds": String((OUTAGE.toMs - OUTAGE.fromMs) / 1000),
    "wasted-with": String(outage.with.wastedTries),
    "wasted-without": String(outage.without.wastedTries),
    "breaker-failures": String(SCENARIO.breaker.failures),
    "breaker-seconds": String(SCENARIO.breaker.openMs / 1000),
    "closed-late": secondsText(outage.with.closedToMs! - OUTAGE.toMs),
    "outage-slowest-with": secondsText(outage.with.slowestMs),
    "outage-slowest-without": secondsText(outage.without.slowestMs),
    outage: outageRows(OUTAGE.line.name, unbroken, through),
    "batch-direct": String(batch.direct.answered),
    "batch-through": String(batch.through.answered),
    "batch-held": String(batch.through.held),
    graph: graphRows(through),
    tally: tallyRows(through),
    proof: proofRows(direct, through),
    strip: strip(through, selected),
    duration: String(SCENARIO.durationMs),
    "picked-at": String(through.calls[selected]!.at),
    "picked-text": callText(through.calls[selected]!, through),
    ticket: ticket(through.calls[selected]!, through),
  };
}

/** When each provider misbehaves, in whole seconds, for the caption. */
function troubleSlots(): Record<string, string> {
  return Object.fromEntries(
    Object.values(SCENARIO.trouble)
      .flat()
      .flatMap(({ kind, fromMs, toMs }) => [
        [`${kind}-from`, String(fromMs / 1000)],
        [`${kind}-to`, String(toMs / 1000)],
      ]),
  );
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
