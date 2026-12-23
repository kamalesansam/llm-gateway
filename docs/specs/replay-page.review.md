# Review: the replay page

## Round 1, 2026-12-23

Tested on the local preview with Playwright (Chromium) at 360, 390, 430, 768, 1024 and 1280 px wide, and at 1280 by 609, 1366 by 657 and 1024 by 600. Every limit pressed, all 166 calls walked at each of the four limits at 360, 390, 768 and 1280 px, with reduced motion, with JavaScript off and with the script held back 1.5 s.

### Checklist

- A1 FAIL: no breach of rules 1 to 18, 20 to 39 or 41 to 43 found (flat grounds, no shadow, no radius, no gradient, no icons, no italic, sentence case, three font files, nothing under 14 px, no em dash, no emoji). Rule 45 is broken by the ticket sentence "1 were left after this call." (see A4). Rule 19 is a note below, not failed.
- A2 PASS: computed colours on the page are only `#10294a`, `#dde9f4`, `#f2941f` and the quiet line `color-mix` value; amber appears only on "Read the source" and the focus outline.
- A3 FAIL: families, weights, sizes, leading and tracking match DESIGN.md and all three faces report `loaded`. But the tally table's header row collides on a phone: at 390 px "Sent" ends at x 196.8 and "Answered" starts at x 196.8 and runs 5 px outside its own cell, so it reads "SentAnswered"; at 360 px the same, and "Held" and "Refused" sit 2 px apart.
- A4 FAIL: the ticket prints "The bucket had a token to spend. 1 were left after this call." for every call that leaves one token (the value runs from 0 to 19 across the four limits). All other copy checked against the data and holds; no buzzwords, em dashes or emojis.
- A5 FAIL: the product runs in the page on the real replay, but the proof draws it wrongly. In the pair "nightly-batch, Gateway" the 73 calls held at the gate are drawn as 73 short ticks below the line, which the legend names "Refused by the provider". The drawing says the providers refused 73 calls through the gateway; the data says they refused 0.
- B1 PASS: the builder's 390 and 1280 px screenshots are in `docs/specs/screenshots/` and match what the live page renders; own screenshots taken at every width listed above.
- B2 PASS: `scrollWidth` equals `clientWidth` at 360, 390 and 430 px, no element crosses the viewport edge, gutters are 16 px, and all 15 controls are 44 px or taller (limit buttons 48, text buttons 44, primary 48).
- B3 PASS: every link is https, nothing reads `localStorage` or `sessionStorage`, and the page is complete without its script.
- B4 PASS: no viewport unit sets a height on the main page; the 404 page uses `100svh`; nothing animates a viewport unit.
- C1 PASS: the one script is 27,482 bytes gzipped against the spec's 40 KB; the stylesheet is 2,777 bytes gzipped.
- C2 PASS: the main page has no images; the 404 picture is AVIF (59,868 bytes) with a WebP fallback (65,954 bytes), both under the 70 KB line, with width and height set.
- C3 PASS: the 67 load animations key only `opacity`; the only transitions are `transform` at 150 ms on the four limit buttons and the primary button.
- C4 run separately: not run in this review. Measured here for reference: layout shift 0 with the script held back 1.5 s.
- D1 PASS: nothing waits on an observer; the load animation is in the stylesheet, fills backwards from page load and ends at 3,970 ms; with JavaScript off the finished page is pixel-identical to the scripted one.
- D2 PASS: with reduced motion there are 0 animations and 0 transitions and the finished graph is there from the first frame.
- D3 PASS: each "does not arise" in the spec holds (no request after load, no text input, fixed stream); success is shown by the pressed border and weight, the redrawn graph and table, and the status line ("1 a second: 74 answered, 92 held, 0 refused.").
- D4 PASS: hover and press exist only on buttons and links; nothing else reacts.
- E1 FAIL: a pass against the rule list and the interface guidelines leaves three findings open: the header collision (A3), the held calls drawn as refused (A5) and the legend keys that cannot be told apart (criterion 5).
- E2 FAIL: critique of the 390 px screenshot: the table header reads "SentAnswered"; the legend's "Answered" and "Held at the gate" keys look like the same mark; the proof's last row contradicts the sentence above it.
- E3 PASS: one h1, h2 and h3 in order, labelled sections, a captioned table with scoped headers, every drawing an `img` with a sentence for a label, `aria-pressed` on the limits, a status line, and a 2 px amber outline at 2 px offset on all 15 controls (6.28:1 on the ground). Text is 11.85:1.
- E4 PASS: the page writes no data and sends no request after load.
- F1 FAIL: criteria 2 and 5 are not met (below).
- F2 PASS: no TODO, placeholder, lorem ipsum or commented-out code in `index.html`, `404.html` or `src/`.
- G PASS: 404 page in the look (headline, one sentence, the primary button, the real first screen as a picture with alt text); unique title and description on both pages; favicon, apple touch icon, two manifest icons and the manifest all answer 200; `robots.txt` and `sitemap.xml` are served; every page links onward. The Open Graph image is rendered after deploy and was not judged.

