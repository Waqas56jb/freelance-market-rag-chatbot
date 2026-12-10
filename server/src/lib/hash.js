import crypto from "node:crypto";

/* Hash of the stored text. Whitespace differences do not count as a change. */
export function contentHash(text) {
  const normalized = String(text).replace(/\s+/g, " ").trim();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}
