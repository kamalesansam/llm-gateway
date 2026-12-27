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

## Round 2, 2026-12-23

Tested again on the rebuilt local preview with Playwright (Chromium): every width from round 1, all four limits, all 166 calls walked at each limit at 360, 390, 768 and 1280 px, the three pickers, reduced motion, JavaScript off, and the script held back 1.5 s. Each round 1 failure was checked on the live page, not from the diff.

### Checklist

- A1 PASS: no breach of rules 1 to 45 found. The ticket now reads "After this call it held 1." (also 0 and 2 to 19), so rule 45 holds. Still flat grounds, no shadow, radius, gradient, icon, italic, em dash or emoji.
- A2 PASS: computed colours are still only `#10294a`, `#dde9f4`, `#f2941f` and the quiet line; the new rail in each legend key uses the quiet line.
- A3 PASS: the table header no longer collides. Gaps between neighbouring headers at 360 px are 8.2, 16.2 and 13.6 px (Sent to Answered, Answered to Held, Held to Refused); at 390 px 14.8, 20.4 and 19.6 px; at 1280 px 46 px or more. No header leaves its cell. Faces, weights, sizes and tabular digits unchanged.
- A4 PASS: every sentence checked against the data again; the one-token sentence is correct for every value that occurs (0 to 19). No buzzwords, em dashes or emojis.
- A5 PASS: in the pair "nightly-batch, Gateway" the 73 held calls are now 73 strokes across the line and 0 short ticks below it; the short tick appears only where a provider refused (5, 9 and 53 with no gateway).
- B1 PASS: fresh 390 and 1280 px screenshots are in `docs/specs/screenshots/`; own screenshots retaken at every width.
- B2 PASS: no sideways scroll at 360, 390 or 430 px, gutters 16 px, all 15 controls 44 px or taller.
- B3 PASS: unchanged: https links only, no storage, complete without its script.
- B4 PASS: unchanged: no viewport unit sets a height on the main page, `100svh` on the 404 page, none animated.
- C1 PASS: the script is 27,481 bytes gzipped against the spec's 40 KB.
- C2 PASS: no images on the main page; the 404 picture is 59,868 bytes in AVIF and 65,954 in WebP.
- C3 PASS: 67 load animations, opacity only; transitions are transform at 150 ms on five buttons.
- C4 PASS: as reported by the builder, not run in this review: Lighthouse 13.9.1 mobile performance 100 on this local build, largest paint 0.8 s, layout shift 0, blocking time 0 ms. Measured here: layout shift 0 with the script held back 1.5 s.
- D1 PASS: the load drawing still ends at 3,970 ms; with JavaScript off the finished page is pixel-identical to the scripted one.
- D2 PASS: 0 animations and 0 transitions under reduced motion, finished graph from the first frame.
- D3 PASS: all four limits and all three pickers reached; pressed state, redraw and status line all correct ("5 a second: 98 answered, 37 held, 31 refused.").
- D4 PASS: hover and press only on buttons and links.
- E1 PASS: the three findings from round 1 are closed and a second pass found none new.
- E2 PASS: critique of the new 390 px screenshot: the header reads as five words, the three legend keys read as on, under and across a line, and the proof's last row now agrees with the sentence above it.
- E3 PASS: unchanged structure and labels; amber outline on all 15 controls; Enter and Space both press a limit and Enter moves the chosen call.
- E4 PASS: the page writes no data.
- F1 PASS: all nine criteria met or reported (below).
- F2 PASS: no TODO, placeholder, lorem ipsum or commented-out code.
- G PASS: unchanged from round 1: 404 page, titles, descriptions, favicon set, manifest, `robots.txt` and `sitemap.xml` all present and served. The Open Graph image is rendered after deploy and was not judged.

### Acceptance criteria

- 1 PASS: at 390 by 844 the first screen holds the headline, the standfirst and the whole graph; no sideways scroll at 360 px.
- 2 PASS: every figure in text and the table at all four limits match `results/replay.json`, and the drawings now match too: per app and row the counts of answered, refused and held marks equal the data.
- 3 PASS: page height stays 4872, 4707, 4330 and 4318 px at 360, 390, 768 and 1280 px through every press, the same heights as before the table change.
- 4 PASS: the ticket is 527.5 px at 360 and 390 px, 535.7 at 768 and 546.9 at 1280 for all 166 calls at all four limits; the new sentence stays within three lines.
- 5 PASS: answered stands on the line, refused hangs under it, held crosses it, in the graph, the proof and the legend, where each key now has its own piece of rail. Amber is only on the primary button and the focus ring.
- 6 PASS: ends at 3,970 ms, opacity only, once, absent under reduced motion.
- 7 PASS: all 15 controls 44 px or taller, reached by Tab in order, each with the amber outline.
- 8 PASS: as reported by the builder: Lighthouse mobile performance 100, layout shift 0.
- 9 PASS: see "Told apart".

### Reviewer's own lines

- Told apart: yes, as in round 1. Nothing changed that brings it nearer a sibling; the small rails in the legend make the drawing more its own.
- Refined: yes. The headings are untouched and the table header now has air between its words, which removes the one coarse spot from round 1.

Verdict: PASS

### Notes, not failed

- The roadmap's first row links to pull request 8, which is not open yet. The builder confirms the number when it opens; if it differs, the row must change before merge.
- The picture on the 404 page (`shot.avif`, `shot.webp`) was not retaken: its bytes are the same as in round 1, so it shows the old legend without rails.
- In the pair "nightly-batch, Gateway" the 73 held strokes are dense enough to merge into blocks at 390 px. They still read as crossing the line, which the refused ticks never do.
- Carried over from round 1 and still true: focus is lost when "Earlier call" or "Later call" hides itself under a keyboard user; with JavaScript off the buttons do nothing; the wide layout's `margin-left`, `margin-right`, `11rem` and `6rem` are not named tokens (rule 19); the new table column percentages are not in DESIGN.md either; the count column floats right of the tracks at 1280 px; the standfirst ends on "through." alone at 390 and 1280 px; reaching a late call takes many presses; the first screen has no link to the source; `robots.txt` sits under the repository path.

## Round 3, 2026-12-24

Tested on the local preview of the branch build with Playwright (Chromium) at 360, 390, 768 and 1280 px. Every limit pressed, all 166 calls walked at each of the four limits at all four widths and each ticket compared with a separate run of the replay code, the four pickers, the keyboard, reduced motion, JavaScript off, and the 404 page. The project's behaviour probe passes 201 of 201 checks at 360, 390 and 1280 px.

