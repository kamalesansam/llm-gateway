import type { Clock } from "../core/clock.ts";
import type { Provider, ProviderResult } from "../core/provider.ts";
import type { ChatRequest } from "../core/schema.ts";
import { fullBucket, take, type BucketConfig, type BucketState } from "../core/token-bucket.ts";
import { mulberry32 } from "../sim/random.ts";

export interface SimulatedConfig {
  readonly name: string;
  readonly models: readonly string[];
  /** The provider's own limit, shared by every caller on the same account. */
  readonly limit: BucketConfig;
  /** Answers take between `minMs` and `maxMs`, drawn from the seed. No time is really spent. */
  readonly latency: { readonly minMs: number; readonly maxMs: number };
  readonly seed: number;
  readonly clock: Clock;
}

/**
 * A stand-in for a model provider. It keeps one shared limit, as a real account does, refuses with
 * 429 when that limit is spent, and otherwise answers with a fixed sentence. Used by the tests, the
 * replay and the server when no upstream is configured.
 */
export function simulated(config: SimulatedConfig): Provider {
  const random = mulberry32(config.seed);
  let bucket: BucketState | undefined;
  let answered = 0;
  return {
    name: config.name,
    models: config.models,
    complete(request: ChatRequest): Promise<ProviderResult> {
      const now = config.clock.now();
      const latencyMs = Math.round(
        config.latency.minMs + random() * (config.latency.maxMs - config.latency.minMs),
      );
      const taken = take(bucket ?? fullBucket(config.limit, now), config.limit, now);
      bucket = taken.state;
      if (!taken.allowed) {
        return Promise.resolve({
          ok: false,
          status: 429,
          message: `${config.name} is over its rate limit`,
          latencyMs: 0,
          retryAfterMs: taken.retryAfterMs,
        });
      }
      answered += 1;
      const content = `Simulated answer from ${config.name}.`;
      return Promise.resolve({
        ok: true,
        latencyMs,
        body: {
          id: `sim-${config.name.toLowerCase().replaceAll(" ", "-")}-${answered}`,
          object: "chat.completion",
          created: Math.floor(now / 1000),
          model: request.model,
          choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        },
      });
    },
  };
}
