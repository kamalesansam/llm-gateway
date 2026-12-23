import "./styles/page.css";
import { featured, graphRows, strip, tallyRows, ticket } from "./render.ts";
import { replayDirect, replayThroughGateway, type Replay } from "./sim/replay.ts";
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
const rateButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-rate]")];

let rate: number | null = SCENARIO.defaultRate;
let current = await replayFor(rate);
let selected = featured(current);

function showTicket(): void {
  stripBox.innerHTML = strip(current, selected);
  ticketBox.innerHTML = ticket(current.calls[selected]!, current);
  earlier.disabled = selected === 0;
  later.disabled = selected === current.calls.length - 1;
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
  announce.textContent = `${label}: ${total.answered} answered, ${total.held} held, ${total.refused} refused.`;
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

nextAway.addEventListener("click", () => {
  const count = current.calls.length;
  for (let step = 1; step <= count; step += 1) {
    const call = current.calls[(selected + step) % count]!;
    if (call.outcome !== "answered") {
      selected = call.id;
      break;
    }
  }
  showTicket();
});

showTicket();