### Checklist

- A1 FAIL: rule 44, two statements on the page are not true (see A4). No other breach of rules 1 to 45 found.
- A2 PASS: computed colours are only `#10294a`, `#dde9f4`, `#f2941f` and the quiet line's mix; the new tick uses the pale ground.
- A3 PASS: three faces loaded, headlines at 400 (pending with the owner), sentence case, tabular counts, nothing under 14 px. Table headers keep at least 8.2 px between them at 360 px with the new "Lost" column.
- A4 FAIL: (a) the provider rows call every missed try "failed". With no gateway they read "37 failed" and "37 failed", but 67 of those 74 were refusals over the limit and 7 were failures, which is what the proof and `results/replay.json` say. At 5 a second "86 failed" is 76 refusals and 10 failures. (b) The standfirst says a burst "waits at the gate". Nothing waits: the gateway answers 429 at once, and the page's own ticket says so.
- A5 PASS: the gateway's own code runs in the page, and every tick drawn matches a try or a call in the replay.
- B1 PASS: 390 and 1280 px screenshots are in `docs/specs/screenshots/` and match the live page; own screenshots taken at four widths.
- B2 PASS: no sideways scroll at 360, 390, 768 or 1280 px, 16 px gutters, every control 44 px or taller.
- B3 PASS: https links only, no storage, complete without its script.
- B4 PASS: no viewport height on the main page, `100svh` on the 404 page, none animated.
- C1 PASS: the script is 29,389 bytes gzipped against the spec's 40 KB.
- C2 PASS: no images on the main page; the 404 picture is 37,539 bytes in AVIF and 68,662 in WebP, under the 70 KB line.
- C3 PASS: 67 load animations, opacity only; transitions are transform only.
- C4 PASS: as reported by the builder, not run here: Lighthouse mobile performance 100, largest paint 0.8 s, layout shift 0.003.
- D1 PASS: the load drawing ends at 3,970 ms; with JavaScript off the finished page is pixel-identical at 390 px.
- D2 PASS: 0 animations under reduced motion, with the finished graph there.
- D3 PASS: all four limits redraw the graph, table, ticket and status line, in 16 ms here and 53 ms with the processor slowed four times. "Next call sent again" is disabled and invisible with no gateway, keeps its 44 px place and is skipped by Tab.
- D4 PASS: hover and press only on buttons and links.
- E1 FAIL: the two findings under A4 are open.
- E2 FAIL: critique of the 390 px screenshot: the hierarchy holds and the proof is clearer than before, but the provider counts do not say they count tries, so "86 failed" sits above a table with 28 lost and nothing explains the gap.
- E3 PASS: headings in order, captioned table, every drawing labelled, `aria-pressed` on the limits, and a 2 px amber outline on every control reached by Tab.
- E4 PASS: the page writes no data and sends no request after load.
- F1 FAIL: criterion 2 is not met.
- F2 PASS: no TODO, placeholder or commented-out code.
- G PASS: the 404 page shows the new first screen with alt text; titles, descriptions, icons, manifest, `robots.txt`, `sitemap.xml` and a 1200 by 630 share image are all served; pull requests 8 and 12 and issues 3 to 7 exist.

### Acceptance criteria

- 1 PASS: at 390 by 844 the first screen holds the headline, the standfirst, the whole graph and its legend; no sideways scroll at 360 px.
- 2 FAIL: the figures in the caption, the proof, the table at all four limits and all 664 tickets match the replay. The word "failed" beside the provider counts does not match the file's use of it.
- 3 PASS: page height stays 5189, 5049, 4439 and 4427 px at 360, 390, 768 and 1280 px through every press and every call.
- 4 PASS: all four pickers move the call; the ticket is 553 px at 360 and 390, 457 at 768 and 466 at 1280 for every call at every limit.
- 5 PASS: whole above the line, in two pieces above it, short below it and across it are four shapes that need no colour. In the proof at 390 px all 13 broken ticks stand clear. In the hero most do; see the notes.
- 6 PASS: ends at 3,970 ms, opacity only, absent under reduced motion.
- 7 PASS: every control 44 px or taller, reached by Tab in page order, with the amber outline.
- 8 PASS: as reported by the builder: performance 100, layout shift 0.003.
- 9 PASS: see "Told apart".

### Reviewer's own lines

- Told apart: yes. No sibling is dark blue throughout, reads along a time axis or draws with ticks, and the broken tick makes the drawing more its own. The dark search page is still the nearest and shares only a pale serif headline on a dark ground.
- Refined: yes. The light Scotch modern headings are unchanged, the fourth mark is as fine as the other three, and the longer standfirst and caption stay quiet beside them.

Verdict: FAIL

1. Stop calling refusals failures in the provider rows. Replace "{n} answered, {n} failed" with wording that is true at every limit and says it counts tries, for example "41 of 51 tries answered". That measures 156 px at its longest and fits the 176 px count column. Change the spec's string with it, then retake the screenshots, the 404 picture and the share image. Unblocks A1, A4, E1, E2, F1, criterion 2.
2. Stop saying the burst waits. In the standfirst, replace "A burst from one app waits at the gate." with a sentence that is true of a 429, for example "A burst from one app is stopped at the gate." Change the spec's string and the same pictures. Unblocks A1, A4, E1. Rounds 1 and 2 passed the older form of this sentence; that was a miss.

### Notes, not failed

- In the hero at 390 px and the default limit, 5 of the 13 broken ticks touch or nearly touch a whole one. The one on Line A at about 4.5 s is mostly covered and reads as a notch. The proof shows the same calls clearly.
- Two limits pressed within about 16 ms can end on the first one pressed, because the replay that finishes last is the one drawn. A script can do it; a hand is unlikely to.
- The share image cuts through the legend at its lower edge.
- The standfirst ends on "another." alone at 768 px.
- The spec still says "three buttons" under "Decisions taken"; there are four pickers.
- Open in issue 9 and unchanged: focus lost when a picker hides itself, many presses to reach a late call, the unnamed 11rem and 6rem columns, the count column's distance at 1280 px, no source link on the first screen, and the batch job's held strokes merging at 390 px.

## Round 4, 2026-12-24

A short round on the rebuilt local preview, at 360, 390, 768 and 1280 px: the two failures from round 3, the spec's strings, the retaken pictures and whatever sits beside them. The behaviour probe passes 201 of 201 checks at 360, 390 and 1280 px. Lines not named here stand as graded in round 3.

### Round 3 failures

