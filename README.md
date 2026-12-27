# llm-gateway

A gateway that sits between your apps and the language models they call, gives every app its own rate limit, sends a call to another provider when one fails, stops calling a provider that keeps failing, and keeps each app inside a budget.

**Live demo:** https://kamalesansam.github.io/llm-gateway/

![The llm-gateway demo on a laptop screen: a graph of calls held at the gate and answered on two provider lines](docs/screenshot.png)

## Why

A model provider limits how many calls one account may send. When several apps share the account, they share the limit. One batch job that sends a burst can spend all of it, and then the app a customer is waiting on gets a 429. A gateway gives each app a key and each key its own allowance: the busy job is told how long to wait, and the others never notice.

Providers also slow down, drop calls and go dark. Without a gateway each app has to handle that itself. The gateway tries a failed call again, abandons one that takes too long, and falls back to the next provider that serves the model. A provider that keeps failing is left alone for a while, so calls stop paying to find out that it is down.

## What it does

- Serves `POST /v1/chat/completions` and `GET /v1/models` in the OpenAI wire format, with errors in the same format, so an existing client only changes its base address and key.
- Keeps a token bucket for each gateway key. A call over the limit gets a 429 with `retry-after`, and every answer carries `x-ratelimit-limit-requests`, `x-ratelimit-remaining-requests` and `x-ratelimit-reset-requests`.
- Sends each model to its providers in priority order. A failed call is tried again after a backoff with jitter, a slow one is abandoned at the timeout, and either way the next provider gets it. `x-gateway-provider` and `x-gateway-tries` say who answered and after how many tries.
- Keeps a circuit breaker for each provider. After a run of failures its calls go straight to the next provider, and one probe at a time finds out when it is back. When every provider for a model is being left alone, the call gets a 503 with `retry-after` at once.
- Counts the tokens and the cost of every key's answers. A key can have a daily budget: a call that could pass it gets a 429 with the code `insufficient_quota` and never reaches a provider. `GET /v1/usage` shows a key its own totals, and `x-gateway-cost-usd` the cost of one answer.
- Keeps every provider behind one small interface. Two adapters ship: any OpenAI-compatible upstream, and a simulated provider with a scripted limit and scripted trouble for tests and the demo.
- Replays a seeded stream of generated calls through that same code, in Node and in the browser.

Streaming is not supported yet: a request with `stream: true` gets a clear 400.

## Results

The stream is generated and the providers are simulated. 166 calls arrive over 30 seconds: two steady apps (`helpdesk`, one call a second, and `search`, one every 0.75 s) and one batch job that sends 96 calls in 8 seconds. Each of the two simulated providers allows 2.5 calls a second across all apps, with a burst of 5. By script, Line B takes 8 s to answer from second 2 to 5, Line A is down from 18 to 23, and Line B fails about half its calls from 25 to 29. Those spells were set by hand to show each effect; they are not measurements of any real provider.

| Measure | Straight to the providers | Through the gateway, 2 calls a second for each key | Source |
| --- | --- | --- | --- |
| `helpdesk` calls answered | 20 of 30 | 30 of 30 | `results/replay.json` |
| `search` calls answered | 29 of 40 | 40 of 40 | `results/replay.json` |
| Success rate of the two | 70.0% | 100%, with 11 of the 70 answered on a later try | `results/replay.json` |
| Time to answer for the two: median, p95, slowest | 0.7 s, 8.0 s, 8.0 s | 0.6 s, 2.3 s, 2.9 s | `results/replay.json` |
| `nightly-batch` calls answered | 43 of 96 | 23 of 96, the other 73 held with `retry-after` | `results/replay.json` |
| Calls lost to a provider, refused or failed | 74 | 0 | `results/replay.json` |

The circuit breaker, on the same stream at 2 calls a second, around the 5 seconds Line A is down. It opens after 3 failures in a row and sends a probe after 2 s:

