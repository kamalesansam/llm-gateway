import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { Agent, request } from "node:http";
import { cpus, release, type } from "node:os";
import {
  arrivals,
  LOAD,
  percentiles,
  summarise,
  type LoadResults,
  type Round,
} from "../src/load/measure.ts";

// Sends the same calls to a stand-in provider twice over the loopback, straight and through the real
// gateway server, and writes results/load.json. The figures belong to the machine that ran it: no test compares them.

const BODY = JSON.stringify({
  model: "atlas-large",
  messages: [{ role: "user", content: "a".repeat(LOAD.promptChars) }],
  max_completion_tokens: LOAD.maxTokens,
});

class Target {
  readonly agent = new Agent({ keepAlive: true });
  readonly child: ChildProcess;
  port = 0;

  /** The gateway in front of a provider's address, or the provider when there is none. */
  constructor(providerUrl?: string) {
    const args = providerUrl === undefined ? [] : [providerUrl];
    this.child = fork(new URL("./load-target.ts", import.meta.url), args);
  }

  async ready(): Promise<this> {
    const [{ port }] = (await once(this.child, "message")) as [{ port: number }];
    this.port = port;
    return this;
  }

  /** The share of the time since the last reading in which the server's thread was busy. */
  async busy(): Promise<number> {
    this.child.send("busy");
    const [{ busy }] = (await once(this.child, "message")) as [{ busy: number }];
    return busy;
  }

  /** One call, answered to its last byte. Anything but a 200 on the first try ends the run. */
  call(): Promise<void> {
    return new Promise((resolve, reject) => {
      const sent = request(
        {
          host: "127.0.0.1",
          port: this.port,
          path: "/v1/chat/completions",
          method: "POST",
          agent: this.agent,
          headers: {
            authorization: "Bearer load-test-key",
            "content-type": "application/json",
            "content-length": Buffer.byteLength(BODY),
          },
        },
        (answer) => {
          const tries = answer.headers["x-gateway-tries"] ?? "1";
          if (answer.statusCode !== 200 || tries !== "1")
            reject(new Error(`got a ${answer.statusCode} after ${tries} tries`));
          answer.resume();
          answer.on("end", resolve);
          answer.on("error", reject);
        },
      );
      sent.on("error", reject);
      sent.end(BODY);
    });
  }

  stop(): void {
    this.agent.destroy();
    this.child.disconnect();
  }
}

/**
 * Sends each call at its own moment and never waits for an answer first, so a slow spell is felt by
 * every call that falls in it. The time runs from the moment a call was due, not from when it left.
 */
async function steady(target: Target, due: readonly number[]): Promise<number[]> {
  const times: number[] = [];
  const calls: Promise<void>[] = [];
  const start = performance.now();
  while (calls.length < due.length) {
    while (calls.length < due.length && performance.now() - start >= due[calls.length]!) {
      const at = start + due[calls.length]!;
      calls.push(target.call().then(() => void times.push(performance.now() - at)));
    }
    // A timer would be up to a millisecond late, which is more than what is being measured.
    await new Promise((resolve) => setImmediate(resolve));
  }
  await Promise.all(calls);
  return times;
}

/** Keeps every caller busy for the whole spell, and counts the answers for each second. */
async function flatOut(target: Target, seconds: number): Promise<number> {
  let answered = 0;
  const start = performance.now();
  const caller = async () => {
    while (performance.now() - start < seconds * 1000) {
      await target.call();
      answered += 1;
    }
  };
  await Promise.all(Array.from({ length: LOAD.flatOut.callers }, caller));
  return (answered * 1000) / (performance.now() - start);
}

const direct = await new Target().ready();
const gateway = await new Target(`http://127.0.0.1:${direct.port}/v1`).ready();
const targets = { direct, gateway };
const rounds: Record<keyof typeof targets, Round[]> = { direct: [], gateway: [] };
for (const target of Object.values(targets)) await flatOut(target, LOAD.warmUpSeconds);

for (let round = 0; round < LOAD.rounds; round += 1) {
  const due = arrivals(LOAD.seed + round, LOAD.steady.perSecond, LOAD.steady.seconds);
  const order = ["direct", "gateway"] as const;
  for (const name of round % 2 === 0 ? order : order.toReversed()) {
    const target = targets[name];
    const latencyMs = percentiles(await steady(target, due));
    await target.busy();
    const callsPerSecond = await flatOut(target, LOAD.flatOut.seconds);
    const busy = await target.busy();
    rounds[name].push({ latencyMs, callsPerSecond, busy });
    console.log(round + 1, name, latencyMs, Math.round(callsPerSecond), busy.toFixed(2));
  }
}
for (const target of Object.values(targets)) target.stop();

const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
const results: LoadResults = {
  measuredOn: new Date().toISOString().slice(0, 10),
  machine: {
    cpu: cpus()[0]?.model.trim() ?? "unknown",
    cores: cpus().length,
    system: `${type()} ${release()}`,
    node: process.version,
  },
  run: GITHUB_RUN_ID
    ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
    : null,
  settings: LOAD,
  direct: summarise(rounds.direct),
  gateway: summarise(rounds.gateway),
};
await writeFile(
  new URL("../results/load.json", import.meta.url),
  `${JSON.stringify(results, null, 2)}\n`,
);
