import "./styles/page.css";
import { featured, graphRows, strip, tallyRows, ticket } from "./render.ts";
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
const earlier = need<HTMLButtonElement>("#earlier");
const later = need<HTMLButtonElement>("#later");
const nextAway = need<HTMLButtonElement>("#next-away");
const nextRescued = need<HTMLButtonElement>("#next-rescued");
const rateButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-rate]")];

let rate: number | null = SCENARIO.defaultRate;
let current = await replayFor(rate);
let selected = featured(current);

function showTicket(): void {
  stripBox.innerHTML = strip(current, selected);
  ticketBox.innerHTML = ticket(current.calls[selected]!, current);
  earlier.disabled = selected === 0;
  later.disabled = selected === current.calls.length - 1;
  nextRescued.disabled = current.total.rescued === 0;
}

async function choose(next: number | null, label: string): Promise<void> {
  rate = next;
  current = await replayFor(next);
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

earlier.addEventListener("click", () => {
  selected = Math.max(0, selected - 1);
  showTicket();
});

later.addEventListener("click", () => {
  selected = Math.min(current.calls.length - 1, selected + 1);
  showTicket();
});

/** Moves to the next call of a kind, going round to the start of the stream after the last one. */
function skipTo(wanted: (call: Traced) => boolean): void {
  const ahead = [...current.calls.slice(selected + 1), ...current.calls.slice(0, selected + 1)];
  selected = ahead.find(wanted)?.id ?? selected;
  showTicket();
}

nextAway.addEventListener("click", () => skipTo((call) => call.outcome !== "answered"));
nextRescued.addEventListener("click", () => skipTo(rescued));

showTicket();