| Measure | No breaker | Breaker | Source |
| --- | --- | --- | --- |
| Tries wasted on Line A while it is down | 10 | 4 | `results/replay.json` |
| Calls that passed over Line A, before its recovery was noticed | 0 | 4, of which 2 came after it was back | `results/replay.json` |
| Time to answer for the 5 calls meant for Line A: median, slowest | 0.8 s, 1.0 s | 0.8 s, 0.8 s | `results/replay.json` |
| Line A left alone after it had recovered | 0 s | 2.9 s | `results/replay.json` |

Every call that got past the gate is answered either way: the fallback does that. The breaker saves wasted tries and a little time, and it gives something back, since a line is only found to be up when a probe is due.

Usage at the same 2 calls a second, with no budget set. The two simulated models are invented, and priced as two real ones: `atlas-large` as `gpt-6.2-sol` ($2 in and $10 out for a million tokens) and `brook-small` as `gpt-6-luna` ($0.10 and $0.50), from [OpenAI's price list](https://developers.openai.com/api/docs/pricing) as read on 2026-12-26. Token counts are generated:

| App | Tokens in | Tokens out | Cost | Source |
| --- | --- | --- | --- | --- |
| `helpdesk` | 18,000 | 5,940 | $0.0954 | `results/replay.json` |
| `search` | 10,000 | 2,053 | $0.0020 | `results/replay.json` |
| `nightly-batch` | 69,000 | 7,536 | $0.1101 | `results/replay.json` |

Then the batch job gets a budget of $0.10, set once before the replay was run with it:

| Measure | No budget | Budget of $0.10 | Source |
| --- | --- | --- | --- |
| `nightly-batch` spends | $0.1101 | $0.0731 | `results/replay.json` |
| Its calls answered | 23 | 19, with 4 stopped by the budget | `results/replay.json` |
| Calls answered for the other two apps | 70 of 70 | 70 of 70 | `results/replay.json` |

The job stops well short of its ten cents. Each stopped call could have cost $0.0292, and $0.0269 was left at the end. That gap is the price of a budget that holds, and it is about the size of one call, so it matters less the larger the budget is.

The limit is a trade. At 1 call a second `search`, which asks for more than that, has 7 of its own calls held. At 5 a second the batch job gets enough through that 28 calls are refused by both providers, 6 of them from the two steady apps: a fallback cannot help when both are full. The file holds all three.

Every number above comes from `npm run replay`, which rebuilds `results/replay.json` from seed 20261223. A test rebuilds it on every run and fails if the file and the code disagree. The replay's callers do not try again themselves, which many real clients would.

What the gateway itself adds is measured, not simulated. `npm run load` sends the same calls to a stand-in provider twice: straight, and through the real gateway server with the limit, the breaker and a budget all on. The provider is a small `node:http` server that reads each call and sends back a fixed answer at once, so the difference between the columns is the gateway's. Five rounds; each figure is the middle round, with the lowest and highest in brackets:

| Measure | No gateway | Gateway | Source |
| --- | --- | --- | --- |
| Time to answer at 500 calls a second: median | 0.15 ms (0.14 to 0.17) | 0.98 ms (0.75 to 1.12) | `results/load.json` |
| p95 | 0.23 ms (0.22 to 0.27) | 3.54 ms (1.55 to 3.67) | `results/load.json` |
| p99 | 0.36 ms (0.33 to 0.38) | 9.75 ms (5.42 to 11.53) | `results/load.json` |
| Calls a second, flat out with 32 callers | 13,911 (12,518 to 14,035) | 1,910 (1,637 to 2,125) | `results/load.json` |

One gateway process has one thread, and it was busy the whole of the flat-out spell, so about 1,900 calls a second was its ceiling on that machine. The provider was busy 60% of the time when it was called straight: 13,911 calls a second is the most the caller could send, and the provider's own ceiling is higher.

Measured on 2026-12-27 by [a GitHub Actions run](https://github.com/kamalesansam/llm-gateway/actions/runs/52064459220) on a hosted machine with 4 cores (AMD EPYC 7763) and Node 26.15.0. The caller, the gateway and the provider are three processes on that machine, so no time on a network is counted. Every pull request runs the same test and keeps its result as an artifact. Hosted machines differ, so expect other figures, and no test compares them.

## How it works

```mermaid
flowchart LR
  A[App with a gateway key] --> B[Gateway: key, token bucket, route by model]
  B -->|held: 429 and retry-after| A
  B --> R[Try, back off, fall back, skip an open breaker]
  R --> C[Provider interface]
  C --> D[OpenAI-compatible upstream]
  C --> E[Simulated provider]
```

- **The core is pure.** `src/core/token-bucket.ts` is three functions over a state and a time. `src/core/gateway.ts` takes a `Request` and returns a `Response`, and never reads the system clock: the clock and the providers are passed in. That is why the same `handle` runs behind the HTTP server, in the tests on a clock that only moves when told to, and in the browser tab for the demo.
- **When to try again.** `src/core/route.ts` holds the rules. A failure (no connection, 408 or 5xx) is tried again on the same provider, then on the next. A provider over its own limit is left at once, and only the last in the list is waited for, for as long as its `retry-after` asks and never past the longest wait allowed. A request the provider calls invalid is not repeated.
- **A breaker is a small state machine.** `src/core/breaker.ts` is pure functions over a state and a time, like the bucket: closed, open, and half-open with one probe out. Every change of state starts a new turn, and a result is counted only if its try was sent in the current one, so a slow failure from before the breaker opened changes nothing once it has. A 429 or a 400 is not a failure, because a provider that turns a call down is up. A probe whose caller hangs up proves nothing, and the next call becomes the probe.
- **A retry asks the breaker too.** If the first try of a call opens it, the call moves on at once and skips the backoff. If every other provider is being left alone, one that is only over its limit is waited for.
- **A budget sets money aside first.** `src/core/budget.ts` is pure functions over a state and a time. Before a call is sent, the most it could cost is set aside; when the answer is in, that is given back and the real cost is charged. Checking only what is already spent would let ten calls sent at the same moment all pass. A property test runs overlapping calls and checks that what is spent and set aside never passes the limit.
- **The most a call can cost.** The length of the request in bytes stands for its prompt, since a token of text is at least one byte. That is about four times too high for English, and safe for every language. The answer is bounded by the call's own `max_completion_tokens` or `max_tokens`, times `n`. A call that names neither gets a limit of 4,096, because without one its cost has no ceiling.
- **When the cost is not known, a budget pays the most it could be.** That covers an answer with no token count, a try abandoned at the timeout, a call whose caller hangs up, and an answer that breaks off or cannot be read. `GET /v1/usage` counts the last three as `abandoned_tries` and leaves them out of `cost_usd`.
- **Where a budget can still be passed.** An image or a file sent by its address or id counts as more tokens than that has bytes, and an old upstream may not know `max_completion_tokens`. One call can be charged for an abandoned try and for the answer that followed it. In each case the charge is made, so the next calls are stopped.
- **Money is whole nanodollars.** A price is in dollars for a million tokens, to three decimals at most, which makes one token a whole number of nanodollars and every sum exact. Prices come from a table in `src/core/prices.ts` with its source and the date it was read, including the higher rate for long prompts.
- **What the price table leaves out.** Every prompt token is charged at the plain input rate. OpenAI charges less for tokens read from its cache and more for tokens written to it, 1.25 times the input rate by default and 2.5 times for the longer lifetime, so a cost can read high or low. A faster service tier costs more than the table says: a key with a budget may not ask for one, and for other keys the answer counts as having no known cost. An upstream project can also be set to a faster tier for calls that name none. When the answer reports one, a budget pays the amount set aside, which can still be less than the real price, so keep a project behind a budget on the standard tier. A price belongs to a model's name, so two upstreams that serve one name are taken to charge the same.
- **Settings are checked at the start.** A misspelt field, a price that is not a number, or a budget on a key when a model has no price stops the server with a message that never holds the key itself.
- **Usage lives in memory**, like the buckets and the breakers. A restart forgets it, and two gateway processes each keep their own.
- **The breaker's settings are a choice.** The default is 5 failures and 30 s; `breaker` in the gateway's config changes them or turns breakers off. The state is kept in memory, so two gateway processes each learn about an outage for themselves.
- **Full jitter.** Each wait is a random time between 0 and a ceiling that doubles, so calls that failed together do not come back together.
- **A timeout can cost twice.** An abandoned try is aborted, but the provider may already have done the work and billed it. So a timed-out call moves to the next provider and never goes back to the slow one.
- **One bucket token for each call**, however many tries it takes. The providers see the extra tries; the app does not pay for them.
- **The replay's clock wakes sleepers in order.** Calls overlap, so a retry's wait cannot just push time forward. `ManualClock` holds every pending wait and moves from one to the next, which makes 30 seconds of overlapping calls run in milliseconds and give the same result each time.
- **The load test does not wait for answers.** Calls leave at seeded random moments, and each one's time runs from the moment it was due. A test that waits for one answer before it sends the next call would hide a slow spell, because it stops sending while the spell lasts. The provider is a separate process as well: a first version ran it inside the gateway, which left out the gateway's own call over HTTP and made it look more than twice as fast on the same laptop.
- **No HTTP framework.** The gateway speaks the platform's `Request` and `Response`. `src/server.ts` is about 30 lines of `node:http` around it. A framework would add a dependency and nothing the gateway needs yet.
- **The limit is checked before the body is read.** A held call costs the gateway a map lookup and never reaches a provider, so it spends none of the provider's limit.
- **zod 4** reads the request, and passes fields it does not know through to the provider untouched.
- **A provider's own 429 stays a 429** with its wait, under a different error type, so a client can tell "your key is over its limit" from "the provider is".

Tools: TypeScript 7 in strict mode on Node 26, Vite 8 for the demo, Vitest 5 and fast-check 5 for the tests (the bucket, the retry rules, the breaker and the budget run on generated sequences: no call is sent again after an answer, the tries never pass the limit, and there are never two probes out), oxlint and oxfmt.

## Design

The demo follows [`DESIGN.md`](DESIGN.md): a train graph drawn as a blueprint, with time running left to right. The page was built from a written spec in `docs/specs/` and graded by a separate review beside it.

## Run it locally

```bash
npm ci
npm test
npm run dev
```

The two commands behind the figures, the second of which takes about a minute:

```bash
npm run replay
npm run load
```

The server, answering from a simulated provider:

```bash
GATEWAY_KEYS='{"local-dev-key":{"name":"me","perSecond":1,"burst":4}}' npm run serve
```

```bash
curl -s localhost:8787/v1/chat/completions -H "authorization: Bearer local-dev-key" -d '{"model":"simulated-model","messages":[{"role":"user","content":"Hello"}]}'
```

To give the key a budget for each UTC day, add `"budgetUsd"` to it, and give the simulated model a price of your own, in dollars for a million tokens:

```bash
GATEWAY_KEYS='{"local-dev-key":{"name":"me","perSecond":1,"burst":4,"budgetUsd":1}}' MODEL_PRICES='{"simulated-model":{"input":2,"output":10}}' npm run serve
```

```bash
curl -s localhost:8787/v1/usage -H "authorization: Bearer local-dev-key"
```

To call a real upstream, also set `UPSTREAM_BASE_URL`, `UPSTREAM_API_KEY` and `UPSTREAM_MODELS` (comma separated). The same three names with `FALLBACK_` in place of `UPSTREAM_` add a second upstream, which gets the calls the first cannot answer. Both must know the model by the same name. This path is covered by tests against a scripted `fetch`, and has not been run against a live provider yet ([#7](https://github.com/kamalesansam/llm-gateway/issues/7)).

## Data and licences

- Data: four prices copied from OpenAI's public price list, with the date they were read. The stream is generated from a seed and the providers are simulated, and the page says so beside every drawing.
- Fonts: Old Standard TT and Overpass, SIL Open Font Licence, from Fontsource.
- Code: MIT.

## What is next

1. [#6](https://github.com/kamalesansam/llm-gateway/issues/6) A learned router, reproduced from the RouteLLM paper.
2. [#7](https://github.com/kamalesansam/llm-gateway/issues/7) A recorded run against a real provider.
