import OpenAI from "openai";
import { config } from "./config.js";

/* Chat goes to LLM_BASE_URL (OpenAI now, OpenRouter later: only the env values change).
   Embeddings stay on OpenAI's text-embedding-3-small so stored vectors keep matching. */
export const chatClient = new OpenAI({ apiKey: config.llmKey, baseURL: config.LLM_BASE_URL, timeout: 45_000, maxRetries: 1 });
const embedClient = new OpenAI({ apiKey: config.embeddingKey, baseURL: config.EMBEDDING_BASE_URL, timeout: 60_000, maxRetries: 2 });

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
