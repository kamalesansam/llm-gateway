import type { Clock } from "../core/clock.ts";
import type { Provider, ProviderResult } from "../core/provider.ts";
import type { ChatCompletion, ChatRequest } from "../core/schema.ts";
import { fullBucket, take, type BucketConfig, type BucketState } from "../core/token-bucket.ts";
import { mulberry32 } from "../sim/random.ts";

export interface SimulatedConfig {
  readonly name: string;
  readonly models: readonly string[];
  /** The provider's own limit, shared by every caller on the same account. */
  readonly limit: BucketConfig;
  /** Answers take between `minMs` and `maxMs` on the clock, drawn from the seed. */
  readonly latency: { readonly minMs: number; readonly maxMs: number };
  readonly seed: number;
  /** When the provider misbehaves, by its clock. */
  readonly trouble?: readonly Trouble[];
  readonly clock: Clock;
}

interface Window {
  readonly fromMs: number;
  readonly toMs: number;
}

export type Trouble = Window &
  (
    | { readonly kind: "down" }
    /** Every answer takes this long. */
    | { readonly kind: "slow"; readonly latencyMs: number }
    /** This share of the calls fails, drawn from the seed. */
    | { readonly kind: "flaky"; readonly share: number }
  );

/** How long the provider takes to say that it failed. */
const FAILURE_MS = 50;

/** The usual rule of thumb for English text. */
const CHARS_PER_TOKEN = 4;

/** The longest answer when the call sets no limit. */
const MAX_TOKENS = 256;

/** The share of its limit that the shortest answer uses. */
const SHORTEST = 0.25;

/** Counts the text of the messages, and draws the length of the answer between a quarter of its limit and all of it. */
function count(request: ChatRequest, drawn: number): NonNullable<ChatCompletion["usage"]> {
  const chars = request.messages.reduce(
    (sum, { content }) => sum + (typeof content === "string" ? content.length : 0),
    0,
  );
  const most = request.max_completion_tokens ?? request.max_tokens ?? MAX_TOKENS;
  const prompt_tokens = Math.ceil(chars / CHARS_PER_TOKEN);
  const completion_tokens = Math.ceil(most * (SHORTEST + (1 - SHORTEST) * drawn));
  return { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens };
}

/**
 * A stand-in for a model provider. It keeps one shared limit, as a real account does, refuses with
 * 429 when that limit is spent, and otherwise answers with a fixed sentence and a token count drawn
 * from the seed. Trouble can be scripted. Used by the tests, the replay and the server when no upstream is configured.
 */
export function simulated(config: SimulatedConfig): Provider {
  const random = mulberry32(config.seed);
  const luck = mulberry32(config.seed ^ 0x5bd1e995);
  const length = mulberry32(config.seed ^ 0x2545f491);
  let bucket: BucketState | undefined;
  let answered = 0;
  return {
    name: config.name,
    models: config.models,
    async complete(request: ChatRequest, signal?: AbortSignal): Promise<ProviderResult> {
      const now = config.clock.now();
      const trouble = config.trouble?.find((each) => now >= each.fromMs && now < each.toMs);
      const drawn = Math.round(
        config.latency.minMs + random() * (config.latency.maxMs - config.latency.minMs),
      );
      const fail = async (): Promise<ProviderResult> => {
        await config.clock.sleep(FAILURE_MS, signal);
        const message = `${config.name} is down`;
        return { ok: false, status: 503, message, latencyMs: config.clock.now() - now };
      };
      if (trouble?.kind === "down") return fail();
      const taken = take(bucket ?? fullBucket(config.limit, now), config.limit, now);
      bucket = taken.state;
      if (!taken.allowed) {
        return {
          ok: false,
          status: 429,
          message: `${config.name} is over its rate limit`,
          latencyMs: 0,
          retryAfterMs: taken.retryAfterMs,
        };
      }
      if (trouble?.kind === "flaky" && luck() < trouble.share) return fail();
      await config.clock.sleep(trouble?.kind === "slow" ? trouble.latencyMs : drawn, signal);
      const latencyMs = config.clock.now() - now;
      if (signal?.aborted)
        return { ok: false, status: 0, message: "the call was abandoned", latencyMs };
      answered += 1;
      const content = `Simulated answer from ${config.name}.`;
      return {
        ok: true,
        latencyMs,
        body: {
          id: `sim-${config.name.toLowerCase().replaceAll(" ", "-")}-${answered}`,
          object: "chat.completion",
          created: Math.floor(now / 1000),
          model: request.model,
          choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
          usage: count(request, length()),
        },
      };
    },
  };
}
