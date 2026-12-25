import "./styles/page.css";
import { callText, featured, graphRows, strip, tallyRows, ticket } from "./render.ts";
import {
  replayDirect,
  replayThroughGateway,
  rescued,
  type Replay,
  type Traced,
} from "./sim/replay.ts";
import { generateStream, SCENARIO } from "./sim/scenario.ts";

// The page arrives complete from the build. This script reruns the same gateway code in the tab
// when the visitor changes the limit, and prints the ticket of the call they choose.

const stream = generateStream();
const replays = new Map<string, Promise<Replay>>();

function replayFor(rate: number | null): Promise<Replay> {
  const name = String(rate);
  const known = replays.get(name);
  if (known) return known;
  const fresh = rate === null ? replayDirect(stream) : replayThroughGateway(stream, rate);
  replays.set(name, fresh);
  return fresh;
}

function need<T extends Element>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`the page has no ${selector}`);
  return found;
}

const graph = need<HTMLElement>("#graph-rows");
const tally = need<HTMLElement>("#tally-rows");
const announce = need<HTMLElement>("#announce");
const stripBox = need<HTMLElement>("#strip");
const ticketBox = need<HTMLElement>("#ticket");
const slider = need<HTMLElement>(".slider");
const pick = need<HTMLInputElement>("#pick");
const earlier = need<HTMLButtonElement>("#earlier");
const later = need<HTMLButtonElement>("#later");
const nextAway = need<HTMLButtonElement>("#next-away");
const nextRescued = need<HTMLButtonElement>("#next-rescued");
const nextSkipped = need<HTMLButtonElement>("#next-skipped");
const rateButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-rate]")];

let rate: number | null = SCENARIO.defaultRate;
let current = await replayFor(rate);
let selected = featured(current);

function showTicket(): void {
  stripBox.innerHTML = strip(current, selected);
  const call = current.calls[selected]!;
  ticketBox.innerHTML = ticket(call, current);
  pick.value = String(call.at);
  pick.setAttribute("aria-valuetext", callText(call, current));
  // A button that is about to hide itself hands its focus to its neighbour.
  if (selected === 0 && document.activeElement === earlier) later.focus();
  if (selected === current.calls.length - 1 && document.activeElement === later) earlier.focus();
  earlier.disabled = selected === 0;
  later.disabled = selected === current.calls.length - 1;
  nextRescued.disabled = current.total.rescued === 0;
  nextSkipped.disabled = !current.calls.some(passed);
}

const passed = (call: Traced) => call.skips.length > 0;

async function choose(next: number | null, label: string): Promise<void> {
  rate = next;
  const replay = await replayFor(next);
  // Another limit was pressed while this one was being replayed.
  if (rate !== next) return;
  current = replay;
  for (const button of rateButtons)
    button.setAttribute("aria-pressed", String(button.dataset["rate"] === String(next)));
  // The stream is already on screen, so a change of limit is a cut, not a second drawing-in.
  graph.classList.remove("draws");
  graph.innerHTML = graphRows(current);
  tally.innerHTML = tallyRows(current);
  showTicket();
  const { total } = current;
  announce.textContent = `${label}: ${total.answered} answered, ${total.rescued} of them on a later try, ${total.held} held, ${total.refused + total.failed} lost.`;
}

for (const button of rateButtons) {
  const value = button.dataset["rate"];
  button.addEventListener("click", () => {
    void choose(value === "null" ? null : Number(value), button.textContent.trim());
  });
}

function move(by: number): void {
  selected = Math.min(current.calls.length - 1, Math.max(0, selected + by));
  showTicket();
}

earlier.addEventListener("click", () => move(-1));
later.addEventListener("click", () => move(1));

/** The slider runs in time, as the drawing under it does, and lands on the call nearest to it. */
function pickAt(at: number): void {
  selected = current.calls.reduce((near, call) =>
    Math.abs(call.at - at) < Math.abs(near.at - at) ? call : near,
  ).id;
  showTicket();
}

pick.addEventListener("input", () => pickAt(Number(pick.value)));

// Pointers are read from the whole strip, not the native handle: some phones only let a drag start
// on the handle itself, and a swipe that turns out to scroll the page has to give the call back.
let before: number | null = null;
const pickUnder = (event: PointerEvent) => {
  const { left, width } = slider.getBoundingClientRect();
  pickAt(((event.clientX - left) / width) * SCENARIO.durationMs);
};
slider.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  before = selected;
  slider.setPointerCapture(event.pointerId);
});
slider.addEventListener("pointermove", (event) => {
  if (before !== null && event.isPrimary) pickUnder(event);
});
slider.addEventListener("pointerup", (event) => {
  if (before === null || !event.isPrimary) return;
  before = null;
  pickUnder(event);
  pick.focus({ preventScroll: true, focusVisible: false });
});
slider.addEventListener("pointercancel", (event) => {
  if (before === null || !event.isPrimary) return;
  selected = before;
  before = null;
  showTicket();
});

// An arrow key moves by one call, however close together two calls are.
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
pick.addEventListener("keydown", (event) => {
  const by = ARROWS[event.key];
  if (by === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  move(by);
});

/** Moves to the next call of a kind, going round to the start of the stream after the last one. */
function skipTo(wanted: (call: Traced) => boolean): void {
  const ahead = [...current.calls.slice(selected + 1), ...current.calls.slice(0, selected + 1)];
  selected = ahead.find(wanted)?.id ?? selected;
  showTicket();
}

nextAway.addEventListener("click", () => skipTo((call) => call.outcome !== "answered"));
nextRescued.addEventListener("click", () => skipTo(rescued));
nextSkipped.addEventListener("click", () => skipTo(passed));

showTicket();
