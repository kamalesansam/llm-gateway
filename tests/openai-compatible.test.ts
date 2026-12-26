import { describe, expect, it } from "vitest";
import { ManualClock } from "../src/core/clock.ts";
import { openAiCompatible } from "../src/providers/openai-compatible.ts";

const request = { model: "some-model", messages: [{ role: "user" as const, content: "Hello" }] };

function adapter(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const clock = new ManualClock();
  const seen: { url: string; init: RequestInit }[] = [];
  const provider = openAiCompatible({
    name: "upstream",
    baseUrl: "https://upstream.test/v1/",
    apiKey: "upstream-test-key",
    models: ["some-model"],
    clock,
    fetch: ((url: string, init: RequestInit) => {
      seen.push({ url, init });
      clock.set(clock.now() + 250);
      return Promise.resolve(respond(url, init));
    }) as typeof fetch,
  });
  return { provider, seen };
}

describe("OpenAI-compatible adapter", () => {
  it("posts the request to chat/completions with the upstream key and returns the answer", async () => {
    const completion = {
      id: "abc",
      object: "chat.completion",
      created: 1,
      model: "some-model",
      choices: [],
    };
    const { provider, seen } = adapter(() => Response.json(completion));
    const result = await provider.complete(request);
    expect(result).toEqual({ ok: true, body: completion, latencyMs: 250 });
    expect(seen[0]?.url).toBe("https://upstream.test/v1/chat/completions");
    expect(new Headers(seen[0]?.init.headers).get("authorization")).toBe(
      "Bearer upstream-test-key",
    );
    expect(JSON.parse(String(seen[0]?.init.body))).toEqual(request);
  });

  it("reads the wait from retry-after on a 429, in seconds", async () => {
    const { provider } = adapter(() =>
      Response.json(
        { error: { message: "Slow down" } },
        { status: 429, headers: { "retry-after": "7" } },
      ),
    );
    expect(await provider.complete(request)).toEqual({
      ok: false,
      status: 429,
      message: "Slow down",
      latencyMs: 250,
      retryAfterMs: 7000,
    });
  });

  it("reports a failure that has no JSON body by its status", async () => {
    const { provider } = adapter(() => new Response("Bad gateway", { status: 502 }));
    expect(await provider.complete(request)).toMatchObject({
      ok: false,
      status: 502,
      message: "upstream answered 502",
    });
  });

  it("reports an unreachable upstream as status 0 and does not throw", async () => {
    const { provider } = adapter(() => Promise.reject(new TypeError("fetch failed")));
    expect(await provider.complete(request)).toMatchObject({
      ok: false,
      status: 0,
      message: "could not reach upstream",
    });
  });

  it("reports a 200 that is not a JSON object as a failure", async () => {
    for (const body of ["<html>", "null", "[]", "7"]) {
      const { provider } = adapter(() => new Response(body, { status: 200 }));
      expect(await provider.complete(request)).toMatchObject({
        ok: false,
        status: 502,
        mayBeBilled: true,
      });
    }
  });
});
