/**
 * Token → USD cost estimation.
 *
 * These rates are approximate and intended for *internal cost visibility*, not
 * billing. Override them without code changes via the `LLM_PRICE_OVERRIDES`
 * environment variable (JSON), e.g.:
 *
 *   LLM_PRICE_OVERRIDES={"gpt-5.5":{"inputPer1M":5,"outputPer1M":15}}
 *
 * Lookup is: exact model id → longest matching prefix → "default" fallback.
 */

export interface ModelPrice {
  /** USD per 1,000,000 input (prompt) tokens. */
  inputPer1M: number;
  /** USD per 1,000,000 output (completion) tokens. */
  outputPer1M: number;
}

const DEFAULT_PRICES: Record<string, ModelPrice> = {
  // Mock provider is free; recorded so the dashboard works fully offline.
  mock: { inputPer1M: 0, outputPer1M: 0 },
  // OpenAI (estimates).
  "gpt-5.5": { inputPer1M: 5, outputPer1M: 15 },
  "gpt-5": { inputPer1M: 5, outputPer1M: 15 },
  "gpt-4.1": { inputPer1M: 2, outputPer1M: 8 },
  "gpt-4o-mini": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "gpt-4o": { inputPer1M: 2.5, outputPer1M: 10 },
  // Gemini (estimates).
  "gemini-3.5-flash": { inputPer1M: 0.3, outputPer1M: 2.5 },
  "gemini-2.5-flash": { inputPer1M: 0.3, outputPer1M: 2.5 },
  "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10 },
  "gemini-1.5-flash": { inputPer1M: 0.075, outputPer1M: 0.3 },
  // Last-resort fallback for an unknown model.
  default: { inputPer1M: 1, outputPer1M: 3 }
};

let cachedOverrides: Record<string, ModelPrice> | null = null;
let cachedOverrideSource: string | undefined;

const overrides = (): Record<string, ModelPrice> => {
  const source = process.env.LLM_PRICE_OVERRIDES;
  if (source === cachedOverrideSource) return cachedOverrides ?? {};
  cachedOverrideSource = source;
  cachedOverrides = {};
  if (source) {
    try {
      cachedOverrides = JSON.parse(source) as Record<string, ModelPrice>;
    } catch (error) {
      console.error("[telemetry] LLM_PRICE_OVERRIDES is not valid JSON; ignoring.", error);
    }
  }
  return cachedOverrides;
};

/** Resolve the price for a model id, with prefix matching and a safe fallback. */
export const priceForModel = (model: string): ModelPrice => {
  const table = { ...DEFAULT_PRICES, ...overrides() };
  if (table[model]) return table[model];
  // Longest matching prefix wins (e.g. "gpt-5.5-2026-01" → "gpt-5.5").
  const prefix = Object.keys(table)
    .filter((key) => key !== "default" && model.startsWith(key))
    .sort((a, b) => b.length - a.length)[0];
  return prefix ? table[prefix] : table.default;
};

/** Estimate the USD cost of one LLM call. Never throws; clamps to ≥ 0. */
export const estimateLlmCostUsd = (model: string, promptTokens: number, completionTokens: number): number => {
  const price = priceForModel(model);
  const cost = (Math.max(0, promptTokens) / 1_000_000) * price.inputPer1M
    + (Math.max(0, completionTokens) / 1_000_000) * price.outputPer1M;
  // Round to 6 decimals so per-call sub-cent costs survive aggregation.
  return Math.round(cost * 1_000_000) / 1_000_000;
};
