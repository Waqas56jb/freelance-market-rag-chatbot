import { rateLimit } from "express-rate-limit";

const json = (message) => (req, res) => res.status(429).json({ error: "rate_limited", message });

/* Public chat: per IP and per visitor session. */
export const chatIpLimit = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: json("Too many questions in a short time. Please wait a minute."),
});

export const chatSessionLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => `session:${String(req.body?.sessionId ?? "").slice(0, 80)}`,
  handler: json("Too many questions in a short time. Please wait a minute."),
});

/* The same text from the same session within 5 seconds is treated as spam. */
const recent = new Map();
export function duplicateGuard(req, res, next) {
  const text = String(req.body?.message ?? "").trim().toLowerCase();
  if (!text) return next(); // empty messages are rejected by validation with a clear 400
  const key = `${req.body?.sessionId}:${text}`;
  const now = Date.now();
  if (recent.has(key) && now - recent.get(key) < 5000) {
    return res.status(429).json({ error: "duplicate", message: "You just asked that. Please wait for the answer." });
  }
  recent.set(key, now);
  if (recent.size > 5000) for (const [k, t] of recent) if (now - t > 60_000) recent.delete(k);
  next();
}

export const feedbackLimit = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false, handler: json("Too many requests.") });
export const publicReadLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false, handler: json("Too many requests.") });

/* Login: strict, counts only failed attempts. */
export const loginLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: json("Too many sign-in attempts. Please wait 15 minutes."),
});
