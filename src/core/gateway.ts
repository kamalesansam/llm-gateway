import { Breakers, DEFAULT_BREAKER, type BreakerConfig, type BreakerEvent } from "./breaker.ts";
import { checkBudget, type BudgetConfig } from "./budget.ts";
import type { Clock } from "./clock.ts";
import { Ledger } from "./ledger.ts";
import { RateLimiter } from "./limiter.ts";
import { costNanos, dollars, NANOS_PER_DOLLAR, type Prices, type TokenCount } from "./prices.ts";
import type { Provider } from "./provider.ts";
import {
  checkPolicy,
  DEFAULT_POLICY,
  route,
  type RetryPolicy,
  type Routed,
  type Skip,
  type Try,
} from "./route.ts";
import { chatRequestSchema, errorBody, usageSchema, type ChatRequest } from "./schema.ts";
import type { BucketConfig } from "./token-bucket.ts";

export interface KeyConfig {
  /** A label for logs and events. The key itself is never logged. */
  readonly name: string;
  readonly limit: BucketConfig;
  /** Without one, the key's use is counted and never stopped. */
  readonly budget?: BudgetConfig;
}

export interface GatewayConfig {
  /** Gateway keys, by the secret a caller sends as its bearer token. */
  readonly keys: ReadonlyMap<string, KeyConfig>;
  /** In priority order: a model goes to the first provider that lists it, and falls back to the next. */
  readonly providers: readonly Provider[];
  /** For a model that needs another order: its provider names, first choice first. */
  readonly routes?: ReadonlyMap<string, readonly string[]>;
  /** Every model a key with a budget can reach needs one. Other models may go without. */
  readonly prices?: Prices;
  readonly policy?: RetryPolicy;
  /** When a provider that keeps failing is left alone, and for how long. Null turns breakers off. */
  readonly breaker?: BreakerConfig | null;
  /** The source of the jitter. Math.random unless a test or the replay needs the same run twice. */
  readonly random?: () => number;
  readonly clock: Clock;
  /** Called once for every call that carried a known key, after it is decided. */
  readonly onEvent?: (event: GatewayEvent) => void;
  /** Called whenever a provider's breaker opens, sends a probe or closes. */
  readonly onBreaker?: (event: BreakerEvent) => void;
}

export type Outcome = "answered" | "held" | "over-budget" | "refused" | "failed" | "rejected";

/**
 * What happened to one call: answered by a provider, held at the gate by its key's limit, stopped
 * by its key's budget, refused by the provider's own limit, failed upstream, or rejected as a bad
 * request.
 */
