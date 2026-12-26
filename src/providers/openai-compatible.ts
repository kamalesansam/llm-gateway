import type { Clock } from "../core/clock.ts";
import type { Provider, ProviderResult } from "../core/provider.ts";
import type { ChatCompletion, ChatRequest } from "../core/schema.ts";

export interface OpenAiCompatibleConfig {
  readonly name: string;
  /** The upstream's base address, up to and including the version, such as https://example.test/v1. */
  readonly baseUrl: string;
  /** Read from the environment by the server. Never written to a log or an answer. */
  readonly apiKey: string;
  readonly models: readonly string[];
  readonly fetch: typeof fetch;
  readonly clock: Clock;
}

function retryAfterMs(header: string | null, now: number): number | undefined {
  if (header === null) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds * 1000));
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

async function upstreamMessage(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && "error" in parsed) {
      const error = (parsed as { error: unknown }).error;
      if (typeof error === "object" && error !== null && "message" in error) {
        return String((error as { message: unknown }).message);
      }
    }
  } catch {
    // Not JSON: fall through to the status line.
  }
  return `upstream answered ${response.status}`;
}

/** An adapter for any upstream that speaks the OpenAI chat completions format. */
export function openAiCompatible(config: OpenAiCompatibleConfig): Provider {
  const url = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  return {
    name: config.name,
    models: config.models,
    async complete(request: ChatRequest, signal?: AbortSignal): Promise<ProviderResult> {
      const started = config.clock.now();
      const elapsed = () => config.clock.now() - started;
      let response: Response;
      try {
        response = await config.fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify(request),
          ...(signal ? { signal } : {}),
        });
      } catch {
        return {
          ok: false,
          status: 0,
          message: `could not reach ${config.name}`,
          latencyMs: elapsed(),
        };
      }
      if (!response.ok) {
        const wait = retryAfterMs(response.headers.get("retry-after"), config.clock.now());
        return {
          ok: false,
          status: response.status,
          message: await upstreamMessage(response),
          latencyMs: elapsed(),
          ...(wait === undefined ? {} : { retryAfterMs: wait }),
        };
      }
      const body: unknown = await response.json().catch(() => null);
      if (typeof body === "object" && body !== null && !Array.isArray(body))
        return { ok: true, body: body as ChatCompletion, latencyMs: elapsed() };
      // The caller may have hung up while the answer was being read.
      return {
        ok: false,
        status: signal?.aborted ? 0 : 502,
        message: `${config.name} sent an answer that is not a JSON object`,
        latencyMs: elapsed(),
        mayBeBilled: true,
      };
    },
  };
}