- 1 CLOSED: the provider rows now read "{answered} of {tries} tries answered", and every pair is right at every limit: 35 of 45 and 39 of 45 at 1 a second, 41 of 51 and 52 of 61 at 2, 47 of 133 and 54 of 130 at 5, 41 of 78 and 51 of 88 with no gateway. The unit is said, so the rows no longer clash with "Lost". No count overflows its column at any width.
- 2 CLOSED: the standfirst says "A burst from one app is stopped at the gate.", which is what a 429 does.

### Lines graded again

- A1 PASS: both rule 44 breaches are gone and the new strings break no other rule.
- A4 PASS: both sentences are true, and the spec carries the same strings.
- B1 PASS: the 390 and 1280 px screenshots, the 404 picture and the share image all show the new words.
- B2 PASS: no sideways scroll at the four widths.
- C1 PASS: the script is 29,393 bytes gzipped.
- C2 PASS: the 404 picture is 37,291 bytes in AVIF and 69,364 in WebP, under the 70 KB line.
- D3 PASS: page height stays 5216, 5049, 4439 and 4427 px at 360, 390, 768 and 1280 px through every limit.
- E1 PASS: no finding from round 3 is left open.
- E2 PASS: at 390 px the longer counts sit on one line with their row names, with room between them.
- F1 PASS: criterion 2 is met, and the other eight stand.

### Reviewer's own lines

- Told apart: yes, unchanged from round 3.
- Refined: yes. The counts are longer and still quiet.

Verdict: PASS

### Notes, not failed

- At 360 px the standfirst now takes a sixth line and ends on "another." alone.
- The spec still says "three buttons" under "Decisions taken"; there are four.
- The share image still cuts through the legend at its lower edge.
- The other notes of round 3 and the items of issue 9 stand.

## Round 5, 2026-12-24

Graded only what this branch changes: the slider over the picker strip, the focus hand-over, the counts beside the tracks, the named tokens, the source link, the guard for two fast presses and the new pictures. Tested with Playwright (Chromium) by mouse and keyboard at 360, 390 and 1280 px, by touch at 360 and 390 px, with JavaScript off, and the first screen at 360, 390, 768 and 1280 px. The behaviour probe passes 201 of 201 checks at 360, 390 and 1280 px. No iPhone, simulator, WebKit or Firefox build was at hand, so the iPhone finding comes from reading WebKit's source, not from a device.

### Checklist

- A1 PASS: no breach of rules 1 to 45 in the diff.
- A2 PASS: no new colour; the slider's track and handle are invisible.
- A3 PASS: the source link is Overpass 600 at 16 px, as DESIGN.md says for a text button.
- A4 FAIL: "Drag along the stream to pick a call." is not true on an iPhone, where a drag that starts away from the handle does nothing (failure 1).
- B1 PASS: the retaken 390 and 1280 px screenshots match the live page.
- B2 FAIL: the slider is 48 px tall, but on an iPhone its touch target for dragging is only 28 px wide (failure 1). The source link is 44 px tall, and there is no sideways scroll at the four widths.
- C1 PASS: the script is 29,598 bytes gzipped against 40 KB.
- C2 PASS: the 404 picture is 40,395 bytes in AVIF and 67,204 in WebP, with its new height set in the page.
- C3 PASS: no new animation.
- D3 FAIL: on touch, scrolling the page with a finger that starts on the strip changes the chosen call (failure 2). Everything else holds: page height stays 5300, 5133, 4523 and 4443 px at 360, 390, 768 and 1280 px through every limit, and does not change on any slider move.
- D4 PASS: no new hover or press effect.
- E1 FAIL: the two findings below are open.
- E2 PASS: at 390 px the link sits quietly between the standfirst and the caption, and the whole graph and legend stay on the first screen. At 1280 px the counts now sit 16 px from the ends of their tracks.
- E3 PASS: the slider is named "Call" and its value reads "31 of 166, at 9.0 s", updated on every move. The amber outline is 2 px at 2 px offset around the whole strip. Arrow keys move one call, Page Up and Page Down about 3 s, Home and End to the first and last call. Enter on "Later call" at the last call hands focus to "Earlier call", and the reverse at the first.
- F1 FAIL: with failures 1 and 2 open, the spec's "a tap or drag on the strip" is not what happens on a phone.
- F2 PASS: no TODO, placeholder or commented-out code.
- G PASS: the share image is 1200 by 630 and now holds the whole graph and its legend; the 404 picture shows the new first screen.
- Spec and DESIGN.md PASS: the link, the slider, the new sentence and the "four buttons" line are in the spec; `--count-w` and `--term-w` are in DESIGN.md with their uses.

### The slider

- Mouse: a click at either end picks call 1 and call 166, a click near the top edge works, and a drag follows the pointer.
- Alignment: the handle's centre is within 2 px of the strong stroke everywhere at 360 and 390 px, and within 2.6 px at 1280 px.
- Touch in Chromium: a tap and a sideways drag pick the right call and do not scroll the page. A vertical swipe scrolls the page, and also moves the call.
- JavaScript off: the strip and ticket look as before, and a click on the slider changes nothing on the page.
- Two fast presses: 5 a second then 2 a second now ends on 2 a second.

### Reviewer's own lines

- Told apart: yes. A stream that is dragged along its own time axis takes the page further from its siblings.
- Refined: yes. The slider adds no visible part, and the counts read with their tracks.

Verdict: FAIL

1. Give the slider a handle an iPhone can catch. WebKit starts a touch drag only within 12.5 px of the handle on each side, so a 3 px invisible handle leaves a 28 px target and a drag begun elsewhere on the strip does nothing. Make the handle 20 px wide, which gives 45 px, and make the input 20 px wider than the strip, 10 px over each side, so the handle's centre stays on the stroke; the 16 px gutters have room. Name the 20 px in DESIGN.md. Reword the sentence to what works everywhere, for example "Drag the marker along the stream, or tap it, to pick a call." Check it on a real iPhone. Unblocks A4, B2, E1, F1.
2. Do not let a page scroll change the call. At 360 and 390 px a vertical swipe that starts on the strip scrolls the page and moves the ticket from call 31 to call 146, even with a 40 px swipe. The browser sends `input` first and `pointercancel` when the scroll takes over. Remember the chosen call on `pointerdown` and put it back on `pointercancel`; tried in the page, this returned to call 31 both times. Unblocks D3, E1, F1.

### Notes, not failed

