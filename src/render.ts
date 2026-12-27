import { dollars } from "./core/prices.ts";
import type { LoadResults } from "./load/measure.ts";
import { rescued, type Closure, type Replay, type Tally, type Traced } from "./sim/replay.ts";
import { outageCost, usageByCaller } from "./sim/results.ts";
import { CALLERS, LINES, SCENARIO, type CallerName } from "./sim/scenario.ts";

/** HTML for every drawing on the page. The build writes it into index.html and the page reuses it. */

const WIDTH = SCENARIO.durationMs / 10;
const HEIGHT = 32;
const MID = 20;

/**
 * The shape of a tick: above the line (answered), the same in two pieces (answered on a later try),
 * short below the line (refused or failed), across it (held at the gate), hanging above it
 * without touching (passed over a closed line), or the full height of the track (over budget).
 */
export type TickKind = "up" | "broken" | "down" | "across" | "above" | "full";

export interface Tick {
  readonly at: number;
  readonly kind: TickKind;
}

const SPANS: Record<TickKind, readonly (readonly [number, number])[]> = {
  up: [[3, MID]],
  broken: [
    [3, 8],
    [14, MID],
  ],
  down: [[MID, 29]],
  across: [[8, 28]],
  above: [[5, 13]],
  full: [[0, 32]],
};

function segment(tick: Tick): string {
  return SPANS[tick.kind].map(([from, to]) => `M${tick.at / 10} ${from}V${to}`).join("");
}

/**
 * One row of the graph. Ticks are grouped by the second they fall in, and each group carries its
 * second as --i so the stylesheet can bring the groups in from left to right. While the line is
 * closed its rail is drawn heavy.
 */
