# llm-gateway

A gateway that sits between your apps and the language models they call, and gives every app its own rate limit, so a burst from one app cannot spend the provider's limit for the rest.

**Live demo:** https://kamalesansam.github.io/llm-gateway/

![The llm-gateway demo on a laptop screen: a graph of calls held at the gate and answered on two provider lines](docs/screenshot.png)

## Why

A model provider limits how many calls one account may send. When several apps share the account, they share the limit. One batch job that sends a burst can spend all of it, and then the app a customer is waiting on gets a 429. A gateway gives each app a key and each key its own allowance: the busy job is told how long to wait, and the others never notice.

## What it does

- Serves `POST /v1/chat/completions` and `GET /v1/models` in the OpenAI wire format, with errors in the same format, so an existing client only changes its base address and key.
- Keeps a token bucket for each gateway key. A call over the limit gets a 429 with `retry-after`, and every answer carries `x-ratelimit-limit-requests`, `x-ratelimit-remaining-requests` and `x-ratelimit-reset-requests`.
- Routes each model to the first provider that lists it, behind one small interface. Two adapters ship: any OpenAI-compatible upstream, and a simulated provider with a scripted limit for tests and the demo.
- Replays a seeded stream of generated calls through that same code, in Node and in the browser.

Streaming is not supported yet: a request with `stream: true` gets a clear 400.

## Results

The stream is generated and the providers are simulated. 166 calls arrive over 30 seconds: two steady apps (`helpdesk`, one call a second, and `search`, one every 0.75 s) and one batch job that sends 96 calls in 8 seconds. Each of the two simulated providers allows 2.5 calls a second across all apps, with a burst of 5.

| Measure | Straight to the providers | Through the gateway, 2 calls a second for each key | Source |
| --- | --- | --- | --- |
| `helpdesk` calls answered | 25 of 30 | 30 of 30 | `results/replay.json` |
| `search` calls answered | 31 of 40 | 40 of 40 | `results/replay.json` |
| `nightly-batch` calls answered | 43 of 96 | 23 of 96, the other 73 held with `retry-after` | `results/replay.json` |
| Calls refused by a provider | 67 | 0 | `results/replay.json` |

The limit is a trade. At 1 call a second `search`, which asks for more than that, has 7 of its own calls held. At 5 a second the batch job gets enough through that the providers refuse 31 calls again, 10 of them from the two steady apps. The file holds all three.

Every number here comes from `npm run replay`, which rebuilds `results/replay.json` from seed 20261223. A test rebuilds it on every run and fails if the file and the code disagree. The replay's callers do not try again after a 429, which a real client would.

## How it works

```mermaid
flowchart LR
  A[App with a gateway key] --> B[Gateway: key, token bucket, route by model]
  B -->|held: 429 and retry-after| A
  B --> C[Provider interface]
  C --> D[OpenAI-compatible upstream]
  C --> E[Simulated provider]
```

- **The core is pure.** `src/core/token-bucket.ts` is three functions over a state and a time. `src/core/gateway.ts` takes a `Request` and returns a `Response`, and never reads the system clock: the clock and the providers are passed in. That is why the same `handle` runs behind the HTTP server, in the tests on a clock that only moves when told to, and in the browser tab for the demo.
- **No HTTP framework.** The gateway speaks the platform's `Request` and `Response`. `src/server.ts` is about 30 lines of `node:http` around it. A framework would add a dependency and nothing the gateway needs yet.
- **The limit is checked before the body is read.** A held call costs the gateway a map lookup and never reaches a provider, so it spends none of the provider's limit.
- **zod 4** reads the request, and passes fields it does not know through to the provider untouched.
- **A provider's own 429 stays a 429** with its wait, under a different error type, so a client can tell "your key is over its limit" from "the provider is".

Tools: TypeScript 7 in strict mode on Node 26, Vite 8 for the demo, Vitest 5 and fast-check 5 for the tests (the bucket's two properties run on generated sequences), oxlint and oxfmt.

## Design

The demo follows [`DESIGN.md`](DESIGN.md): a train graph drawn as a blueprint, with time running left to right. The page was built from a written spec in `docs/specs/` and graded by a separate review beside it.

## Run it locally

```bash
npm ci
npm test
npm run dev
```

The server, answering from a simulated provider:

```bash
GATEWAY_KEYS='{"local-dev-key":{"name":"me","perSecond":1,"burst":4}}' npm run serve
```

```bash
curl -s localhost:8787/v1/chat/completions -H "authorization: Bearer local-dev-key" -d '{"model":"simulated-model","messages":[{"role":"user","content":"Hello"}]}'
```

To call a real upstream, also set `UPSTREAM_BASE_URL`, `UPSTREAM_API_KEY` and `UPSTREAM_MODELS` (comma separated). This path is covered by tests against a scripted `fetch`, and has not been run against a live provider yet ([#7](https://github.com/kamalesansam/llm-gateway/issues/7)).

## Data and licences

- Data: none. The stream is generated from a seed and the providers are simulated, and the page says so beside every drawing.
- Fonts: Old Standard TT and Overpass, SIL Open Font Licence, from Fontsource.
- Code: MIT.

## What is next

1. [#2](https://github.com/kamalesansam/llm-gateway/issues/2) Retries with backoff and jitter, timeouts, and fallback routing.
2. [#3](https://github.com/kamalesansam/llm-gateway/issues/3) A circuit breaker for each provider.
3. [#4](https://github.com/kamalesansam/llm-gateway/issues/4) Usage accounting and a budget for each key.
4. [#5](https://github.com/kamalesansam/llm-gateway/issues/5) A load test of the gateway itself.
5. [#6](https://github.com/kamalesansam/llm-gateway/issues/6) A learned router, reproduced from the RouteLLM paper.
6. [#7](https://github.com/kamalesansam/llm-gateway/issues/7) A recorded run against a real provider.