- The arrow keys are caught with modifiers held too, so Alt and Left, which goes back a page on Windows and Linux, is swallowed while the slider has focus. Let the key through when Alt, Ctrl or Meta is down.
- The ticket is a live region, so a screen reader may read the slider's value and then the whole ticket on every arrow press. Worth hearing once with VoiceOver.
- On the first screen the link pushes the limit buttons just below the fold at 390 by 844, and the time axis below it at 360 by 740. Criterion 1 asks only for the top of the graph.
- Some calls are too close together to reach by dragging at 390 px. The arrow keys and "Earlier call" and "Later call" reach them all.
- Acceptance criterion 4 still names only the four pickers. Add the slider to it.
- The held strokes merging at 390 px is now a written decision in DESIGN.md, with its reason.

## Round 6, 2026-12-24

A short round on the rebuilt local preview: the two slider failures of round 5, the arrow keys with a modifier held, the changed strings and the parts beside them. Tested with Playwright (Chromium) by mouse, touch and keyboard at 360, 390 and 1280 px, and with JavaScript off. The behaviour probe passes 201 of 201 checks at 360, 390 and 1280 px. No iPhone, simulator or WebKit build was at hand, so nothing here was run on an iPhone. Lines not named here stand as graded in round 5.

### Round 5 failures

- 1 CLOSED, not run on an iPhone: the strip reads the pointer itself over its full width and 48 px height, and the native input takes no pointer events, so the 28 px limit on the native handle no longer applies. A drag that starts far from the stroke follows the pointer at all three widths, by mouse and by touch, and holds on past the strip's end.
- 2 CLOSED: a vertical swipe that starts on the strip scrolls the page and leaves the ticket on call 31. Tried 200 and 40 px up, 150 px down and 160 px up with a slight slant, at all three widths. A sideways drag with a slight slant still picks a call and does not scroll.

### Lines graded again

- A1 PASS: no breach of rules 1 to 45 in the new code or strings.
- A4 PASS: "Drag along the stream, or tap it, to pick a call." is what the strip does.
- B2 PASS: the touch target is the whole strip, 328 by 48 px at 360 px wide; no sideways scroll.
- C1 PASS: the script is 29,796 bytes gzipped against 40 KB.
- D3 PASS: page height stays 5300, 5133 and 4443 px at 360, 390 and 1280 px through every limit, tap, drag and key, and 4523 px at 768 px through every limit.
- E1 PASS: no finding from round 5 is left open.
- E3 PASS: the label, value text and amber outline are unchanged; arrows, Home, End and Page Down work as before, and the value matches the ticket after every pointer move. Alt, Ctrl or Meta with an arrow is left to the browser.
- F1 PASS: criterion 4 now names the slider and holds.
- F2 PASS: no TODO, placeholder or commented-out code.
- Spec and DESIGN.md PASS: both carry the new sentence or behaviour: a drag from anywhere, a tap, and a swipe that changes nothing.
- Neighbours PASS: the four pickers and four limits work after a drag, a right click picks nothing, no text is selected by dragging, and with JavaScript off a click on the strip changes nothing.

### Reviewer's own lines

- Told apart: yes, unchanged from round 5.
- Refined: yes. Nothing visible was added at rest.

Verdict: PASS

### Notes, not failed

- The 390 and 1280 px screenshots in `docs/specs/screenshots/` were not retaken and still show the old sentence. Retake them before merging.
- After a mouse click or a drag the amber focus ring appears round the strip and stays, because the script moves focus to the slider. The ring is meant for the keyboard. Passing `focusVisible: false` to that `focus` call would keep it away where the browser supports it.
- Still to try on a real iPhone: a drag from an empty part of the strip, a page scroll that starts on it, and the slider under VoiceOver. The strip's drawing is replaced under the finger during a drag, which is the part most worth watching there.

## Round 7, 2026-12-25

Graded only what this branch changes and its neighbours: the closed line and the passed-over marks, the fifth legend entry, the section "A line that keeps failing is closed", the fifth picker and its ticket text, the roadmap row and the README's new text. Tested on the built page with Playwright (Chromium) at 360, 390 and 1280 px, with every one of the 166 calls opened at every limit, by keyboard, with JavaScript off and under reduced motion. The behaviour probe passes 245 of 245 checks at each width, the slider probe passes, and all 68 tests pass. The replay was also run again and its calls read one by one. Not tried on an iPhone.

### Checklist

- A1 PASS: no breach of rules 1 to 45 in the diff.
- A2 PASS: the closed line and its marks use the existing pale ground token; no new colour.
- A3 PASS: the new section uses the shipped faces and weights; counts are tabular; nothing is under 12 px.
- A4 FAIL: every figure in the new section matches `results/replay.json`, but two statements in the README are untrue (failures 1 and 2) and one ticket tells its call in the wrong order (failure 3).
- A5 PASS: both outage rows are drawn from the replay itself.
- B1 PASS: the 390 and 1280 px screenshots match the live page.
- B2 PASS: no sideways scroll at the three widths; every control is at least 44 px tall, the new picker included.
- B4 PASS: nothing animates in `dvh`; no height rule changed.
- C1 PASS: the script is about 31.1 KB gzipped against 40 KB.
- C3 PASS: the load drawing, the heavy stroke included, animates opacity only and ends at 3.97 s.
- C4 PASS: run here, Lighthouse 13.9.1 mobile performance 100, largest paint 0.8 s, layout shift 0.003, blocking time 0 ms.
- D1 PASS: the new section does not wait for a scroll, and with JavaScript off it is complete.
- D2 PASS: no animation runs under reduced motion.
- D3 PASS: page height stays 6136, 5918 and 5100 px at 360, 390 and 1280 px for every call at every limit. With no gateway the fifth picker is disabled and keeps its place.
- D4 PASS: the new picker has the text button's underline and nothing else.
- E1 FAIL: failure 3 is open.
- E2 PASS: at 390 px the closed stretch and the four marks above it read clearly against the thin rail, and the pair shows the difference before the text does.
- E3 PASS: Enter on the new picker moves through the calls passed over and wraps; the amber outline is 2 px at 2 px offset. Each drawing's label gives the closed time and the number of calls that passed over.
- F1 FAIL: criteria 2 and 3 to 10 hold on the page, but the spec's text for a ticket that passed over a closed line is not met at 5 a second (failure 3).
- F2 PASS: no TODO, placeholder or commented-out code.

### Acceptance criteria touched

