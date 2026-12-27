import load from "../results/load.json" with { type: "json" };
import { dollars, NANOS_PER_DOLLAR, PRICE_TABLE } from "./core/prices.ts";
import {
  budgetRows,
  callText,
  featured,
  graphRows,
  loadRows,
  millisText,
  outageRows,
  proofRows,
  secondsText,
  strip,
  tallyRows,
  ticket,
  usageRows,
} from "./render.ts";
import type { LoadResults } from "./load/measure.ts";
import { replayDirect, replayThroughGateway, usageOf } from "./sim/replay.ts";
import { OUTAGE, outageCost, replayWithBudget, spendOf, steadyApps } from "./sim/results.ts";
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
  const unbroken = await replayThroughGateway(stream, SCENARIO.defaultRate, { breaker: null });
  const outage = { with: outageCost(through), without: outageCost(unbroken) };
  const { caller, limitNanos } = SCENARIO.budget;
  const budgeted = await replayWithBudget(stream);
  const spend = { with: spendOf(caller, budgeted), without: spendOf(caller, through) };
  const unspent = limitNanos - spend.with.usage.costNanos;
  const beside = steadyApps(budgeted.calls);
  const { abandoned } = usageOf(through.calls);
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
    ["without a budget the batch job spends more", spend.without.usage.costNanos > limitNanos],
    ["with one it has calls stopped", unspent >= 0 && spend.with.overBudget > 0],
    [
      "each call it had stopped could have cost more than was left at the end",
      (spend.with.smallestStoppedNanos ?? 0) > unspent,
    ],
    ["the budget costs the two steady apps no answer", beside.answered === beside.sent],
    ["some tries were abandoned at the timeout", abandoned > 0],
    ...loadClaims(load),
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
    usage: usageRows(through),
    "abandoned-tries": String(abandoned),
    "price-large": SCENARIO.pricedAs["atlas-large"],
    "price-small": SCENARIO.pricedAs["brook-small"],
    "price-source": PRICE_TABLE.source,
    "price-date": longDate(PRICE_TABLE.readOn),
    budget: `$${(limitNanos / NANOS_PER_DOLLAR).toFixed(2)}`,
    "budget-stopped": String(spend.with.overBudget),
    "budget-spent": dollars(spend.with.usage.costNanos),
    "budget-unspent": dollars(unspent),
    "budget-most": dollars(spend.with.smallestStoppedNanos!),
    "no-budget-spent": dollars(spend.without.usage.costNanos),
    "budget-rows": budgetRows(caller, through, budgeted),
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
    ...loadSlots(load),
  };
}

function loadClaims({ run, gateway, direct }: LoadResults): [string, boolean][] {
  return [
    ["the load test was measured on GitHub Actions", run !== null],
    ["the gateway's thread was busy the whole time", gateway.busy.low > 0.99],
    [
      "a call through the gateway takes longer than one straight to the provider",
      gateway.latencyMs.p50.median > direct.latencyMs.p50.median,
    ],
  ];
}

/** What the load test measured, from the committed result: the build does not run it again. */
function loadSlots(results: LoadResults): Record<string, string> {
  const { measuredOn, machine, settings, direct, gateway } = results;
  return {
    "load-rows": loadRows(results),
    "load-rate": String(settings.steady.perSecond),
    "load-half": millisText(gateway.latencyMs.p50.median),
    "load-half-direct": millisText(direct.latencyMs.p50.median),
    "load-most": millisText(gateway.latencyMs.p99.median),
    "load-worst": millisText(gateway.latencyMs.p99.high),
    "load-carried": Math.round(gateway.callsPerSecond.median).toLocaleString("en-US"),
    "load-callers": String(settings.flatOut.callers),
    "load-rounds": String(settings.rounds),
    "load-date": longDate(measuredOn),
    "load-cores": String(machine.cores),
    "answer-from": String(SCENARIO.providerLatency.minMs / 1000),
    "answer-to": String(SCENARIO.providerLatency.maxMs / 1000),
  };
}

const longDate = (day: string): string =>
  new Date(day).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });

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
