import { writeFile } from "node:fs/promises";
import { buildResults } from "../src/sim/results.ts";

// Writes results/replay.json: the generated stream replayed straight to the simulated providers
// and through the gateway at each per-key rate. A test rebuilds it and compares.
const results = await buildResults();
await writeFile(
  new URL("../results/replay.json", import.meta.url),
  `${JSON.stringify(results, null, 2)}\n`,
);
console.log(`direct: ${JSON.stringify(results.direct.total)}`);
for (const run of results.gateway)
  console.log(`${run.rate} a second: ${JSON.stringify(run.byCaller)}`);