- 1 PASS: headline, standfirst and the top of the graph are on the first screen at 390 px; no sideways scroll at 360 px.
- 2 PASS: the page's outage figures (5 s, 10, 4, 3 failures, 2 s, 2.9 s, 0.8 s, 1.0 s) match the file and the scenario, and the build now guards five more claims.
- 3 PASS: each limit redraws the graph, table and ticket at a fixed page height.
- 4 PASS: the slider and five pickers work; the ticket keeps its height for every call.
- 5 PASS: the closed line is told by weight and the passed-over call by shape; amber is only on the button and the ring.
- 6 PASS: 3.97 s, opacity only, absent under reduced motion.
- 7 PASS: 44 px or more, and reachable by keyboard.
- 8 PASS: 100, layout shift 0.003.
- 9 PASS: the closed stretch runs from 19.7 to 25.9 s and the marks sit at 20.3, 21.7, 23.5 and 24.5 s, as in the replay; 10 and 4 are the file's counts.
- 10 PASS: see "Told apart".

### Reviewer's own lines

- Told apart: yes. The heavy closed stretch on a train graph takes the page further from every sibling's first screen.
- Refined: yes. The type reads as luxury: a light, high-contrast serif at regular weight over a quiet sans. Nothing is heavy, blocky or like a game, and the 3 px stroke stays a line.

Verdict: FAIL

1. README, breaker table: the lead-in says the table is "for the 5 seconds Line A is down", and the row "Calls that passed over Line A" says 4. Only 2 of the 4 passed over it in those seconds (20.3 and 21.7 s). The other 2 came at 23.5 and 24.5 s, after it had recovered. `skips` is counted over the whole stream. Change the row to "Calls that passed over Line A, 2 of them after it had recovered", or move the time out of the lead-in and into the rows it is true of. Unblocks A4.
2. README, "What it does": "the call gets a 503 with `retry-after` at once" is not always true. While a provider's probe is out, `Breakers.waitMs` returns 0, `unavailable` in `src/core/route.ts` takes the smallest wait, and `src/core/gateway.ts` sends no `retry-after` for 0. Reproduced with one provider: 503 with `retry-after: 5` while open, then 503 with no header while the probe was out. Send at least 1 second whenever every provider was passed over, and add a test with a probe out. Unblocks A4.
3. Ticket at 5 a second, call 166: it reads "Line A answered. Line B was closed, so it was passed over. That took 0.6 s." The call passed over Line B first and then went to Line A. Both happen at the same millisecond, so `firstMet` in `src/render.ts` ties and the sort falls back to the order of `LINES`. On a tie put the provider that was passed over before the one that was tried last, or sort by the model's own provider order, and test it with a `brook-small` call. Unblocks A4, E1, F1.

### Notes, not failed

- The roadmap row links to pull request 14, which does not exist yet. The newest number is 13, so it is right only if the next issue or pull request opened is this one. Check the link before merging.
- At 390 by 844 the fifth legend entry falls below the first screen (the legend ends at 880 px), so the heavy line is seen before its key.
- "After 2 seconds it lets one call through" does not say what follows when that call fails, which is what happens here at 22.6 s. "If that call fails, it waits again" would explain the fourth wasted try and the long closed stretch.
- "What the breaker saves is the calls, and the time to find out again that nobody is there" is the hardest sentence in the section. Two short ones would read better. The median is 0.8 s both ways, as the README says and the page does not.
- README: "a slow failure from before the outage cannot close or open anything after it" is loose. The code guards against a try sent before the breaker last changed state, not before the outage. Say "from before the breaker opened".

## Round 8, 2026-12-25

A short round on the new build: the three failures of round 7, the changed sentences and the neighbours. Tested with Playwright (Chromium) at 360, 390 and 1280 px, with all 166 calls opened at every limit, by keyboard, with JavaScript off and under reduced motion. The behaviour probe passes 245 of 245 checks at each width, and all 71 tests pass. Lighthouse was not run again. Lines not named here stand as graded in round 7.

### Round 7 failures

- 1 CLOSED as worded, with a new gap: "4, of which 2 came after it was back" is true (23.5 and 24.5 s), but the 2 is not in the file the row cites (failure 1 below).
- 2 CLOSED: the same reproduction now gives a 503 with `retry-after: 1` while the probe is out, and `retry-after: 5` while the breaker is open. A test covers it.
- 3 CLOSED: in the browser at 5 a second, call 166 reads "Line B was closed, so it was passed over. Line A answered. That took 0.6 s." Ordering by the tries made before the skip is right, and also holds for a refusal at 0 ms. Both orders are tested.

### Lines graded again

- A1 PASS: no breach of rules 1 to 45 in the new strings.
- A4 FAIL: failures 1 and 2 below. The other changed sentences are true: a failed probe at 22.6 s does start the wait again, 0.8 s and 1.0 s match the file, and a result from before the breaker opened is ignored once it has.
- B1 PASS: both screenshots were retaken; the 390 px one shows the new text.
- B2 PASS: no sideways scroll at the three widths; controls are at least 44 px tall.
- C1 PASS: the script is about 31.1 KB gzipped against 40 KB.
- D3 PASS: page height stays 6161, 5943 and 5127 px at 360, 390 and 1280 px for every call at every limit.
- E1 PASS: the ticket order is fixed.
- E3 PASS: the fifth picker works by Enter and shows its amber outline.
- F1 PASS: the ticket now follows the spec at every limit.
- F2 PASS: no TODO, placeholder or commented-out code.

### Reviewer's own lines

- Told apart: yes, unchanged.
- Refined: yes, unchanged.

Verdict: FAIL

1. README, breaker table: "of which 2 came after it was back" cites `results/replay.json`, which holds only `skips: 4`. Nothing there gives the 2, and no test would catch it going stale, though the README says a test guards every number. Round 7 suggested this wording and missed that. Add the count to `OutageCost` in `src/sim/results.ts`, for example `skipsAfter`, and rebuild the file, or drop the 2 from the row. Unblocks A4.
2. Page and spec: "The breaker saves calls that cannot be answered, and a little time." comes straight after "every call that got past the gate is answered", so it seems to contradict it, and "saves calls" can be read as rescuing them. The section already calls these tries. Write "The breaker saves wasted tries, and a little time." Unblocks A4.

## Round 9, 2026-12-25

A short round: the two failures of round 8, the 404 page and the four retaken pictures. Tested with Playwright (Chromium) at 360, 390 and 1280 px; all 71 tests pass. Lines not named here stand as graded in rounds 7 and 8.

### Round 8 failures

