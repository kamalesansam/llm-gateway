import type { Clock } from "./clock.ts";
import { RateLimiter } from "./limiter.ts";
import type { Provider } from "./provider.ts";
import { chatRequestSchema, errorBody } from "./schema.ts";
import type { BucketConfig } from "./token-bucket.ts";

export interface KeyConfig {
  /** A label for logs and events. The key itself is never logged. */
  readonly name: string;
  readonly limit: BucketConfig;
}

export interface GatewayConfig {
  /** Gateway keys, by the secret a caller sends as its bearer token. */
  readonly keys: ReadonlyMap<string, KeyConfig>;
  /** In priority order. A model is served by the first provider that lists it. */
  readonly providers: readonly Provider[];
  readonly clock: Clock;
  /** Called once for every call that carried a known key, after it is decided. */
  readonly onEvent?: (event: GatewayEvent) => void;
}

export type Outcome = "answered" | "held" | "refused" | "failed" | "rejected";

/**
 * What happened to one call: answered by a provider, held at the gate by its key's limit, refused
 * by the provider's own limit, failed upstream, or rejected as a bad request.
 */
export interface GatewayEvent {
  readonly at: number;
  readonly key: string;
  readonly model: string | null;
  readonly outcome: Outcome;
  readonly status: number;
  readonly provider: string | null;
  /** Tokens left in the key's bucket after this call. */
  readonly remaining: number;
  readonly retryAfterMs: number;
  readonly latencyMs: number;
}

export interface Gateway {
  handle(request: Request): Promise<Response>;
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

function seconds(ms: number): string {
  return String(Math.ceil(ms / 1000));
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  const match = header === null ? null : /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

export function createGateway(config: GatewayConfig): Gateway {
  const limiter = new RateLimiter(config.clock);
  const providerFor = (model: string) =>
    config.providers.find((provider) => provider.models.includes(model));

  async function chat(request: Request, secret: string, key: KeyConfig): Promise<Response> {
    const at = config.clock.now();
    const taken = limiter.take(secret, key.limit);
    const limitHeaders = {
      "x-ratelimit-limit-requests": String(key.limit.capacity),
      "x-ratelimit-remaining-requests": String(taken.remaining),
      "x-ratelimit-reset-requests": `${seconds(taken.resetMs)}s`,
    };
    const emit = (event: Omit<GatewayEvent, "at" | "key" | "remaining">) =>
      config.onEvent?.({ at, key: key.name, remaining: taken.remaining, ...event });

    if (!taken.allowed) {
      emit({
        model: null,
        outcome: "held",
        status: 429,
        provider: null,
        retryAfterMs: taken.retryAfterMs,
        latencyMs: 0,
      });
      return json(
        429,
        errorBody(
          `Rate limit reached for this key: ${key.limit.refillPerSecond} a second. Try again in ${seconds(taken.retryAfterMs)} s.`,
          "rate_limit_error",
          "rate_limit_exceeded",
        ),
        { ...limitHeaders, "retry-after": seconds(taken.retryAfterMs) },
      );
    }

    const rejected = (
      status: number,
      message: string,
      code: string,
      param: string | null,
      model: string | null,
    ) => {
      emit({ model, outcome: "rejected", status, provider: null, retryAfterMs: 0, latencyMs: 0 });
      return json(status, errorBody(message, "invalid_request_error", code, param), limitHeaders);
    };

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return rejected(400, "The request body is not valid JSON.", "invalid_json", null, null);
    }
    const parsed = chatRequestSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const param = issue?.path.join(".") ?? null;
      return rejected(
        400,
        `Invalid request: ${issue?.message ?? "unreadable"}.`,
        "invalid_request",
        param,
        null,
      );
    }
    const body = parsed.data;
    if (body.stream === true) {
      return rejected(
        400,
        "Streaming is not supported yet. Send stream: false.",
        "unsupported",
        "stream",
        body.model,
      );
    }
    const provider = providerFor(body.model);
    if (!provider) {
      return rejected(
        404,
        `The model ${body.model} does not exist.`,
        "model_not_found",
        "model",
        body.model,
      );
    }

    const result = await provider.complete(body, request.signal);
    const routeHeaders = { ...limitHeaders, "x-gateway-provider": provider.name };
    if (result.ok) {
      emit({
        model: body.model,
        outcome: "answered",
        status: 200,
        provider: provider.name,
        retryAfterMs: 0,
        latencyMs: result.latencyMs,
      });
      return json(200, result.body, routeHeaders);
    }
    if (result.status === 429) {
      const wait = result.retryAfterMs ?? 0;
      emit({
        model: body.model,
        outcome: "refused",
        status: 429,
        provider: provider.name,
        retryAfterMs: wait,
        latencyMs: result.latencyMs,
      });
      return json(
        429,
        errorBody(result.message, "upstream_rate_limit_error", "upstream_rate_limited"),
        {
          ...routeHeaders,
          ...(result.retryAfterMs === undefined ? {} : { "retry-after": seconds(wait) }),
        },
      );
    }
    emit({
      model: body.model,
      outcome: "failed",
      status: 502,
      provider: provider.name,
      retryAfterMs: 0,
      latencyMs: result.latencyMs,
    });
    return json(502, errorBody(result.message, "upstream_error", "upstream_failed"), routeHeaders);
  }

  return {
    async handle(request: Request): Promise<Response> {
      const { pathname } = new URL(request.url);
      if (pathname === "/healthz") return json(200, { status: "ok" });
      if (pathname !== "/v1/chat/completions" && pathname !== "/v1/models") {
        return json(
          404,
          errorBody(`No route for ${pathname}.`, "invalid_request_error", "not_found"),
        );
      }
      const secret = bearer(request);
      const key = secret === null ? undefined : config.keys.get(secret);
      if (secret === null || key === undefined) {
        return json(
          401,
          errorBody(
            "Send a gateway key as a bearer token.",
            "authentication_error",
            "invalid_api_key",
          ),
          {
            "www-authenticate": "Bearer",
          },
        );
      }
      if (pathname === "/v1/models") {
        if (request.method !== "GET") return methodNotAllowed("GET");
        const data = config.providers.flatMap((provider) =>
          provider.models.map((id) => ({ id, object: "model", owned_by: provider.name })),
        );
        const seen = new Set<string>();
        return json(200, {
          object: "list",
          data: data.filter((m) => !seen.has(m.id) && seen.add(m.id)),
        });
      }
      if (request.method !== "POST") return methodNotAllowed("POST");
      return chat(request, secret, key);
    },
  };
}

function methodNotAllowed(allow: string): Response {
  return json(405, errorBody(`Use ${allow} here.`, "invalid_request_error", "method_not_allowed"), {
    allow,
  });
}
