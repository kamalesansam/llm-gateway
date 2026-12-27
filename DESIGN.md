# DESIGN.md: llm-gateway

Sources of truth, in order: the owner's design rules (45 numbered "never" rules and a review checklist, kept outside this repo), then `results/replay.json` and the replay code that writes it, and `results/load.json` from the load test, which every number on the page comes from. If this file and a source disagree, the source wins and this file is fixed.

Add to this file first, then use. A colour, size, spacing step or radius that is not here does not exist.

## 1. Visual theme and atmosphere

A gateway is a dispatcher: calls arrive, each is sent down a line, and some are held at the gate. Dispatchers draw that as a train graph, with time running left to right, one row for each line and one stroke for each train. The page is that drawing, as a blueprint.

It belongs to this product because its subject is traffic over lines that fill up, and no drawing shows a burst, a hold and a refusal on one axis as plainly.

The page is Prussian blue from top to bottom. The pale ground appears once, as the ticket of a single call. Density is low: one drawing and one idea on each screen. What a visitor remembers is the block of ticks at the gate while the two lines below keep their even pace.

Mood: exact, calm, technical, nocturnal, legible.

## 2. Colour palette and roles

| Token | Value | Role |
| --- | --- | --- |
| `--dark` | `#10294a` | The ground of the whole page. Text on the ticket. |
| `--page` | `#dde9f4` | Text and every stroke on the dark ground. The ground of the ticket. |
| `--accent` | `#f2941f` | The primary button's fill and the focus ring. Nothing else. |
| `--on-accent` | `#10294a` | Text on the primary button. |
| `--skeleton-dark` | `color-mix(in srgb, var(--page) 40%, var(--dark))`, `#62768e` | The quiet line: rails, table rules, the border of a limit button that is not pressed, the unchosen ticks in the picker. |
| `--skeleton` | `color-mix(in srgb, var(--dark) 12%, var(--page))` | Kept for the shared stylesheet. Nothing on this page uses it. |

Measured contrast:

| Pair | Ratio |
| --- | --- |
| `--page` text on `--dark` | 11.85:1 |
| `--dark` text on `--page` (the ticket) | 11.85:1 |
| `--on-accent` on `--accent` (button text) | 6.28:1 |
| `--accent` on `--dark` (button fill, focus ring) | 6.28:1 |
| `--accent` on `--page` | 1.89:1, so nothing amber sits on the ticket and nothing on the ticket takes focus |
| `--skeleton-dark` on `--dark` (control borders) | 3.12:1 |

The primary button sits on the dark ground. The focus ring is the plain accent outline everywhere, since every control is on the dark ground.

States are never told apart by colour. A call that was answered is a tick above its line, one answered on a later try is the same tick in two pieces, a try the provider refused or failed is a short tick below the line, a call held at the gate is a tick across the gate's row, a call that passed over a closed line is a short tick that hangs above it, and a call stopped by a budget is a tick the full height of the track. A closed line is a heavier line.

## 3. Typography

| Job | Family | Weight | File | Bytes |
| --- | --- | --- | --- | --- |
| The voice: h1, h2 | Old Standard TT | 400 | `old-standard-tt-latin-400-normal.woff2` | 22,872 |
| The fittings: everything else | Overpass | 400 | `overpass-latin-400-normal.woff2` | 16,108 |
| | Overpass | 600 | `overpass-latin-600-normal.woff2` | 16,692 |
| | | | Total | 55,672 |

Old Standard TT is a modern face in the Scotch manner, the class of type that nineteenth-century timetables and scientific tables were set in, which is where a train graph comes from. Overpass descends from road-sign lettering, which suits a page about routing.

Measured with the control repo's `font_metrics.py`: Old Standard TT has a cap height of 0.712 and an x-height of 0.456; Overpass 0.700 and 0.511. The cap heights are within 0.012, so the two align in a lockup. Overpass has the higher x-height and carries everything under 17 px. Its default digits are proportional and its `tnum` feature makes them tabular, so every row count, table and ticket value carries `font-variant-numeric: tabular-nums`. The voice never sets a number.