- 1 CLOSED: `results/replay.json` now holds `lateSkips: 2` with the breaker and 0 without, counted in the code as skips at or after the end of the outage, and the test that rebuilds the file covers it. It backs the README's "of which 2 came after it was back".
- 2 CLOSED: the page, the spec and the README all say the breaker saves wasted tries and a little time. That is true (10 against 4, and 1.0 s against 0.8 s) and no longer clashes with the sentence before it.

### Lines graded again

- A1 PASS: no breach of rules 1 to 45 in the new strings.
- A4 PASS: every changed statement is true and backed by the file.
- A5 PASS: all four pictures show the present hero, with the closed line and the same counts as the page.
- B2 PASS: no sideways scroll on either page at the three widths; the 404 button is 48 px tall.
- C2 PASS: the 404 picture is 40,893 bytes in AVIF and 65,336 in WebP, both under 120 KB.
- D3 PASS: page height stays 6136, 5943 and 5127 px at 360, 390 and 1280 px through every limit.
- E1 PASS: no finding from rounds 7 and 8 is left open.
- E3 PASS: the 404 picture's alt text still describes it.
- F1 PASS: criteria 2 and 9 hold.
- F2 PASS: no TODO, placeholder or commented-out code.
- G PASS: the share image is 1200 by 630 and holds the graph and all five legend entries. The 404 picture is 716 by 1760, exactly twice its stated 358 by 880, so it is not stretched, and its fifth legend entry is whole.

### Reviewer's own lines

- Told apart: yes, unchanged.
- Refined: yes, unchanged.

Verdict: PASS

### Notes, not failed

- The roadmap's link to pull request 14 still has to be checked once that pull request is open.

## Round 10, 2026-12-26

Usage, cost and budgets: the new section, the Cost row on the ticket, the changed steps, the README and the budget code. Tested with Playwright (Chromium) at 360, 390 and 1280 px, at all four limits, with JavaScript off and under reduced motion. The server was run against a scripted upstream, and the gateway on its manual clock. The behaviour probe, the 94 tests and Lighthouse (100) were run by the builder and not repeated. Lines not named here stand as graded in round 9.

### Lines graded again

- A1 PASS: no breach of rules 1 to 45 in the new section. The prices shown are real ones (rule 21).
- A2 PASS: the new marks and table use the existing tokens.
- A3 PASS: nothing under 12 px, sentence-case headline, tabular figures.
- A4 FAIL: the page's sentences and numbers agree with `results/replay.json`, and all four models' standard rates, short and long, match the price list today. The README does not hold: failures 2, 3, 4 and 5.
- A5 PASS: the section is drawn from the gateway's own replay, and says what is invented.
- B1 PASS: both screenshots were retaken and match the page's present height.
- B2 PASS: no sideways scroll at the three widths, no clipped table cell at 360 px, every control at least 44 px tall.
- C1 PASS: the script is 34.3 KB gzipped against 40 KB.
- D1 PASS: the section looks the same, pixel for pixel, with JavaScript off.
- D2 PASS: and the same under reduced motion.
- D3 PASS: page height stays 7586, 7369 and 6324 px at 360, 390 and 1280 px through every limit.
- E1 PASS: no finding on the page.
- E2 PASS: the section reads in order for a non-expert: what a token is, the bill, the budget, what it saves, why money is left over. At 390 px the four stopped calls stand out above and below the block of held ones and can be counted.
- E3 PASS: the table has a caption and headers, and each drawing has a text label with its counts.
- E4 FAIL: failures 1, 2, 3 and 5.
- F1 PASS: criteria 2, 3, 5, 7, 10 and 11 hold.
- F2 PASS: no TODO, placeholder or commented-out code.

What held: 50 calls at one moment, two calls across midnight, a missing count, huge, null, fractional and infinite limits, `n`, a 30 MB body, a model with no price, and a budget of 0, null or words.

### Reviewer's own lines

- Told apart: yes. No sibling in `looks/` has a dark blue ground or a time axis.
- Refined: yes. The new section keeps the page's spacing, type and drawing.

Verdict: FAIL

1. `src/core/gateway.ts`: money set aside can be lost for good. An upstream that answers 200 with the JSON body `null` makes `result.body.usage` throw after the reserve and before the charge. The caller gets a 500 and the amount stays held. Four such answers locked a $0.05 key, and on the manual clock the key was still refused 28 days later, since held money outlives the period. Treat a body that is not an object as a failed answer in `src/providers/openai-compatible.ts`, and settle the reservation in a `finally`, so that no error can skip it. Add a test. Unblocks E4.
2. A caller that hangs up spends outside its budget. 20 calls reached the upstream and were dropped after 0.15 s: the key shows $0 spent, 0 answers and 0 abandoned tries. The provider may bill these just as it may bill a timed-out try, and an app with a short timeout does this all day. The README names only the gateway's own timeout. Charge the amount set aside when the caller leaves with a try out, or at least count the try in `abandoned_tries` and name the case under "Where a budget can still be passed". Unblocks E4 and A4.
3. The cost can read low, and the README says only that it can read high. (a) `service_tier` passes through: a call asking for `priority` reached the upstream and was charged at the standard rate, where the price list has double for the fast tier. (b) OpenAI's caching guide says caching is on by default, and that for GPT-5.6 and later writing to the cache costs 1.25 times the input rate. All four models in the table are of that kind. So "The real cost is charged either way" and "Cheaper cached input is not applied, so a cost can read high" are not true as they stand. For a key with a budget, refuse or price a tier other than the standard one. Set aside and charge input with the cache-write rate, or state plainly that writes are left out and a cost can read low by up to a quarter of its input. Unblocks A4 and E4.
4. README, "Run it locally": the budget example can never answer the README's own call. With `"budgetUsd":0.01` and a price of 2 and 10, the `curl` above it names no limit, gets 4,096 tokens, could cost $0.0411 and is refused every time. The usage command then shows only zeros. Raise the budget to 1, or add a `max_completion_tokens` to a call given in that step. Unblocks A4.
5. `src/server.ts`, `MODEL_PRICES`: bad prices pass the check at the start. `{"input":null,"output":null}` starts and makes the model free. 0.0004 rounds to 0 for the same result, while the README says every price is a whole number of nanodollars. A `long` with no rates starts too, and one answer above its threshold turned the key's spending into `NaN.000000NaN` and refused every call after it. Read the variable with a zod schema that covers `long`, and refuse a rate that is not a whole number of nanodollars for a token, or say in the README that it is rounded. Unblocks E4 and A4.

### Notes, not failed