export interface GatewayEvent {
  readonly at: number;
  readonly key: string;
  readonly model: string | null;
  readonly outcome: Outcome;
  readonly status: number;
  /** The provider that answered, or the last one tried. Null when the call never left the gateway. */
  readonly provider: string | null;
  /** Every time the call was sent to a provider, in order. */
  readonly tries: readonly Try[];
  /** Every provider the call passed over because its breaker was open. */
  readonly skips: readonly Skip[];
  /** What the answer used, as the provider counted it. Null when there is no answer or no count. */
  readonly tokens: TokenCount | null;
  /** What the answer cost, or the most it could have when a budget needs a figure. Null when not known. */
  readonly costNanos: number | null;
  /** The most the call could cost, set aside before it is sent. Null when its key has no budget. */
  readonly mostNanos: number | null;
  /** Tokens left in the key's bucket after this call. */
  readonly remaining: number;
  readonly retryAfterMs: number;
  /** From the call's arrival to the gateway's answer, waits between tries included. */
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

/** The longest answer a call may get when its key has a budget and the call sets no limit itself. */
const DEFAULT_MAX_TOKENS = 4096;

/** The service tiers that cost what the price table says, or less. */
const LISTED_TIERS: ReadonlySet<string> = new Set(["default", "auto", "flex"]);

/** The provider's own count, or null when it sent none that can be used. */
function tokensOf(usage: unknown): TokenCount | null {
  const counted = usageSchema.safeParse(usage);
  return counted.success
    ? {
        promptTokens: counted.data.prompt_tokens,
        completionTokens: counted.data.completion_tokens,
      }
    : null;
}

/**
 * Tries the gateway walked away from: those past the timeout, and the last one when the caller hung
 * up on it. The provider may have done the work, and bill it.
 */
function abandonedTries(tries: readonly Try[], hungUp: boolean): number {
  const last = tries.at(-1);
  const dropped = hungUp && last?.outcome === "failed" && last.status === 0 ? 1 : 0;
  return tries.filter((each) => each.outcome === "timed-out").length + dropped;
}

/** The request with a limit on its answer, so that the most it can cost is known before it is sent. */
function limited(body: ChatRequest): { asked: ChatRequest; maxTokens: number } {
  const own = Math.max(body.max_completion_tokens ?? 0, body.max_tokens ?? 0);
  const each = own || DEFAULT_MAX_TOKENS;
  return {
    asked: own ? body : { ...body, max_completion_tokens: each },
    maxTokens: each * (body.n ?? 1),
  };
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  const match = header === null ? null : /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

export function createGateway(config: GatewayConfig): Gateway {
  const limiter = new RateLimiter(config.clock);
  const ledger = new Ledger(config.clock);
  checkBudgets(config);
  const policy = config.policy ?? DEFAULT_POLICY;
  checkPolicy(policy);
  const breakers =
    config.breaker === null
      ? undefined
      : new Breakers(config.breaker ?? DEFAULT_BREAKER, config.clock, config.onBreaker);
  const routes = new Map(
    [...(config.routes ?? [])].map(([model, names]) => [
      model,
      names.map((name) => namedProvider(config.providers, name, model)),
    ]),
  );
  const providersFor = (model: string) =>
    routes.get(model) ?? config.providers.filter((provider) => provider.models.includes(model));

  async function chat(request: Request, secret: string, key: KeyConfig): Promise<Response> {
    const at = config.clock.now();
    const taken = limiter.take(secret, key.limit);
    const limitHeaders = {
      "x-ratelimit-limit-requests": String(key.limit.capacity),
      "x-ratelimit-remaining-requests": String(taken.remaining),
      "x-ratelimit-reset-requests": `${seconds(taken.resetMs)}s`,
    };
    const emit = (
      event: Pick<GatewayEvent, "model" | "outcome" | "status"> & Partial<GatewayEvent>,
    ) =>
      config.onEvent?.({
        at,
        key: key.name,
        provider: null,
        tries: [],
        skips: [],
        tokens: null,
        costNanos: null,
        mostNanos: null,
        remaining: taken.remaining,
        retryAfterMs: 0,
        latencyMs: 0,
        ...event,
      });

    if (!taken.allowed) {
      emit({
        model: null,
        outcome: "held",
        status: 429,
        retryAfterMs: taken.retryAfterMs,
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
      emit({ model, outcome: "rejected", status });
      return json(status, errorBody(message, "invalid_request_error", code, param), limitHeaders);
    };

    const text = await request.text();
    let raw: unknown;
    try {
      raw = JSON.parse(text);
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
    const providers = providersFor(body.model);
    if (providers.length === 0) {
      return rejected(
        404,
        `The model ${body.model} does not exist.`,
        "model_not_found",
        "model",
        body.model,
      );
    }

    const listed = LISTED_TIERS.has(body.service_tier ?? "default");
    if (key.budget && !listed) {
      return rejected(
        400,
        `This key has a budget, and the service tier ${body.service_tier} has no known price.`,
        "unsupported",
        "service_tier",
        body.model,
      );
    }
    const price = listed ? config.prices?.get(body.model) : undefined;
    let asked = body;
    let setAside = 0;
    if (key.budget && price) {
      const { asked: withLimit, maxTokens } = limited(body);
      asked = withLimit;
      // A token of text is at least one byte, so the body's length is the most its text can count as.
      const promptTokens = new TextEncoder().encode(text).length;
      setAside = costNanos(price, { promptTokens, completionTokens: maxTokens });
      const reserved = ledger.reserve(secret, key.budget, setAside);
      if (!reserved.allowed) {
        const wait = reserved.retryAfterMs;
        emit({
          model: body.model,
          outcome: "over-budget",
          status: 429,
          mostNanos: setAside,
          retryAfterMs: wait ?? 0,
        });
        return json(
          429,
          errorBody(
            `This call could cost ${dollars(setAside)}, and this key has ${dollars(reserved.leftNanos)} left of its ${dollars(key.budget.limitNanos)} budget.`,
            "insufficient_quota",
            "insufficient_quota",
          ),
          {
            ...limitHeaders,
            // The OpenAI clients read this. Without it they send a call with a 429 again.
            ...(reserved.soon ? {} : { "x-should-retry": "false" }),
            ...(wait === null ? {} : { "retry-after": seconds(wait) }),
          },
        );
      }
    }

    // What the budget pays. Until the cost is known, that is the most it could be.
    let charged = setAside;
    let routed: Routed;
    let tokens: TokenCount | null;
    let cost: number | null;
    try {
      routed = await route(providers, asked, {
        clock: config.clock,
        policy,
        breakers,
        random: config.random ?? Math.random,
        signal: request.signal,
      });
      const { result, tries } = routed;
      tokens = result.ok ? tokensOf(result.body.usage) : null;
      const unknownCost = key.budget ? setAside : null;
      cost = !result.ok ? 0 : tokens && price ? costNanos(price, tokens) : unknownCost;
      const abandoned = abandonedTries(tries, request.signal.aborted);
      charged = (cost ?? 0) + abandoned * setAside;
      ledger.record(secret, { answered: result.ok, tokens, costNanos: cost, abandoned });
    } finally {
      if (key.budget) ledger.charge(secret, key.budget, setAside, charged);
    }
    const { result, tries, skips } = routed;
    const provider = tries.at(-1)?.provider ?? null;
    const wait = result.ok ? 0 : (result.retryAfterMs ?? 0);
    const finish = (outcome: Outcome, status: number, answer: unknown, extra = {}) => {
      emit({
        model: body.model,
        outcome,
        status,
        provider,
        tries,
        skips,
        tokens,
        costNanos: cost,
        mostNanos: key.budget ? setAside : null,
        retryAfterMs: wait,
        latencyMs: config.clock.now() - at,
      });
      return json(status, answer, {
        ...limitHeaders,
        ...(provider === null ? {} : { "x-gateway-provider": provider }),
        "x-gateway-tries": String(tries.length),
        ...extra,
      });
    };
    if (result.ok) {
      const paid = cost === null ? {} : { "x-gateway-cost-usd": usd(cost) };
      return finish("answered", 200, result.body, paid);
    }
    const retryAfter = wait > 0 ? { "retry-after": seconds(wait) } : {};
    if (result.status === 429) {
      return finish(
        "refused",
        429,
        errorBody(result.message, "upstream_rate_limit_error", "upstream_rate_limited"),
        retryAfter,
      );
    }
    if (tries.length === 0) {
      return finish(
        "failed",
        503,
        errorBody(result.message, "upstream_error", "upstream_unavailable"),
        retryAfter,
      );
    }
    const timedOut = tries.at(-1)!.outcome === "timed-out";
    return finish(
      "failed",
      timedOut ? 504 : 502,
      errorBody(
        result.message,
        "upstream_error",
        timedOut ? "upstream_timed_out" : "upstream_failed",
      ),
      retryAfter,
    );
  }

  /** What a key has used since the gateway started, and where its budget stands. */
  function usage(secret: string, key: KeyConfig): Response {
    const used = ledger.usage(secret);
    const budget = key.budget && ledger.budget(secret, key.budget);
    return json(200, {
      object: "gateway.usage",
      key: key.name,
      answered: used.answered,
      prompt_tokens: used.promptTokens,
      completion_tokens: used.completionTokens,
      cost_usd: usd(used.costNanos),
      answers_without_cost: used.uncosted,
      abandoned_tries: used.abandoned,
      budget:
        key.budget && budget
          ? {
              limit_usd: usd(key.budget.limitNanos),
              spent_usd: usd(budget.spent),
              set_aside_usd: usd(budget.held),
              left_usd: usd(budget.left),
              resets_at: new Date(budget.resetsAt).toISOString(),
            }
          : null,
    });
  }

  return {
    async handle(request: Request): Promise<Response> {
      const { pathname } = new URL(request.url);
      if (pathname === "/healthz") return json(200, { status: "ok" });
      if (!["/v1/chat/completions", "/v1/models", "/v1/usage"].includes(pathname)) {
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
      if (pathname !== "/v1/chat/completions" && request.method !== "GET")
        return methodNotAllowed("GET");
      if (pathname === "/v1/usage") return usage(secret, key);
      if (pathname === "/v1/models") {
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

/** Whole dollars and all nine decimals, as text, since a float would round them. */
function usd(nanos: number): string {
  const whole = Math.floor(nanos / NANOS_PER_DOLLAR);
  return `${whole}.${String(nanos % NANOS_PER_DOLLAR).padStart(9, "0")}`;
}

/** A budget cannot hold for a model whose price is not known, so that is an error at the start. */
function checkBudgets({ keys, providers, prices }: GatewayConfig): void {
  const unpriced = providers
    .flatMap((provider) => provider.models)
    .find((model) => !prices?.has(model));
  for (const { name, budget } of keys.values()) {
    if (!budget) continue;
    checkBudget(budget);
    if (unpriced !== undefined)
      throw new RangeError(`${name} has a budget, and the model ${unpriced} has no price`);
  }
}

function namedProvider(providers: readonly Provider[], name: string, model: string): Provider {
  const found = providers.find((provider) => provider.name === name);
  if (!found?.models.includes(model))
    throw new RangeError(`the route for ${model} names ${name}, which does not serve it`);
  return found;
}

function methodNotAllowed(allow: string): Response {
  return json(405, errorBody(`Use ${allow} here.`, "invalid_request_error", "method_not_allowed"), {
    allow,
  });
}
