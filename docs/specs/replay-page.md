# The replay page

## Goal

Show in one screen that a gateway with a limit for each key keeps one busy app from spending the provider's limit for everyone, with the gateway's own code running in the page. It serves the site's one goal: a visitor understands what llm-gateway does and opens the source.

## Phone, 390 px

At rest, top to bottom:

1. The headline in three lines, the standfirst and a text link to the source.
2. The graph: a caption, then three rows (Gate, Line A, Line B), each a name, a count and a track of ticks on a 30 second axis. Under them the axis labels and a legend of the five tick shapes.
3. "Each app may send" and four limit buttons, two by two. "2 a second" is pressed.
4. A table: one row for each app, with sent, answered, held and lost.
5. The proof: each app's calls drawn twice, with no gateway and through it, with the count answered beside each.
6. A line that keeps failing is closed: Line A drawn twice, with no breaker and with one, with the tries wasted beside each, between two short pieces of text.
7. Every app has a bill, and can have a budget: a table of tokens and cost for each app, then the batch job drawn twice, with no budget and with one, with the money spent beside each, and a small legend of the three marks in it.
8. What the gateway itself adds: a table of measured times, straight to a provider and through the gateway, between two pieces of text.
9. Why it matters: two paragraphs.
10. One call, step by step: a strip with every call and the chosen one marked, five text buttons, and the call's ticket on the pale ground.
11. What is next: seven rows and the primary button.
12. The credit.

On load the hero's ticks arrive from left to right in 4 s. On a tap of a limit button the graph, the table and the ticket are redrawn at that limit, at once. On a tap of a picker, or a tap or drag on the strip, the strip's mark moves and the ticket prints that call. Nothing else changes and nothing below moves.

## Laptop, 1280 px

The same order in one column. Text keeps to 34rem on the left. Each row puts its name, track and count on one line, so the tracks run about 760 px. The headline is two lines. The four limit buttons sit in one row.

## Content

Numbers written as {name} are filled by the build from the replay, and those that start with load from `results/load.json`.

