import type { Replay, Tally, Traced } from "./sim/replay.ts";
import { CALLERS, LINES, SCENARIO, type CallerName } from "./sim/scenario.ts";

/** HTML for every drawing on the page. The build writes it into index.html and the page reuses it. */

const WIDTH = SCENARIO.durationMs / 10;
const HEIGHT = 32;
const MID = 20;

/** Where a tick sits: above the line (answered), short below it (turned away), or across it (held at the gate). */
export type TickKind = "up" | "down" | "across";

export interface Tick {
  readonly at: number;
  readonly kind: TickKind;
}

const SPAN: Record<TickKind, readonly [number, number]> = {
  up: [3, MID],
  down: [MID, 29],
  across: [8, 28],
};

function segment(tick: Tick): string {
  const [from, to] = SPAN[tick.kind];
  return `M${tick.at / 10} ${from}V${to}`;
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

/** A call as its tick: above the line when answered, across it when held, short below it when refused. */
const tickOf = (call: Traced): Tick => ({
  at: call.at,
  kind: call.outcome === "answered" ? "up" : call.outcome === "held" ? "across" : "down",
});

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
    const calls = replay.calls.filter((call) => call.line === line.name);
    const answered = calls.filter((call) => call.outcome === "answered").length;
    const refused = calls.length - answered;
    return row(
      line.name,
      `${answered} answered, ${refused} refused`,
      calls.map(tickOf),
      `${line.name}: ${plural(answered, "call", "calls")} answered and ${refused} refused.`,
    );
  });
  return gate + lines.join("");
}

function cells(caller: string, tally: Tally): string {
  return `<tr><th scope="row" data-quoted>${caller}</th><td>${tally.sent}</td><td>${tally.answered}</td><td>${tally.held}</td><td>${tally.refused}</td></tr>`;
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
    `<svg class="track strip" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="Call ${selected + 1} of ${replay.calls.length} on the time axis.">` +
    `<path class="quiet" d="${all}"/><path class="chosen" d="M${chosen.at / 10} 2V30"/></svg>`
  );
}

const secondsText = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function outcomeText(call: Traced): string {
  if (call.outcome === "held") return "Held at the gate";
  if (call.outcome === "answered") return `Answered by ${call.line}`;
  return `Refused by ${call.line}`;
}

/** The three steps of one call, in plain words, with the call's own numbers. */
export function steps(call: Traced, replay: Replay): [string, string, string] {
  const reached =
    call.outcome === "answered"
      ? `${call.model} runs on ${call.line}, which answered in ${call.latencyMs} ms.`
      : `${call.model} runs on ${call.line}, which refused the call. Its own limit was spent.`;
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
    reached,
  ];
}

/** One call printed as a ticket: four facts, then the three steps. */
export function ticket(call: Traced, replay: Replay): string {
  const facts: [string, string, boolean][] = [
    ["Call", `${call.id + 1} of ${replay.calls.length}, at ${secondsText(call.at)}`, false],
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
