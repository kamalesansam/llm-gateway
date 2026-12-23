import { createServer, type IncomingMessage, type Server } from "node:http";
import { Readable } from "node:stream";
import { systemClock } from "./core/clock.ts";
import { createGateway, type Gateway, type KeyConfig } from "./core/gateway.ts";
import type { Provider } from "./core/provider.ts";
import { openAiCompatible } from "./providers/openai-compatible.ts";
import { simulated } from "./providers/simulated.ts";

function toRequest(incoming: IncomingMessage): Request {
  const url = `http://${incoming.headers.host ?? "localhost"}${incoming.url ?? "/"}`;
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
  return new Request(url, {
    method: incoming.method ?? "GET",
    headers,
    ...(hasBody
      ? { body: Readable.toWeb(incoming) as ReadableStream<Uint8Array>, duplex: "half" }
      : {}),
  });
}

/** Serves a gateway over HTTP with node:http. The gateway itself only knows Request and Response. */
export function serve(gateway: Gateway): Server {
  return createServer((incoming, outgoing) => {
    gateway
      .handle(toRequest(incoming))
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

/**
 * GATEWAY_KEYS is a JSON object: {"<secret>": {"name": "helpdesk", "perSecond": 1, "burst": 4}}.
 * With UPSTREAM_BASE_URL, UPSTREAM_API_KEY and UPSTREAM_MODELS (comma separated) set, calls go to
 * that OpenAI-compatible upstream. Without them the server answers from a simulated provider.
 */
function fromEnvironment(env: NodeJS.ProcessEnv): {
  keys: Map<string, KeyConfig>;
  providers: Provider[];
  mode: string;
} {
  const keys = new Map<string, KeyConfig>();
  const given = JSON.parse(env["GATEWAY_KEYS"] ?? "{}") as Record<
    string,
    { name: string; perSecond: number; burst: number }
  >;
  for (const [secret, key] of Object.entries(given)) {
    keys.set(secret, {
      name: key.name,
      limit: { capacity: key.burst, refillPerSecond: key.perSecond },
    });
  }
  const baseUrl = env["UPSTREAM_BASE_URL"];
  const apiKey = env["UPSTREAM_API_KEY"];
  const models = (env["UPSTREAM_MODELS"] ?? "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  if (baseUrl && apiKey && models.length > 0) {
    const upstream = openAiCompatible({
      name: "upstream",
      baseUrl,
      apiKey,
      models,
      fetch,
      clock: systemClock,
    });
    return { keys, providers: [upstream], mode: `upstream ${new URL(baseUrl).host}` };
  }
  const stand = simulated({
    name: "Simulated",
    models: ["simulated-model"],
    limit: { capacity: 8, refillPerSecond: 2 },
    latency: { minMs: 300, maxMs: 900 },
    seed: 1,
    clock: systemClock,
  });
  return { keys, providers: [stand], mode: "a simulated provider (no upstream configured)" };
}

if (import.meta.main) {
  const { keys, providers, mode } = fromEnvironment(process.env);
  if (keys.size === 0) {
    console.error("Set GATEWAY_KEYS to at least one key. See the README.");
    process.exit(1);
  }
  const port = Number(process.env["PORT"] ?? 8787);
  serve(createGateway({ keys, providers, clock: systemClock })).listen(port, () => {
    console.log(
      `llm-gateway on http://localhost:${port}, ${keys.size} key(s), answering from ${mode}`,
    );
  });
}
