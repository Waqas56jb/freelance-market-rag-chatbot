import { estimateTokens } from "./tokens.js";

export const CHUNK = { target: 650, max: 800, overlap: 80 };

/* Splits text into chunks of about 500 to 800 tokens with a small overlap.
   A text that fits in one chunk (a FAQ answer, a profile) is never cut.
   Paragraphs are kept whole when they fit; long ones are split at sentence ends. */
export function chunkText(text, { title = "", target = CHUNK.target, max = CHUNK.max, overlap = CHUNK.overlap } = {}) {
  const clean = String(text).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  const prefix = title ? `${title}\n\n` : "";
  if (estimateTokens(prefix + clean) <= max) return [prefix + clean];

  const pieces = [];
  for (const para of clean.split(/\n\n+/)) {
    if (estimateTokens(para) <= max) {
      pieces.push(para);
      continue;
    }
    let sentence = "";
    for (const s of para.split(/(?<=[.!?])\s+/)) {
      if (estimateTokens(sentence + " " + s) > target && sentence) {
        pieces.push(sentence.trim());
        sentence = "";
      }
      sentence += " " + s;
    }
    if (sentence.trim()) pieces.push(sentence.trim());
  }

  const chunks = [];
  let current = "";
  for (const piece of pieces) {
    if (current && estimateTokens(current + "\n\n" + piece) > target) {
      chunks.push(current);
      current = tail(current, overlap) + piece;
    } else {
      current = current ? current + "\n\n" + piece : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks.map((c) => prefix + c);
}

/* Last ~n tokens of a chunk, cut at a word boundary, carried into the next chunk. */
function tail(text, tokens) {
  const chars = tokens * 4;
  if (text.length <= chars) return text + "\n\n";
  const cut = text.slice(-chars);
  return "…" + cut.slice(cut.indexOf(" ") + 1) + "\n\n";
}