- Title: llm-gateway: one busy app cannot crowd out the rest
- h1: One app floods. The others still get answers.
- Standfirst: llm-gateway sits between your apps and the language models they call. A burst from one app is stopped at the gate. A call that meets a failing provider is sent again, or sent to another.
- Source link: Source on GitHub
- Caption: {calls} generated calls over {seconds} seconds, from three apps to two simulated providers. Time runs left to right. By script, Line B is slow from {slow-from} to {slow-to} s, Line A is down from {down-from} to {down-to} s, and Line B fails calls at random from {flaky-from} to {flaky-to} s.
- Row names: Gate, Line A, Line B. Counts: "{n} held" or "No gate"; "{answered} of {tries} tries answered".
- Axis: 0 s, 10 s, 20 s, 30 s.
- Legend: Answered. Answered on a later try. Refused or failed. Held at the gate. Line closed, call passed over.
- Control label: Each app may send. Buttons: 1 a second, 2 a second, 5 a second, No gateway.
- Table headers: App, Sent, Answered, Held, Lost. Rows: helpdesk, search, nightly-batch (the apps' own names, shown as data).
- h2: The same calls, with and without the gateway
- Sent straight to the providers, the two steady apps lose {steady-lost} of their {steady-sent} calls: {steady-refused} to the batch job's burst and {steady-failed} to failing providers. Through the gateway, at {default-rate} calls a second for each app, they lose none.
- Of the gateway's answers to them, {steady-rescued} took a later try. The slowest came after {slowest-through}, where the slowest with no gateway took {slowest-direct}.
- Pair rows: No gateway, Gateway, each with "{answered} of {sent}".
- The batch job pays for it. It gets {batch-through} answers where it had {batch-direct}, and its other {batch-held} calls are told how long to wait.
- Every figure comes from one command, npm run replay, which rebuilds the stream from seed {seed} and writes results/replay.json. A test fails if that file and the code disagree. The calls are generated and the providers are simulated: each provider allows {provider-rate} calls a second across all apps, and its bad spells are scripted. With no gateway, each call is tried once.
- h2: A line that keeps failing is closed
- Line A is down for {down-seconds} seconds. Without a circuit breaker, the gateway goes on calling it and wastes {wasted-without} tries. With one, it wastes {wasted-with}. It stops after {breaker-failures} failures in a row and passes the next calls straight to Line B. After {breaker-seconds} seconds it lets one call through, to see if the line is back. If that call fails, the wait starts again.
- Pair: Line A. Rows: No breaker, Breaker, each with "{n} tries wasted".
- It costs something too. The gateway learns that a line is back only when it looks, so Line A stayed closed for {closed-late} after it had recovered. Both ways, every call that got past the gate is answered. The breaker saves wasted tries, and a little time. The slowest answer to a call meant for Line A in the outage took {outage-slowest-with}, against {outage-slowest-without}.
- h2: Every app has a bill, and can have a budget
- Providers charge by the token, a piece of a word, for the text that goes in and the text that comes out. The gateway counts both for each app. At {default-rate} calls a second for each, the stream comes to this.
- Table headers: App, Tokens in, Tokens out, Cost. One row for each app, for its answers at the default limit.
- Give the batch job {budget} to spend, and {budget-stopped} of its calls are stopped. Its bill falls from {no-budget-spent} to {budget-spent}. The other two apps still get every answer.
- Pair: nightly-batch. Rows: No budget, Budget, each with "{dollars} spent". Legend: Answered. Held at the gate. Stopped by the budget.
- Before a call goes out, the gateway sets aside the most it could cost. When the answer is in, it gives back what was not used. So calls sent at the same moment cannot pass the budget together. The price of that is money left over: each stopped call could have cost {budget-most}, and {budget-unspent} was left at the end.
- The two models are invented, and priced as two real ones: atlas-large as {price-large} and brook-small as {price-small}, from OpenAI's price list as read on {price-date}. Token counts are generated. The table leaves out {abandoned-tries} tries that were abandoned at the timeout. A provider may bill for those too, and no answer says how much.
- Link: OpenAI's price list
- h2: What the gateway itself adds
- The calls above are simulated. This part is measured. The same calls were sent twice, {load-rate} a second: straight to a provider, and through the gateway's real server to that provider. It answers at once, so the difference is what the gateway adds.
- Table headers: Answered, Half in, 95% in, 99% in. Rows: No gateway, Gateway.
- Half of the calls were back in {load-half} through the gateway, against {load-half-direct} without it, and 99 in 100 in {load-most}. In the worst of {load-rounds} rounds that last figure was {load-worst}. The simulated models on this page take {answer-from} to {answer-to} s to answer.
- Then {load-callers} callers sent calls as fast as they were answered. One gateway process carried {load-carried} a second. Its one thread was busy the whole time, so that was its limit on the machine that ran the test.
- That was a GitHub Actions machine with {load-cores} cores, on {load-date}. The provider is a small server that reads each call and sends back a fixed answer. The callers, the gateway and the provider were three processes on that machine, so no time on a network is counted. The limit, the circuit breaker and a budget were all on. Each figure is the middle one of {load-rounds} rounds. The command is npm run load, and another machine will give other figures.
- Link: Every round, as measured
- h2: Why it matters
- A model provider limits how many calls one account may send. When several apps share the account, they share the limit. One job that sends a burst can spend all of it, and then a customer waiting on the help desk gets an error.
- Providers have bad minutes too. They slow down, drop calls or go dark, and every app that calls them does the same. A gateway handles both in one place: each app has its own allowance, and a call that fails goes to a provider that works.
- h2: One call, step by step
- Drag along the stream, or tap it, to pick a call. Its ticket shows what the gateway did with it at the limit chosen above.
- Pickers: Earlier call, Later call, Next call turned away, Next call sent again, Next call passed over.
- Ticket facts: Call ("{n} of {calls}, at {t} s"), From, Asked for, Outcome ("Held at the gate", "Answered by {line}", "Answered on try {n}", "Refused by {line}", "Failed at {line}"), Cost ("{dollars}" or "Nothing").
- Ticket steps, through the gateway: "The key belongs to {app}. It may have {capacity} calls saved up, and gains {rate} a second." Then "It had a call to spend. After this one, {n} were left." or "It had none left. The gateway answered 429 and said to come back in {n} s." Then "{model} runs on {line}, which answered in {n} s." or "{model} runs on {line}, which refused the call. Its own limit was spent." or "{model} runs on {line}, which failed. The app got an error." or "The call never reached a provider, so it used none of the provider's limit."
- Third step of a call tried more than once: a clause for each provider in the order it was tried ("{line} failed twice.", "{line} was over its limit, then answered.", "{line} gave no answer in {timeout} s."), then "That took {n} s." or "No one answered. The app heard after {n} s."
- Third step of a call that passed over a closed line: "{line} was closed, so it was passed over." in its place among the clauses above, then "{line} answered." and "That took {n} s."
- Ticket steps, with no gateway: "With no gateway, {app} calls the provider on the account every app shares." "Nothing counts this app's calls apart from the others." Then the provider's step as above.
- Answer times and costs are simulated. No time or money is really spent.
- h2: What is next
- Rows: Limits for each key, and this replay (Shipped, Pull request 8). Retries, timeouts and a second provider to fall back on (Shipped, Pull request 12). A circuit breaker for each provider (Shipped, Pull request 14). Usage and a budget for each key (Shipped, Pull request 17). A load test of the gateway itself (Shipped, Pull request 18). A learned router, rebuilt from the RouteLLM paper (Next, Issue 6). A recorded run against a real provider (Next, Issue 7).
- Primary button: Read the source
- Credit: A project by Sam Kamalesan. Code under the MIT licence. Old Standard TT and Overpass are set under the SIL Open Font Licence. The calls on this page are generated and the providers are simulated.
- 404: This page does not exist. The link may be old, or the address may have a typo. Button: Back to the gateway. Picture: the page's first screen on a phone.

## Motion

- The stream arrives: on load, once. The hero's ticks fade in by the second they fall in, left to right, done in 4 s. Opacity only, in the stylesheet, so it needs no script. Reduced motion: the finished graph from the start.
- Buttons: hover lifts 1 px, press scales to 0.98, 150 ms. Reduced motion: none.
- A change of limit and a change of call are cuts.

## Data and states

Input: one of four limits and one of the stream's calls. Output: the replay at that limit, computed in the tab by the gateway's own `handle` on a clock set to each call's arrival.

- Empty: does not arise. The stream is fixed and the page opens on the default limit and on the first call the gateway held.
- Loading: does not arise. The build writes the default graph, table, proof, strip and ticket into the HTML, and a replay takes a few milliseconds with no request.
- Error, offline, slow network: after the page and its script have loaded there is no request to fail. Without the script the page still shows everything at the default limit.
- No results: does not arise. "Next call turned away" always has a call to go to, since every limit leaves some call held or refused; the build's checks cover the default.
- Permission denied: nothing asks for one.
- "Next call sent again" and "Next call passed over" with no gateway: there is no such call, so the buttons are disabled and invisible and keep their places.
- Validation: there is no text input.
- Success: the pressed button changes its border and weight, the drawings change in place, and a status line for screen readers says the new totals.

## Budget

JS: under 40 KB gzipped (the gateway, its schema library and the page script). Images: none on the main page; the 404 picture under 70 KB.

## Acceptance criteria

1. At 390 px the first screen shows the headline, the standfirst and the top of the graph, with no sideways scroll at 360 px. (B1, B2)
2. Every number on the page matches `results/replay.json` or `results/load.json`, and the build fails if a claim in the copy stops being true. (A4, A5)
3. Pressing each limit redraws the graph, the table and the ticket, and the page's height does not change. (D3)
4. The slider and the five pickers move the chosen call; the ticket has the same height for every call. (D3)
5. States are told apart without colour, and amber appears only on the primary button and the focus ring. (A1, A2)
6. The load drawing ends within 5 s, uses opacity only, and is absent under reduced motion. (C3, D1, D2)
7. Every control is at least 44 px tall and reachable by keyboard with a visible focus ring. (B2, E3)
8. Lighthouse mobile performance is 90 or more with no layout shift. (C4)
9. The closed line and the calls that passed over it are drawn on the provider's row at the time they happened, and the two outage figures are the counts in `results/replay.json`. (A4, A5)
10. The token counts, the costs and the budget figures are those in `results/replay.json`, and the page names the price list and the day it was read. (A4, A5)
11. The load test's figures are those in `results/load.json`, the page says which machine and day they come from, and it says they are measured where the rest is simulated. (A4, A5)
12. The page could not be taken for any sibling in the control repo's `looks/`. (Told apart)

## Out of scope

A real provider. A budget the visitor can set. A way for the visitor to type their own stream.

## Decisions taken

- The rows are providers and the gate, and the apps appear in the table and the proof. One drawing cannot show both without colour.
- The visitor drags along the strip or uses the five buttons. The strip is one 48 px slider, not a target for each tick: a tick is 1.5 px wide and a tap target is 44.
- A change of limit is a cut. Drawing the stream in again each time would make the fourth press slower than the first.
- The proof stays at the default limit whatever the visitor chose, so its sentences stay true.

- The scripted trouble sits clear of the burst, so each effect can be seen alone. A refused try and a failed one share a mark, and the ticket says which it was.
- No key has a budget in the hero or the proof, so every figure there stands on the limits alone. The section on spending turns the batch job's budget on, as the section on the closed line turns the breaker off.
- The load test's figures come from a hosted GitHub Actions machine, not from a laptop: anyone can open a pull request and see the same job run. The first run in CI was kept as it came, and measured again when the review of round 13 found that the provider ran inside the gateway's own process. No test compares the figures, since they belong to the machine.
- The budget is ten cents, and the size of each app's calls is a round number, all set once before the replay was run with them.
- "Token" means a piece of a word on this page. The code's token bucket is told on the ticket as calls saved up.
- The code says a breaker is open when it lets nothing through. The page says the line is closed, which is what a reader who has never met a circuit breaker expects, and what a train graph calls it.
- The breaker opens after 3 failures and waits 2 s, set once before the replay was run. The gateway's own default is 5 and 30 s, too long for a stream of 30 s.

## Owner decisions and exceptions

- Headline weight 400 where the rule list asks for one bold weight: waiting on Sam, default shipped (told to Sam on 2026-12-04 for every project). If withdrawn, Old Standard TT 700 ships.
- A page that is dark throughout, with the off-white as text: this look's ground, by the control repo's reading of 2026-12-04 that a project's own DESIGN.md decides its palette. If withdrawn, the sections alternate the two grounds.
