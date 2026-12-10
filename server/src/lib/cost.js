/* Cost in USD from token counts and a price table (USD per 1 million tokens). Unknown models cost 0 and are flagged. */
export function costUsd(prices, model, promptTokens = 0, completionTokens = 0) {
  const key = Object.keys(prices).find((k) => model === k || model.endsWith("/" + k) || model.startsWith(k + "-20"));
  const p = key ? prices[key] : null;
  if (!p) return { usd: 0, priced: false };
  const usd = (promptTokens * p.input + completionTokens * p.output) / 1_000_000;
  return { usd: Math.round(usd * 1_000_000) / 1_000_000, priced: true };
}