- A misspelt key setting, such as `budgetUSD`, is ignored without a word, so the key has no budget. A strict schema for `GATEWAY_KEYS` would catch it.
- A very large `max_tokens` prints "$8.112963841460666e+26" in the error. It is refused correctly.
- The README names images as a way past the prompt estimate. A file sent by its id is the same case.
- Both upstreams share one price for a model name, so a fallback that charges more is counted at the first one's price.
- On a phone "4" can end a line with "tries that were abandoned" on the next. Starting the sentence with a word would read better.
- The control repo's entry for this look does not yet name the sixth mark, the full-height tick.
- The roadmap's link to pull request 17 has to be checked once that pull request is open.

## Round 11, 2026-12-26

A short round on the fixes of round 10: the same reproductions against the new code, over real HTTP and on the manual clock, the reworded README, and the page at 360, 390 and 1280 px. Lines not named here stand as graded in round 10.

### Round 10 failures

- 1 CLOSED: a `null` body now gives a 502 with nothing left set aside. An error thrown while an answer is handled charges the most the call could cost and frees the rest, and 28 days on the key is answered again.
- 2 CLOSED: of 20 calls dropped after 0.15 s, 4 reached the upstream, each was charged at its most and counted in `abandoned_tries`, and the other 16 got a 429. Hanging up while the answer is being read is caught too.
- 3 CLOSED as worded, with a gap: a key with a budget gets a 400 for `priority`, `fast` or any unknown tier, for another key the cost counts as not known, and the README gives the cache rates correctly (1.25 and 2.5 times). The gap is failure 1 below.
- 4 CLOSED: the README's server command and `curl` give a 200 at $0.0103, and the usage command shows it.
- 5 CLOSED: null rates, a fourth decimal, a `long` with no rates, an extra field, a misspelt `budgetUSD` and a budget given as text all stop the server. No message held the key.

### Lines graded again

- A1 PASS: no breach of rules 1 to 45 in the new strings.
- A4 FAIL: failures 1 and 2 below. The changed sentence on the page is true and reads better.
- B1 PASS: both screenshots were retaken and match the page's height.
- B2 PASS: no sideways scroll at the three widths.
- C1 PASS: the script is 34.5 KB gzipped against 40 KB.
- D3 PASS: page height stays 7586, 7369 and 6324 px at 360, 390 and 1280 px through every limit.
- E4 FAIL: failures 1 and 2 below. 50 calls at once and calls across midnight still hold.
- F1 PASS: criteria 2, 3 and 10 hold.
- F2 PASS: no TODO, placeholder or commented-out code.

### Reviewer's own lines

- Told apart: yes, unchanged.
- Refined: yes, unchanged.

Verdict: FAIL

Both are small, and a sentence in the README would close either.

1. `src/core/gateway.ts`: `auto` and no tier at all are taken to cost what the table says, or less. OpenAI's Fast mode guide says a project can be set to Fast, and then requests that name no tier use it, at double the price. The answer reports the tier it ran on in `service_tier`, and the gateway does not read it: an answer marked `fast` with 1,000 tokens each way was charged $0.012 where the list says $0.024. Read the answer's `service_tier` and treat a tier with no price as an unknown cost, or say in the README that the upstream project must be on the standard tier, and correct the comment on `LISTED_TIERS`. Unblocks A4 and E4.
2. README: "When the cost is not known, a budget pays the most it could be" is not true of a 200 that breaks off or cannot be read. The upstream answered, and may bill, but the gateway calls it a failure, sends it once more and charges nothing: two tries reached the upstream, with $0 spent and 0 abandoned tries. Charge such a try like an abandoned one, or name it under "Where a budget can still be passed". Unblocks A4 and E4.

### Notes, not failed

- A budget too small or too large for the counter stops the server with "limitNanos must be a whole number above 0", which names neither the setting nor the key's name.
- If a try could not connect and the caller hangs up during the wait before the next one, that try is counted as abandoned and charged. It errs on the safe side.
- With a 30 s timeout, a slow provider can use up a small budget with no answers to show for it. The README says such tries are charged, and this is the cost of that choice.
- The comment above the price table still names only cheaper cached input as left out.
- The link to pull request 17 still has to be checked once it is open.

## Round 12, 2026-12-26

A short round on the two failures of round 11 and the code beside them, over real HTTP and on the manual clock. The 102 tests pass. The page's own files did not change, so its lines stand as graded in rounds 10 and 11.

### Round 11 failures

- 1 CLOSED: the tier the answer reports is read. An answer marked `fast` to a call that named no tier, or `auto`, is now charged the amount set aside, $0.0411, where the list price is $0.024. The README says this can still fall short of the real price and to keep such a project on the standard tier.
- 2 CLOSED: a 200 that broke off was sent twice, and both tries are counted in `abandoned_tries` and paid by the budget, $0.0203. A `null` body is treated the same way.

### Lines graded again

- A1 PASS: no breach of rules 1 to 45 in the new strings.
- A4 PASS: both changed README bullets match what the code does.
- E4 PASS: hang-ups before and during an answer are charged once each, a refused connection followed by a hang-up is charged nothing, and no money stays set aside after any of them. A budget outside $0.000001 to $1,000,000 stops the server with a message that names the setting.
- F1 PASS: criteria 2 and 10 hold, and the test that rebuilds `results/replay.json` passes.
- F2 PASS: no TODO, placeholder or commented-out code.

### Reviewer's own lines

- Told apart: yes, unchanged.
- Refined: yes, unchanged.

Verdict: PASS

### Notes, not failed

- The comment on `uncosted` in `src/core/ledger.ts` gives two reasons for an answer with no cost. A tier with no known price is now a third.
- The link to pull request 17 still has to be checked once it is open.

## Round 13, 2026-12-27

The load test of issue 5: its code, its committed result, the new section "What the gateway itself adds" at 360, 390, 768 and 1280 px, and the README. The 110 tests, the types and the lint pass. The load test was run once on a laptop and its result file put back. Lines not named here stand as graded before.

### Lines graded