export function track(
  ticks: readonly Tick[],
  label: string,
  closures: readonly Closure[] = [],
): string {
  const seconds = new Map<number, string[]>();
  for (const tick of ticks) {
    const second = Math.floor(tick.at / 1000);
    seconds.set(second, [...(seconds.get(second) ?? []), segment(tick)]);
  }
  const groups = [...seconds]
    .map(([second, paths]) => `<path style="--i:${second}" d="${paths.join("")}"/>`)
    .join("");
  const closed = closures
    .map(({ fromMs, toMs }) => {
      const to = Math.min(toMs ?? SCENARIO.durationMs, SCENARIO.durationMs);
      return `<path class="closed" style="--i:${Math.floor(fromMs / 1000)}" d="M${fromMs / 10} ${MID}H${to / 10}"/>`;
    })
    .join("");
  return (
    `<svg class="track" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="${label}">` +
    `<path class="rail" d="M0 ${MID}H${WIDTH}"/>${closed}${groups}</svg>`
  );
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function row(
  name: string,
  count: string,
  ticks: readonly Tick[],
  label: string,
  closures: readonly Closure[] = [],
): string {
  return `<div class="row"><span class="row-name">${name}</span><span class="row-count num">${count}</span>${track(ticks, label, closures)}</div>`;
}

const lost = (tally: Tally) => tally.refused + tally.failed;

/** A call as one tick, at its arrival. */
const tickOf = (call: Traced): Tick => ({
  at: call.at,
  kind: rescued(call)
    ? "broken"
    : call.outcome === "answered"
      ? "up"
      : call.outcome === "held"
        ? "across"
        : call.outcome === "over-budget"
          ? "full"
          : "down",
});

/** Every try one provider got, at the moment it got it. */
function triesOn(line: string, replay: Replay): Tick[] {
  return replay.calls.flatMap((call) =>
    call.tries.flatMap((each, index): Tick[] =>
      each.provider === line
        ? [
            {
              at: each.at,
              kind: each.outcome !== "answered" ? "down" : index === 0 ? "up" : "broken",
            },
          ]
        : [],
    ),
  );
}

/** Every call that passed over one provider, at the moment it did. */
function skipsOf(line: string, replay: Replay): Tick[] {
  return replay.calls
    .flatMap((call) => call.skips)
    .filter((skip) => skip.provider === line)
    .map((skip) => ({ at: skip.at, kind: "above" }));
}

/** When a line was closed and what passed over it, as a sentence for its drawing's label. */
function closedText(closures: readonly Closure[], skips: number): string {
  if (closures.length === 0) return "";
  const spells = closures.map(({ fromMs, toMs }) =>
    toMs === null
      ? `from ${secondsText(fromMs)} to the end`
      : `from ${secondsText(fromMs)} to ${secondsText(toMs)}`,
  );
  return ` Closed ${spells.join(" and ")}, when ${plural(skips, "call", "calls")} passed over it.`;
}

/** One provider's row: what it got, when it was closed and what passed over it. */
function lineRow(name: string, line: string, replay: Replay, count: (ticks: Tick[]) => string) {
  const ticks = triesOn(line, replay);
  const failed = ticks.filter((tick) => tick.kind === "down").length;
  const skips = skipsOf(line, replay);
  const closures = replay.closures.filter((closure) => closure.line === line);
  return row(
    name,
    count(ticks),
    [...ticks, ...skips],
    `${name}: ${plural(ticks.length - failed, "try", "tries")} answered and ${failed} refused or failed.${closedText(closures, skips.length)}`,
    closures,
  );
}

/** The outage, drawn twice on the same axis: the provider that is down, without a breaker and with. */
export function outageRows(line: string, without: Replay, withBreaker: Replay): string {
  const drawn = (name: string, replay: Replay) =>
    lineRow(name, line, replay, () => `${outageCost(replay).wastedTries} tries wasted`);
  return `<div class="pair"><h3>${line}</h3>${drawn("No breaker", without)}${drawn("Breaker", withBreaker)}</div>`;
}

/** The hero's rows: the gate, then one row for each provider. */
export function graphRows(replay: Replay): string {
  const held = replay.calls.filter((call) => call.outcome === "held");
  const gate = row(
    "Gate",
    replay.rate === null ? "No gate" : `${held.length} held`,
    held.map((call) => ({ at: call.at, kind: "across" })),
    replay.rate === null
      ? "No gateway, so no call is held."
      : `${plural(held.length, "call", "calls")} held at the gate.`,
  );
  const lines = LINES.map(({ name }) =>
    lineRow(name, name, replay, (ticks) => {
      const answered = ticks.filter((tick) => tick.kind !== "down").length;
      return `${answered} of ${ticks.length} tries answered`;
    }),
  );
  return gate + lines.join("");
}

function cells(caller: string, tally: Tally): string {
  return `<tr><th scope="row" data-quoted>${caller}</th><td>${tally.sent}</td><td>${tally.answered}</td><td>${tally.held}</td><td>${lost(tally)}</td></tr>`;
}

/** The body of the table under the graph: one row for each app. */
export function tallyRows(replay: Replay): string {
  return CALLERS.map((caller) => cells(caller, replay.byCaller[caller])).join("");
}

export function rateLabel(rate: number | null): string {
  return rate === null ? "No gateway" : `${rate} a second`;
}

/** The proof: each app's calls drawn twice on the same axis, straight and through the gateway. */
export function proofRows(direct: Replay, through: Replay): string {
  const ticksFor = (replay: Replay, caller: CallerName) =>
    replay.calls.filter((call) => call.caller === caller).map(tickOf);
  return CALLERS.map((caller) => {
    const straight = direct.byCaller[caller];
    const gated = through.byCaller[caller];
    return (
      `<div class="pair"><h3 data-quoted>${caller}</h3>` +
      row(
        "No gateway",
        `${straight.answered} of ${straight.sent}`,
        ticksFor(direct, caller),
        `${caller} with no gateway: ${straight.answered} of ${straight.sent} calls answered.`,
      ) +
      row(
        "Gateway",
        `${gated.answered} of ${gated.sent}`,
        ticksFor(through, caller),
        `${caller} through the gateway: ${gated.answered} of ${gated.sent} calls answered.`,
      ) +
      `</div>`
    );
  }).join("");
}

/** What each app's answers used: one row for each app. */
export function usageRows(replay: Replay): string {
  const usage = usageByCaller(replay);
  const count = (tokens: number) => tokens.toLocaleString("en-US");
  return CALLERS.map((caller) => {
    const { promptTokens, completionTokens, costNanos } = usage[caller];
    return `<tr><th scope="row" data-quoted>${caller}</th><td>${count(promptTokens)}</td><td>${count(completionTokens)}</td><td>${dollars(costNanos)}</td></tr>`;
  }).join("");
}

/** The app that has a budget, drawn twice on the same axis: without one and with it. */
export function budgetRows(caller: CallerName, without: Replay, withBudget: Replay): string {
  const drawn = (name: string, replay: Replay) => {
    const { answered, held, overBudget } = replay.byCaller[caller];
    const spent = dollars(usageByCaller(replay)[caller].costNanos);
    return row(
      name,
      `${spent} spent`,
      replay.calls.filter((call) => call.caller === caller).map(tickOf),
      `${caller}, ${name.toLowerCase()}: ${answered} calls answered, ${held} held and ${overBudget} over budget, for ${spent}.`,
    );
  };
  return `<div class="pair"><h3 data-quoted>${caller}</h3>${drawn("No budget", without)}${drawn("Budget", withBudget)}</div>`;
}

/** The time a call takes with no model to wait for: straight to the provider, then through the gateway. */
export function loadRows({ direct, gateway }: Pick<LoadResults, "direct" | "gateway">): string {
  const drawn = (name: string, { latencyMs: { p50, p95, p99 } }: LoadResults["direct"]) =>
    `<tr><th scope="row">${name}</th>${[p50, p95, p99].map(({ median }) => `<td>${millisText(median)}</td>`).join("")}</tr>`;
  return drawn("No gateway", direct) + drawn("Gateway", gateway);
}

/** Every call as a quiet tick, with the chosen one drawn strong. */
export function strip(replay: Replay, selected: number): string {
  const all = replay.calls.map((call) => `M${call.at / 10} 12V28`).join("");
  const chosen = replay.calls[selected]!;
  return (
    `<svg class="track strip" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">` +
    `<path class="quiet" d="${all}"/><path class="chosen" d="M${chosen.at / 10} 2V30"/></svg>`
  );
}

/** The space does not break, so a unit never starts a line on its own. */
export const secondsText = (ms: number) => `${(ms / 1000).toFixed(1)}\u00a0s`;

export const millisText = (ms: number) => `${ms.toFixed(2)}\u00a0ms`;

export function outcomeText(call: Traced): string {
  if (call.outcome === "held") return "Held at the gate";
  if (rescued(call)) return `Answered on try ${call.tries.length}`;
  if (call.outcome === "answered") return `Answered by ${call.line}`;
  if (call.line === null) return "Every line was closed";
  return call.outcome === "refused" ? `Refused by ${call.line}` : `Failed at ${call.line}`;
}

const TROUBLE = {
  refused: "was over its limit",
  failed: "failed",
  "timed-out": `gave no answer in ${SCENARIO.policy.timeoutMs / 1000} s`,
} as const;

/** What became of a call, one clause for each provider it passed over or was sent to. */
function journey(call: Traced): string {
  const clauses: string[] = [];
  for (const { name } of LINES.toSorted(
    (a, b) => firstMet(call, a.name) - firstMet(call, b.name),
  )) {
    const tries = call.tries.filter((each) => each.provider === name);
    const last = tries.at(-1);
    if (!last) {
      if (passedOver(call, name)) clauses.push(`${name} was closed, so it was passed over.`);
      continue;
    }
    const misses = tries.flatMap(({ outcome }) =>
      outcome === "answered" ? [] : [TROUBLE[outcome]],
    );
    const kinds = [...new Set(misses)].join(", then ");
    const what = kinds && misses.length > 1 && !kinds.includes(",") ? `${kinds} twice` : kinds;
    const answered = last.outcome === "answered";
    clauses.push(`${name} ${[what, answered ? "answered" : ""].filter(Boolean).join(", then ")}.`);
  }
  const end = call.outcome === "answered" ? "That took" : "No one answered. The app heard after";
  return `${clauses.join(" ")} ${end} ${secondsText(call.latencyMs)}.`;
}

const passedOver = (call: Traced, line: string) =>
  call.skips.some((skip) => skip.provider === line);

/** Where a provider comes in a call's story, by the first try there or by the skip. */
function firstMet(call: Traced, line: string): number {
  const skip = call.skips.find((each) => each.provider === line);
  if (skip) return skip.afterTries - 0.5;
  const index = call.tries.findIndex((each) => each.provider === line);
  return index === -1 ? Infinity : index;
}

/** The three steps of one call, in plain words, with the call's own numbers. */
export function steps(call: Traced, replay: Replay): [string, string, string] {
  const reached =
    call.outcome === "answered"
      ? `${call.model} runs on ${call.line}, which answered in ${secondsText(call.latencyMs)}.`
      : call.outcome === "refused"
        ? `${call.model} runs on ${call.line}, which refused the call. Its own limit was spent.`
        : `${call.model} runs on ${call.line}, which failed. The app got an error.`;
  if (replay.rate === null) {
    return [
      `With no gateway, ${call.caller} calls the provider on the account every app shares.`,
      "Nothing counts this app's calls apart from the others.",
      reached,
    ];
  }
  const capacity = replay.rate * SCENARIO.burstSeconds;
  const first = `The key belongs to ${call.caller}. It may have ${capacity} calls saved up, and gains ${replay.rate} a second.`;
  if (call.outcome === "held") {
    return [
      first,
      `It had none left. The gateway answered 429 and said to come back in ${Math.ceil(call.retryAfterMs / 1000)} s.`,
      "The call never reached a provider, so it used none of the provider's limit.",
    ];
  }
  return [
    first,
    `It had a call to spend. After this one, ${call.remaining} ${call.remaining === 1 ? "was" : "were"} left.`,
    call.tries.length !== 1 || call.skips.length > 0 ? journey(call) : reached,
  ];
}

/** Which call this is, for the ticket and for the slider that picks it. */
export const callText = (call: Traced, replay: Replay): string =>
  `${call.id + 1} of ${replay.calls.length}, at ${secondsText(call.at)}`;

/** One call printed as a ticket: five facts, then the three steps. */
export function ticket(call: Traced, replay: Replay): string {
  const facts: [string, string, boolean][] = [
    ["Call", callText(call, replay), false],
    ["From", call.caller, true],
    ["Asked for", call.model, true],
    ["Outcome", outcomeText(call), false],
    ["Cost", call.costNanos ? dollars(call.costNanos) : "Nothing", false],
  ];
  const rows = facts
    .map(
      ([term, value, quoted]) =>
        `<div><dt>${term}</dt><dd${quoted ? " data-quoted" : ""}>${value}</dd></div>`,
    )
    .join("");
  const list = steps(call, replay)
    .map((text) => `<li>${text}</li>`)
    .join("");
  return `<dl>${rows}</dl><ol>${list}</ol>`;
}

/** The first call the gateway held: the page opens the ticket on it. */
export function featured(replay: Replay): number {
  const held = replay.calls.find((call) => call.outcome === "held");
  return held?.id ?? 0;
}
