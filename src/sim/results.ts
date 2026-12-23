import { replayDirect, replayThroughGateway, type Replay, type Tally } from "./replay.ts";
import { generateStream, SCENARIO, type CallerName } from "./scenario.ts";

export interface Summary {
  readonly rate: number | null;
  readonly byCaller: Readonly<Record<CallerName, Tally>>;
  readonly total: Tally;
}

/** The counts the page and the README quote. The calls themselves are rebuilt from the seed. */
export interface Results {
  readonly what: string;
  readonly scenario: typeof SCENARIO;
  readonly calls: number;
  readonly direct: Summary;
  readonly gateway: readonly Summary[];
}

const summary = ({ rate, byCaller, total }: Replay): Summary => ({ rate, byCaller, total });

export async function buildResults(): Promise<Results> {
  const stream = generateStream();
  const gateway: Summary[] = [];
  for (const rate of SCENARIO.rates)
    gateway.push(summary(await replayThroughGateway(stream, rate)));
  return {
    what: "A seeded stream of generated calls replayed against two simulated providers, straight and through the gateway. Rebuilt by npm run replay.",
    scenario: SCENARIO,
    calls: stream.length,
    direct: summary(await replayDirect(stream)),
    gateway,
  };
}