- A1 PASS: no breach of rules 1 to 45 in the new section. It is text, one table and one text button.
- A2 PASS: no new CSS. The section uses the page's own classes and tokens.
- A3 PASS: Old Standard TT 400 for the heading, Overpass 400 and 600 for the rest, tabular digits in the table, nothing under 14 px.
- A4 FAIL: failure 1 below. The voice holds, and every figure is the one in the file.
- A5 PASS: the table is the committed result of a named CI run, and the page links to every round.
- B1 PASS: the screenshots are 8349 and 7198 px tall, the same as the page now, and show the section.
- B2 PASS: no sideways scroll at the four widths, 16 px gutters on a phone, and the new link is 44 px tall.
- C1 PASS: the script is 34.5 KB gzipped against 40 KB. The result is read by the build and is not in the script.
- C3 PASS: nothing in the section moves.
- D1 PASS: everything in it is visible at rest.
- D2 PASS: under reduced motion nothing in it is hidden or animated.
- D3 PASS: it takes no input and loads nothing. The page keeps its height at 360, 390 and 1280 px through all four limits.
- E3 PASS: a labelled section, a table with a caption and row and column headers, and a visible focus ring on the link, reached by keyboard.
- F1 FAIL: criteria 7, 11 and 12 hold. Criterion 2 does not: the build's check for "the most it can carry" passes while the sentence is too wide, failure 1.
- F2 PASS: no TODO, placeholder or commented-out code.

### The method

- Coordinated omission: avoided. Calls leave at seeded moments without waiting for answers, and the time runs from the moment each was due.
- Percentiles: nearest rank, correct. The medians, lows and highs follow from the rounds, and the README's and the page's figures follow from those.
- Failures: anything but a 200, or a broken connection, ends the run. None can be hidden in a figure.
- The bottleneck: the gateway's thread had no idle time in any of the five flat-out spells, and the same caller got 27,997 calls a second from the bare server, so the caller did not hold the gateway back. The README is right that the bare server's own figure is the caller's limit there.
- Fairness: both servers get the same calls at the same moments, the order changes each round, and the bodies sent back are about the same size.
- What is left out: the call to the provider. That is failure 1.

### Reviewer's own lines

- Told apart: yes. No sibling in `looks/` is dark blue throughout or set in this face, and the new section keeps both.
- Refined: yes. The heading is a fine serif at its regular weight, the table is hairlines and quiet figures, and nothing reads heavy or blocky.

Verdict: FAIL

1. `index.html`, the spec's content and the README: the ceiling is claimed for more than was measured. The provider in the load test is a function inside the gateway's own process, so the gateway never makes the second HTTP call that every call to a real provider needs. That call runs on the same one thread. With `openAiCompatible` pointed at the bare server in another process, and all else the same, one gateway on a laptop went from about 24,000 calls a second to about 10,000, and the median of one call at a time went from 0.07 to 0.15 ms, a part of which is the bare server's own time. So "that is the most it can carry on this machine" and the README's "the gateway's own ceiling there" are not true of a gateway in use, and "no time on a network is counted" does not tell the reader. Either measure it, with `openAiCompatible` calling a bare server in a process of its own, and publish those figures, or say it in both places: the provider is simulated inside the gateway's process, the call out to a real one is not counted, and with it the gateway carries fewer calls and adds more time. Then narrow both ceiling sentences to calls answered inside the process. Unblocks A4 and F1.

### Notes, not failed

- "This machine" on the page comes one paragraph before the machine is named, and a reader may take it for their own. "That machine", or naming GitHub's there, would settle it.
- Criterion 2 still says every number on the page matches `results/replay.json`. The new ones come from `results/load.json`, as criterion 11 says.
- The simulated provider's own small work is counted as the gateway's. It errs against the gateway.
- `scripts/load.ts` waits for ever if a server under test dies before it sends its port. A limit on the CI job's time would end it.
- That the load was chosen before the first run, and that the first CI run was kept, cannot be checked from the repo. It holds one commit of the result.
- The links to pull request 18 and to the CI run were not opened. Check both once the pull request is open.

## Round 14, 2026-12-27

A round on the failure of round 13: the load test with the provider in a process of its own, the new CI result, and the rewritten section and README. The 108 tests, the types and the lint pass. The full load test was not run again. Lines not named here stand as graded in round 13.

### Round 13 failure

- 1 CLOSED: the same calls now go to one stand-in provider twice, straight and through the real server with `openAiCompatible`, and the provider is its own process. So the gateway's own call over HTTP is in every figure. The ceiling fell from 6,627 to 1,910 calls a second and the median rose from 0.26 to 0.98 ms, on two different hosted machines, and the page and the README give the new figures only.

### Lines graded again

- A1 PASS: no breach of rules 1 to 45 in the new strings.
- A3 PASS: the same faces, sizes and tabular table as before.
- A4 PASS: every sentence of the section and the README's part on the load test matches the code or the file. The ceiling is now said of the machine that ran the test, and "more than twice as fast on the same laptop" is what round 13 measured, about 24,000 calls a second against 10,000.
- A5 PASS: the table's six figures, the worst round and the ceiling are those in `results/load.json`. All eight README cells, with their lows and highs, follow from its rounds.
- B1 PASS: the screenshots were retaken, and at 8419 and 7244 px they are as tall as the page.
- B2 PASS: no sideways scroll at 360, 390, 768 and 1280 px, and the link is 44 px tall.
- C1 PASS: the script is still 34.5 KB gzipped against 40 KB.
- C3, D1, D2 PASS: nothing in the section moves or is hidden, with or without reduced motion.
- D3 PASS: page height stays 8663, 8419 and 7244 px at 360, 390 and 1280 px through every limit.
- E3 PASS: the caption and headers name the new rows, and the link shows its focus ring from the keyboard.
- F1 PASS: criteria 2, 7, 11 and 12 hold, and criterion 2 names both files.
- F2 PASS: no TODO, placeholder or commented-out code. The withdrawn clock change left nothing behind.

### The method

- The bottleneck: the gateway's thread was busy at least 99.9% of every flat-out spell. The provider, called straight, was busy 60% of the time at 13,911 calls a second, seven times what the gateway sent it. So neither the caller nor the provider held the gateway back, and the README is right that the figure with no gateway is the caller's limit.
- Retries: the gateway tries a failed call again, which could have hidden a failure behind a 200. In a short check on a laptop, 29,139 calls with idle gaps of 5 and 7 s between bursts were all answered on the first try. A retry would also show in the time, since it waits first.

### Reviewer's own lines

- Told apart: yes, unchanged.
- Refined: yes, unchanged.

Verdict: PASS

### Notes, not failed

- README: "the first column is the most the caller could send" is true of the last row only. "The 13,911 in the first column" would say so.
- `scripts/load.ts` does not read `x-gateway-tries`, so a retry in CI would pass without a word. Ending the run on anything but 1 would settle it.
- DESIGN.md says the load table's times are a thousandth of the stream's axis. They are smaller still: 9.75 ms is about a three-thousandth of 30 s.
- The links to pull request 18 and to the new CI run were not opened. Check both once the pull request is open.
