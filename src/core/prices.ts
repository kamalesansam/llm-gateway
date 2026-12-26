/** What a model costs, in US dollars for a million tokens. */
interface Rate {
  readonly input: number;
  readonly output: number;
}

export interface Price extends Rate {
  /** The rate for a whole request whose prompt is longer than `above` tokens. */
  readonly long?: Rate & { readonly above: number };
}

/** Prices by model name. */
export type Prices = ReadonlyMap<string, Price>;

/** Tokens as the provider counted them. */
export interface TokenCount {
  readonly promptTokens: number;
  readonly completionTokens: number;
}

const LONG_PROMPT = 272_000;

/** Standard rates for four current models, copied by hand. Cache rates and faster tiers are left out. */
export const PRICE_TABLE = {
  source: "https://developers.openai.com/api/docs/pricing",
  readOn: "2026-12-26",
  models: {
    "gpt-6.3-astra": {
      input: 8,
      output: 40,
      long: { above: LONG_PROMPT, input: 16, output: 60 },
    },
    "gpt-6.2-sol": { input: 2, output: 10, long: { above: LONG_PROMPT, input: 4, output: 15 } },
    "gpt-6.1-terra": { input: 1, output: 5, long: { above: LONG_PROMPT, input: 2, output: 7.5 } },
    "gpt-6-luna": {
      input: 0.1,
      output: 0.5,
      long: { above: LONG_PROMPT, input: 0.2, output: 0.75 },
    },
  },
} as const;

/** Money is counted in whole billionths of a dollar, so sums of many small calls stay exact. */
export const NANOS_PER_DOLLAR = 1e9;

/** A dollar for a million tokens is a thousand nanodollars for one. */
const nanosPerToken = (dollarsPerMillion: number) => Math.round(dollarsPerMillion * 1000);

export function costNanos(price: Price, { promptTokens, completionTokens }: TokenCount): number {
  const rate = price.long && promptTokens > price.long.above ? price.long : price;
  return promptTokens * nanosPerToken(rate.input) + completionTokens * nanosPerToken(rate.output);
}

/** Dollars to four places, the size at which single calls differ. */
export const dollars = (nanos: number): string => `$${(nanos / NANOS_PER_DOLLAR).toFixed(4)}`;