| Token | Phone to laptop | Value |
| --- | --- | --- |
| `--fs-h1` | 38 to 72 | `clamp(2.375rem, 1.444rem + 3.82vw, 4.5rem)` |
| `--fs-h2` | 30 to 48 | `clamp(1.875rem, 1.382rem + 2.022vw, 3rem)` |
| `--fs-standfirst` | 19 to 22 | `clamp(1.1875rem, 1.105rem + 0.337vw, 1.375rem)` |
| `--fs-prose` | 17 to 18 | `clamp(1.0625rem, 1.035rem + 0.112vw, 1.125rem)` |
| `--fs-label` | 14 | `0.875rem` |
| `--fs-small` | 13 | `0.8125rem`, kept for later sections |

Element rules:

- h1: the voice, 400, leading 1.04, tracking -0.015em, sentence case, balanced. Its two sentences are kept whole where they fit: three lines from 360 to 430 px, two lines from 768 px.
- h2: the voice, 400, leading 1.08, tracking -0.015em, at most two lines at every width tested.
- h3 (an app's name in the proof): Overpass 600 at 14 px.
- Standfirst: Overpass 400, leading 1.4, measure 34rem.
- Prose: Overpass 400, leading 1.5, measure 34rem.
- Labels, captions, table cells, row names and counts: Overpass at 14 px, leading 1.4; names and headers at 600.

Loading: self-hosted WOFF2, `font-display: swap`, with metric-matched fallbacks on Georgia and Arial from `font_metrics.py`. Only the voice is preloaded. `font-synthesis: none`.

The headline weight of 400 is the default shipped, waiting on the owner's yes.

## 4. Component stylings

- **Primary button** ("Read the source", "Back to the gateway"): accent fill, `--on-accent` text, Overpass 600 at 16 px, 48 px tall, square. Hover `translateY(-1px)`, press `scale(0.98)`, 150 ms.
- **Text button** (the source link under the standfirst, the five call pickers, the price list link, the load test's rounds, the roadmap links): Overpass 600, no fill or border, underline on hover and focus, 44 px tall. A picker that does not apply is disabled and invisible and keeps its place, and hands its focus to its neighbour first.
- **Limit button** (four, one pressed): 48 px tall, a 2 px border in the quiet line, Overpass 400. Pressed: the border in the pale ground and weight 600. `aria-pressed` carries the state. Hover and press move as the primary button does.
- **Track**: an SVG 32 px tall, as wide as its column, whose width is always the stream's 30 seconds. A rail in the quiet line at 20 of 32. Ticks are 1.5 px strokes in the pale ground that do not scale with the drawing: answered from 3 to 20, answered on a later try from 3 to 8 and 14 to 20, refused or failed from 20 to 29, held from 8 to 28, passed over from 5 to 13, which stops short of the line, stopped by a budget from 0 to 32, which stands out above and below a block of held calls. While a provider's breaker is open its rail is a 3 px stroke in the pale ground: the line is closed. A probe that fails or is answered during that time keeps its own mark on the heavy stroke. A held call takes the held mark in every drawing, the proof included, so a short tick below the line always means trouble at a provider. In the hero a provider's row draws every try it got, at the moment it got it; in the proof an app's row draws every call once, at its arrival.
- **Row**: a name (600), a count (tabular) and a track. Phone: name and count on one line, the track under them. Wide: name, track, count in one line, the count set left beside the end of its track.
- **Outage pair**: the proof's pair of rows, once more, for the provider that is down: every try it got with no breaker, then with one, with the tries wasted beside each.
- **Budget pair**: the same pair of rows for the app that has a budget: its calls with no budget, then with one, with the money spent beside each. A small legend under it names the three marks it uses, since the full-height tick appears nowhere else.
- **Legend**: the five tick shapes of the hero, each drawn on a short piece of rail so its place against the line can be read, each with its word. The one for a call passed over is drawn on the heavy stroke, so it explains the closed line too.
- **Tally table**: one row for each app; numbers right-aligned and tabular; rules in the quiet line; fixed column widths (30, 14, 22, 14 and 20 percent, by the longest header in each) so a change of limit moves nothing and two headers never touch at 360 px.
- **Spend table**: the tally table with four columns (31 percent, then 23 each): tokens in, tokens out and the cost in dollars to four places.
- **Load table**: the spend table's four columns once more, for the measured times: no gateway, then the gateway, in milliseconds to two places. It is a table and not a track, since its times are far too short for the stream's axis.
- **Picker strip**: every call as a quiet tick and the chosen call as a 3 px stroke the full height. A native range input 48 px tall lies over it with an invisible handle, so the strong stroke is what the visitor drags. It runs in time and lands on the nearest call; an arrow key moves by one call. A drag may start anywhere on the strip, a tap picks the call under it, and a swipe that scrolls the page changes nothing.
- **Ticket**: the pale ground, square, 24 px padding. Five facts as a `dl` with hairline rules in the dark, then three numbered steps. On a phone the first two steps hold three lines and the last holds four, since it may tell of two providers; from 600 px every step holds two. So the ticket has the same height for every call.
- **Roadmap row**: the step, its state (600) and a text button to its issue or pull request.
- **404**: the dark ground, the headline, one sentence, the primary button and a real picture of the page.

States: the page has no network request after it loads, no text input and no empty set, so loading, error, offline, slow network, no results, permission and validation do not arise. The spec argues each.

## 5. Layout principles

The spacing scale is the shared one: 8, 12, 16, 24, 32, 48 px (`--s1` to `--s6`), with a side inset of `clamp(16px, 3.5vw, 56px)`. This project adds `--s7: 96px`, the space between two sections.

Content is at most 68rem wide (`--content`). Text sits in a column of 34rem on the left. Drawings take the full content width. Text is never beside a drawing. In the wide layout the source link sits at the right, across from the standfirst.

Named dimensions: `--track-h: 32px`, `--tick: 1.5px`, `--tick-strong: 3px`, `--name-w: 7.5rem` and `--count-w: 11rem` (the columns of row names and counts in the wide layout), `--term-w: 6rem` (the terms on the ticket).

On a phone the 73 held calls of the burst fall in 95 px, so their strokes merge into blocks. That is kept: thinner strokes would make every other call faint, a solid block is what a burst looks like, and the count stands beside it.

Everything is square. `--radius-round` is not used.

## 6. Depth and elevation

There is none. The ticket is told from the page by its ground alone. Nothing overlaps, so the page has one layer and no `z-index`.

## 7. Do's and don'ts

- Do keep every track the same 30 seconds wide, so ticks in different rows line up.
- Do say beside every drawing that the calls are generated and the providers simulated.
- Do tell states apart by a tick's position and length.
- Don't colour a state. Don't put amber anywhere but the primary button and the focus ring (rules 5 and 6).
- Don't draw a terminal, a code window or monospace text (rule 20).
- Don't borrow a sibling's device: no boxes for characters, no square marks in a field, no uncovered line, no split ground, no slip that waits.
- Owned here: the time axis shared down the page, lines as rows and calls as ticks, the gate row, the pale ticket on a dark page.
- Leaned on most: rules 5, 6, 11, 13, 18, 20, 29, 32, 34, 38.

## 8. Responsive behaviour

Phone first. One wide layout from 960 px wide and 600 px tall: a row puts its name, track and count on one line, and the axis, legend and picker are inset to match the tracks. From 600 px the four limit buttons sit in one row; below it, two by two.

Tested at 360, 390, 430, 768, 1024 and 1280 px, and at 1280 by 609. No viewport units set a height. Every control is at least 44 px tall.

## 9. Agent prompt guide

Tokens at a glance: ground `#10294a`, line work `#dde9f4`, accent `#f2941f` for the primary button and focus only, quiet line `--skeleton-dark`. Old Standard TT 400 for h1 and h2, Overpass 400 and 600 for the rest, tabular digits.

Prompts that work:

1. "Add a row to the graph for a third provider, with the same track and the same tick shapes."
2. "Add a state for a call answered from a cache: choose a tick shape, add it to the legend and to this file first."
3. "Add a roadmap row for the new issue, in the same grid."

Before handing off: `npm test`, `npm run build`, the control repo's `check_demo.py` at 390 and 1280 px, and every limit and every picker pressed once.

## 10. Motion

Tokens: `--ease-standard: cubic-bezier(0.2, 0, 0, 1)`, `--dur-press: 150ms`.

| Moment | Trigger | What moves | Reduced motion |
| --- | --- | --- | --- |
| The stream arrives | Page load, once | The hero's ticks fade in second by second, left to right: 200 ms each, the last starting at 3.8 s, done in 4 s. Opacity only. | The finished graph from the start. |
| Press | Hover and press on a button | `translateY(-1px)` and `scale(0.98)`, 150 ms | None. |

A change of limit is a cut: the stream is already on screen. Nothing else moves.
