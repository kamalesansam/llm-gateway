import { createServer, type IncomingMessage, type Server } from "node:http";
import { Readable } from "node:stream";
import { systemClock } from "./core/clock.ts";
import { DAY_MS, type BudgetConfig } from "./core/budget.ts";
import { createGateway, type Gateway, type KeyConfig } from "./core/gateway.ts";
import { NANOS_PER_DOLLAR, PRICE_TABLE, type Price } from "./core/prices.ts";
import type { Provider } from "./core/provider.ts";
import { openAiCompatible } from "./providers/openai-compatible.ts";
import { simulated } from "./providers/simulated.ts";

function toRequest(incoming: IncomingMessage, signal: AbortSignal): Request {
  const url = `http://${incoming.headers.host ?? "localhost"}${incoming.url ?? "/"}`;
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
  return new Request(url, {
    method: incoming.method ?? "GET",
    headers,
    signal,
    ...(hasBody
      ? { body: Readable.toWeb(incoming) as ReadableStream<Uint8Array>, duplex: "half" }
      : {}),
  });
}

/** Serves a gateway over HTTP with node:http. The gateway itself only knows Request and Response. */
export function serve(gateway: Gateway): Server {
  return createServer((incoming, outgoing) => {
    // A caller that hangs up stops the retries, and the call to the provider with them.
    const gone = new AbortController();
    outgoing.on("close", () => {
      if (!outgoing.writableEnded) gone.abort();
    });
    gateway
      .handle(toRequest(incoming, gone.signal))
      .then(async (response) => {
        outgoing.writeHead(response.status, Object.fromEntries(response.headers));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      })
      .catch(() => {
        outgoing.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        outgoing.end(
          '{"error":{"message":"The gateway failed.","type":"server_error","code":"internal","param":null}}',
        );
      });
  });
}

const dailyBudget = (usd: number): BudgetConfig => ({
  limitNanos: Math.round(usd * NANOS_PER_DOLLAR),
  periodMs: DAY_MS,
});

/**
 * GATEWAY_KEYS is a JSON object: {"<secret>": {"name": "helpdesk", "perSecond": 1, "burst": 4}}. A
 * key may also have "budgetUsd", what it may spend in a UTC day. Prices come from the table in the
 * repo, and MODEL_PRICES adds to it or replaces them, in dollars for a million tokens:
 * {"my-model": {"input": 1, "output": 5}}.
 * With UPSTREAM_BASE_URL, UPSTREAM_API_KEY and UPSTREAM_MODELS (comma separated) set, calls go to
 * that OpenAI-compatible upstream. The same three with FALLBACK_ in place of UPSTREAM_ add a second
 * one, which gets the calls the first cannot answer for the models both list. Without an upstream the
 * server answers from a simulated provider.
 */
function fromEnvironment(env: NodeJS.ProcessEnv): {
  keys: Map<string, KeyConfig>;
  providers: Provider[];
  prices: Map<string, Price>;
  mode: string;
} {
  const prices = new Map<string, Price>([
    ...Object.entries(PRICE_TABLE.models),
    ...Object.entries(JSON.parse(env["MODEL_PRICES"] ?? "{}") as Record<string, Price>),
  ]);
  for (const [model, { input, output }] of prices)
    if (!(input >= 0 && output >= 0))
      throw new RangeError(`the price of ${model} needs an input and an output of 0 or more`);
  const keys = new Map<string, KeyConfig>();
  const given = JSON.parse(env["GATEWAY_KEYS"] ?? "{}") as Record<
    string,
    { name: string; perSecond: number; burst: number; budgetUsd?: number }
  >;
  for (const [secret, key] of Object.entries(given)) {
    keys.set(secret, {
      name: key.name,
      limit: { capacity: key.burst, refillPerSecond: key.perSecond },
      ...(key.budgetUsd === undefined ? {} : { budget: dailyBudget(key.budgetUsd) }),
    });
  }
  const providers = ["UPSTREAM", "FALLBACK"].flatMap((prefix) => {
    const baseUrl = env[`${prefix}_BASE_URL`];
    const apiKey = env[`${prefix}_API_KEY`];
    const models = (env[`${prefix}_MODELS`] ?? "")
      .split(",")
      .map((model) => model.trim())
      .filter(Boolean);
    if (!baseUrl || !apiKey || models.length === 0) return [];
    const name = prefix.toLowerCase();
    return [openAiCompatible({ name, baseUrl, apiKey, models, fetch, clock: systemClock })];
  });
  if (providers.length > 0) {
    return {
      keys,
      providers,
      prices,
      mode: providers.map((provider) => provider.name).join(", then "),
    };
  }
  const stand = simulated({
    name: "Simulated",
    models: ["simulated-model"],
    limit: { capacity: 8, refillPerSecond: 2 },
    latency: { minMs: 300, maxMs: 900 },
    seed: 1,
    clock: systemClock,
  });
  return {
    keys,
    providers: [stand],
    prices,
    mode: "a simulated provider (no upstream configured)",
  };
}

if (import.meta.main) {
  const { keys, providers, prices, mode } = fromEnvironment(process.env);
  if (keys.size === 0) {
    console.error("Set GATEWAY_KEYS to at least one key. See the README.");
    process.exit(1);
  }
  const port = Number(process.env["PORT"] ?? 8787);
  const gateway = createGateway({
    keys,
    providers,
    prices,
    clock: systemClock,
    onBreaker: ({ provider, from, to }) => console.log(`breaker for ${provider}: ${from} to ${to}`),
  });
  serve(gateway).listen(port, () => {
    console.log(
      `llm-gateway on http://localhost:${port}, ${keys.size} key(s), answering from ${mode}`,
    );
  });
}
