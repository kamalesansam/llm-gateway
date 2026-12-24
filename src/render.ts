import { rescued, type Replay, type Tally, type Traced } from "./sim/replay.ts";
import { CALLERS, LINES, SCENARIO, type CallerName } from "./sim/scenario.ts";

/** HTML for every drawing on the page. The build writes it into index.html and the page reuses it. */

const WIDTH = SCENARIO.durationMs / 10;
const HEIGHT = 32;
const MID = 20;

/**
 * The shape of a tick: above the line (answered), the same in two pieces (answered on a later try),
 * short below the line (refused or failed), or across it (held at the gate).
 */
export type TickKind = "up" | "broken" | "down" | "across";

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
};

function segment(tick: Tick): string {
  return SPANS[tick.kind].map(([from, to]) => `M${tick.at / 10} ${from}V${to}`).join("");
}

/**
 * One row of the graph. Ticks are grouped by the second they fall in, and each group carries its
 * second as --i so the stylesheet can bring the groups in from left to right.
 */
export function track(ticks: readonly Tick[], label: string): string {
  const seconds = new Map<number, string[]>();
  for (const tick of ticks) {
    const second = Math.floor(tick.at / 1000);
    seconds.set(second, [...(seconds.get(second) ?? []), segment(tick)]);
  }
  const groups = [...seconds]
    .map(([second, paths]) => `<path style="--i:${second}" d="${paths.join("")}"/>`)
    .join("");
  return (
    `<svg class="track" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="${label}">` +
    `<path class="rail" d="M0 ${MID}H${WIDTH}"/>${groups}</svg>`
  );
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function row(name: string, count: string, ticks: readonly Tick[], label: string): string {
  return `<div class="row"><span class="row-name">${name}</span><span class="row-count num">${count}</span>${track(ticks, label)}</div>`;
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
  const lines = LINES.map((line) => {
    const ticks = triesOn(line.name, replay);
    const failed = ticks.filter((tick) => tick.kind === "down").length;
    const answered = ticks.length - failed;
    return row(
      line.name,
      `${answered} of ${ticks.length} tries answered`,
      ticks,
      `${line.name}: ${plural(answered, "try", "tries")} answered and ${failed} refused or failed.`,
    );
  });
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

/** Every call as a quiet tick, with the chosen one drawn strong. */
export function strip(replay: Replay, selected: number): string {
  const all = replay.calls.map((call) => `M${call.at / 10} 12V28`).join("");
  const chosen = replay.calls[selected]!;
  return (
    `<svg class="track strip" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">` +
    `<path class="quiet" d="${all}"/><path class="chosen" d="M${chosen.at / 10} 2V30"/></svg>`
  );
}

export const secondsText = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function outcomeText(call: Traced): string {
  if (call.outcome === "held") return "Held at the gate";
  if (rescued(call)) return `Answered on try ${call.tries.length}`;
  if (call.outcome === "answered") return `Answered by ${call.line}`;
  return call.outcome === "refused" ? `Refused by ${call.line}` : `Failed at ${call.line}`;
}

const TROUBLE = {
  refused: "was over its limit",
  failed: "failed",
  "timed-out": `gave no answer in ${SCENARIO.policy.timeoutMs / 1000} s`,
} as const;

/** What the providers did with a call, one clause for each provider it was sent to. */
function journey(call: Traced): string {
  const clauses: string[] = [];
  for (const { name } of LINES.toSorted(
    (a, b) => firstTry(call, a.name) - firstTry(call, b.name),
  )) {
    const tries = call.tries.filter((each) => each.provider === name);
    const last = tries.at(-1);
    if (!last) continue;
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

function firstTry(call: Traced, line: string): number {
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
  const first = `The key belongs to ${call.caller}. Its bucket holds ${capacity} tokens and gains ${replay.rate} a second.`;
  if (call.outcome === "held") {
    return [
      first,
      `The bucket was empty. The gateway answered 429 and said to come back in ${Math.ceil(call.retryAfterMs / 1000)} s.`,
      "The call never reached a provider, so it used none of the provider's limit.",
    ];
  }
  return [
    first,
    `The bucket had a token to spend. After this call it held ${call.remaining}.`,
    call.tries.length > 1 ? journey(call) : reached,
  ];
}

/** Which call this is, for the ticket and for the slider that picks it. */
export const callText = (call: Traced, replay: Replay): string =>
  `${call.id + 1} of ${replay.calls.length}, at ${secondsText(call.at)}`;

/** One call printed as a ticket: four facts, then the three steps. */
export function ticket(call: Traced, replay: Replay): string {
  const facts: [string, string, boolean][] = [
    ["Call", callText(call, replay), false],
    ["From", call.caller, true],
    ["Asked for", call.model, true],
    ["Outcome", outcomeText(call), false],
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
