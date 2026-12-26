import type { ChatCompletion, ChatRequest } from "./schema.ts";

export type ProviderResult =
  | { readonly ok: true; readonly body: ChatCompletion; readonly latencyMs: number }
  | {
      readonly ok: false;
      /** The upstream's HTTP status, or 0 when it could not be reached. */
      readonly status: number;
      readonly message: string;
      readonly latencyMs: number;
      readonly retryAfterMs?: number;
      /** The upstream said yes and its answer could not be read, so the work may still be billed. */
      readonly mayBeBilled?: boolean;
    };

/** Everything the gateway needs from an upstream. Adapters turn one upstream's API into this. */
export interface Provider {
  readonly name: string;
  readonly models: readonly string[];
  complete(request: ChatRequest, signal?: AbortSignal): Promise<ProviderResult>;
}
