import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { performance } from "node:perf_hooks";
import { DAY_MS } from "../src/core/budget.ts";
import { systemClock } from "../src/core/clock.ts";
import { createGateway } from "../src/core/gateway.ts";
import { NANOS_PER_DOLLAR, PRICE_TABLE } from "../src/core/prices.ts";
import { simulated } from "../src/providers/simulated.ts";
import { serve } from "../src/server.ts";

// One server under test, in a process of its own so that it does not share a thread with the caller.
// Started by load.ts, which reads the port and how busy the thread was over the process channel.

/** More than any run can use, so that nothing is held and every call takes the whole path. */
const PLENTY = { capacity: 1e9, refillPerSecond: 1e9 };

/** The real server and gateway with every feature on, and a provider that answers in no time. */
function gateway(): Server {
  const provider = simulated({
    name: "Instant",
    models: ["atlas-large"],
    limit: PLENTY,
    latency: { minMs: 0, maxMs: 0 },
    seed: 1,
    clock: systemClock,
  });
  const budget = { limitNanos: 1_000_000 * NANOS_PER_DOLLAR, periodMs: DAY_MS };
  return serve(
    createGateway({
      keys: new Map([["load-test-key", { name: "load", limit: PLENTY, budget }]]),
      providers: [provider],
      prices: new Map([["atlas-large", PRICE_TABLE.models["gpt-6.2-sol"]]]),
      clock: systemClock,
    }),
  );
}

/** What node:http costs by itself: the call is read to its end and a fixed answer of the same size goes back. */
function bare(): Server {
  const answer = JSON.stringify({
    id: "sim-instant-100000",
    object: "chat.completion",
    created: 1_798_000_000,
    model: "atlas-large",
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: "Simulated answer from Instant." },
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 600, completion_tokens: 200, total_tokens: 800 },
  });
  return createServer((incoming, outgoing) => {
    incoming.resume();
    incoming.on("end", () => {
      outgoing.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      outgoing.end(answer);
    });
  });
}

const server = process.argv[2] === "bare" ? bare() : gateway();
let since = performance.eventLoopUtilization();
process.on("message", () => {
  const now = performance.eventLoopUtilization();
  process.send!({ busy: performance.eventLoopUtilization(now, since).utilization });
  since = now;
});
process.on("disconnect", () => process.exit());
server.listen(0, "127.0.0.1", () =>
  process.send!({ port: (server.address() as AddressInfo).port }),
);