### Acceptance criteria

- 1 PASS: at 390 by 844 the first screen holds the three-line headline, the standfirst, the whole graph and the top of the limit buttons; no sideways scroll at 360 px.
- 2 FAIL: every figure in text matches `results/replay.json` (166 calls, 30 s, seed 20261223, 14 of 70, 2 a second, 23 where it had 43, 73 held, 2.5 a second, and the table at all four limits), and the build throws on five written claims. The proof drawing does not match: 73 held calls carry the refused mark.
- 3 PASS: each limit redraws the graph, the table and the ticket; the page height stays 4872, 4707, 4330 and 4318 px at 360, 390, 768 and 1280 px through every press.
- 4 PASS: the three pickers move the chosen call, "Next call turned away" always finds one and wraps; the ticket is 527.5 px tall at 360 and 390 px for all 166 calls at all four limits (535.7 at 768, 546.9 at 1280), and no step passes three lines.
- 5 FAIL: amber is only on the primary button and the focus ring, and no state is coloured. But states are not told apart: in the proof a held call and a refused call are the same mark, and in the legend the keys for "Answered" and "Held at the gate" are two lone strokes of nearly the same length with no line to place them against.
- 6 PASS: the load drawing ends at 3,970 ms, keys opacity only, runs once, and is absent under reduced motion.
- 7 PASS: all 15 controls are 44 px or taller, each is reached by Tab in page order, each shows the amber outline, and Enter presses a limit.
- 8 run separately: Lighthouse was not run here; layout shift measured 0.
- 9 PASS: see "Told apart".

### Reviewer's own lines

- Told apart: yes. No sibling is dark from top to bottom in a blue, none has a time axis or tick marks, and none opens without a top bar. The nearest is the dark charcoal first screen with a search box and a paper result block; this page shares only a pale serif headline on a dark ground and could not be taken for it. The bank form, the answer sheet, the price line, the split order book and the dark slip are each further away.
- Refined: yes. The Scotch modern at 400 has fine hairlines and reads as a timetable face at 38 px and at 72 px; the headings hold two or three lines with room. Overpass at 14 px is quiet beside it. Nothing reads as heavy, blocky or like a game. The one coarse spot is the crowded table header on a phone.

Verdict: FAIL

1. Draw held calls as held in the proof. In the pair rows, a call held at the gate must not use the short tick below the line that the legend gives to "Refused by the provider". Give it the held mark (the stroke across the line, as on the Gate row), and say so in DESIGN.md's track entry. Unblocks A5, E1, E2, F1, criteria 2 and 5.
2. Make the legend keys tell the three marks apart. Draw the rail through each key so the answered tick stands on the line, the refused tick hangs under it and the held tick crosses it. Unblocks criterion 5, E1, E2, F1.
3. Stop the table header colliding at 360 and 390 px. "Answered" overflows its fixed column into "Sent", and "Held" touches "Refused" at 360 px. Rebalance the column widths (the first column has room to give) so every header keeps at least 8 px from its neighbour at 360 px, with the page height unchanged. Unblocks A3, E1, E2.
4. Fix the ticket sentence for one token. "1 were left after this call." is wrong; word the step so it reads correctly for 0, 1 and many (for example "Tokens left after this call: 1."), keep it within three lines at 360 px, and update the spec's string. Unblocks A1 (rule 45), A4.

### Notes, not failed

- The roadmap's first row links to pull request 8, which did not exist when this was checked (issues 1 to 7 exist and are open). Confirm the number before merging, or the "Shipped" row is a dead link.
- "Earlier call" and "Later call" hide themselves when they stop applying. A keyboard user who presses "Later call" on call 165 loses focus to the top of the page. Moving focus to the neighbouring picker would fix it.
- With JavaScript off the seven buttons are visible and do nothing. The spec accepts this.
- The wide layout sets `margin-left` and `margin-right` on the axis and the picker, and uses `11rem` for the count column and `6rem` for the ticket's term column. Neither width is a named token in DESIGN.md (rule 19 and DESIGN.md section 5).
- At 1280 px the tracks stop about 190 px short of their counts, so the count column floats alone on the right.
- The standfirst ends on a one-word line ("through.") at 390 and 1280 px.
- "Pick any call from the stream" is true but slow: reaching call 166 from call 31 takes 135 presses.
- With no gateway, one refusal of a steady app's call falls at 16.2 s, 0.2 s after the burst's last second. "While the batch job runs" still reads as true.
- At "5 a second" the steady apps lose 10 calls to the providers, and at "1 a second" search has 7 calls held. The page shows both honestly; the copy's claims are scoped to the default limit.
- The first screen has no link to the source; it is at the foot of the page only. Each sibling's first screen carries one.
- On a project site the `robots.txt` sits under the repository path, where crawlers do not read it. The sitemap link in it is still correct.
