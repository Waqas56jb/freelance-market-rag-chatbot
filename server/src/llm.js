import OpenAI from "openai";
import { config } from "./config.js";

/* Chat goes to LLM_BASE_URL (OpenAI now, OpenRouter later: only the env values change).
   Embeddings stay on OpenAI's text-embedding-3-small so stored vectors keep matching. */
export const chatClient = new OpenAI({ apiKey: config.llmKey, baseURL: config.LLM_BASE_URL, timeout: 45_000, maxRetries: 1 });
const embedClient = new OpenAI({ apiKey: config.embeddingKey, baseURL: config.EMBEDDING_BASE_URL, timeout: 60_000, maxRetries: 2 });

/* True when the chat goes through OpenRouter (https://openrouter.ai/api/v1). */
export const isOpenRouter = () => /(^|\.)openrouter\.ai$/i.test(new URL(config.LLM_BASE_URL).hostname);

/* The model id sent to the provider. Switching provider needs only LLM_BASE_URL, LLM_API_KEY and LLM_MODEL:
   - LLM_MODEL names a model in the price list (e.g. "gpt-4o-mini" or "openai/gpt-4o-mini"): the model picked in the
     admin (Model & cost) is used, written the provider's way: with LLM_MODEL's prefix ("openai/"), and on OpenRouter
     always with a prefix, because OpenRouter needs "openai/gpt-4o-mini", not "gpt-4o-mini".
   - LLM_MODEL names any other model (e.g. "anthropic/claude-3.5-haiku" on OpenRouter): it is used as written. */
export function chatModelId(picked, prices = {}) {
  const env = String(config.LLM_MODEL || "").trim();
  const cut = env.lastIndexOf("/");
  const envName = env.slice(cut + 1);
  if (env && !prices[envName]) return env;
  const name = String(picked || envName || "gpt-4o-mini").trim();
  if (name.includes("/")) return name;
  if (cut >= 0) return env.slice(0, cut + 1) + name;
  return isOpenRouter() ? `openai/${name}` : name;
}

const BATCH = 96;

/* Returns { vectors: number[][], tokens } in the same order as texts. */
export async function embedTexts(texts) {
  const vectors = [];
  let tokens = 0;
  for (let i = 0; i < texts.length; i += BATCH) {
    const res = await embedClient.embeddings.create({ model: config.EMBEDDING_MODEL, input: texts.slice(i, i + BATCH) });
    res.data.sort((a, b) => a.index - b.index).forEach((d) => vectors.push(d.embedding));
    tokens += res.usage?.total_tokens ?? 0;
  }
  return { vectors, tokens };
}
