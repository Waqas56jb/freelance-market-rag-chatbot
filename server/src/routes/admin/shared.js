import { z } from "zod";
import { config } from "../../config.js";
import { TZ } from "../../lib/format.js";
import { HttpError } from "../../middleware/errors.js";
import { monthSpendUsd } from "../../rag/chat.js";
import { getMarket, getSetting } from "../../settings.js";

/* Test rows (is_test) are hidden from the admin, except while the test suite runs. */
/* This month's AI spending against the budget. level: "ok", "warning" (80% or more: a banner in the admin) or
   "stopped" (100%: the assistant pauses, see rag/chat.js). The same spending figure as the stop uses. */
export async function budgetStatus(marketId) {
  const [spent, settings] = await Promise.all([monthSpendUsd(marketId), getSetting(marketId, "model")]);
  const budget = Number(settings.monthlyBudget) || 0;
  const percent = budget > 0 ? Math.round((spent / budget) * 100) : 0;
  const level = budget <= 0 || spent >= budget ? "stopped" : spent >= 0.8 * budget ? "warning" : "ok";
  return { spentUsd: Number(spent.toFixed(4)), monthlyBudget: budget, percent, level };
}

/* Set when the AI provider refused a request because the OpenRouter key's daily spending limit or the account's credit
   was used up (rag/chat.js); cleared by the next answer that works. level "refused": a red banner in the admin. */
export async function providerStatus(marketId) {
  const s = await getSetting(marketId, "provider_status");
  return s.refusedAt ? { level: "refused", refusedAt: s.refusedAt, provider: s.provider ?? "OpenRouter", status: s.status ?? null } : { level: "ok" };
}

export const live = (alias) => (config.isTest ? "" : ` and not ${alias}.is_test`);

/* Adds req.market from ?market= (default "au"). */
export async function withMarket(req, res, next) {
  try {
    const code = z.string().regex(/^[a-z]{2,8}$/).default("au").parse(req.query.market);
    req.market = await getMarket(code).catch(() => {
      throw new HttpError(404, "Unknown market.");
    });
    next();
  } catch (err) {
    next(err);
  }
}

export const RANGES = ["Last 14 days", "Last 30 days", "This month", "All time"];
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
export const rangeQuery = {
  range: z.enum(RANGES).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
};

/* SQL condition for a date range on `column`. Values are pushed into params. */
export function rangeSql(column, { range, from, to }, params, fallback = "Last 30 days") {
  const parts = [];
  if (from || to) {
    if (from) {
      params.push(from);
      parts.push(`${column} >= ($${params.length}::date)::timestamp at time zone '${TZ}'`);
    }
    if (to) {
      params.push(to);
      parts.push(`${column} < ($${params.length}::date + 1)::timestamp at time zone '${TZ}'`);
    }
    return parts.join(" and ");
  }
  const r = range ?? fallback;
  if (r === "Last 14 days") return `${column} >= now() - interval '14 days'`;
  if (r === "Last 30 days") return `${column} >= now() - interval '30 days'`;
  if (r === "This month") return `${column} >= date_trunc('month', now() at time zone '${TZ}') at time zone '${TZ}'`;
  return "true";
}

export const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(2000).default(50),
};

export const idParam = (schema) => (req) => schema.parse(req.params.id);
export const uuid = z.string().uuid("Unknown id");
export const intId = z.coerce.number().int().positive("Unknown id");

/* Labels used by the admin design. */
export const TYPE_LABEL = {
  profile: "Profile", faq: "FAQ", category: "Category", terms: "Terms", page: "Page",
  testimonial: "Testimonial", news: "News", document: "Document", info: "Info",
};
export const TYPE_KEY = Object.fromEntries(Object.entries(TYPE_LABEL).map(([k, v]) => [v, k]));
export const STATUS_LABEL = { synced: "Synced", changed: "Changed", removed: "Removed", excluded: "Excluded" };
export const STATUS_KEY = Object.fromEntries(Object.entries(STATUS_LABEL).map(([k, v]) => [v, k]));
export const RESULT_LABEL = { answered: "Answered", clarifying: "Clarifying", no_answer: "No answer" };
export const RESULT_KEY = Object.fromEntries(Object.entries(RESULT_LABEL).map(([k, v]) => [v, k]));

export const pathOnly = (url) => {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname + u.search);
  } catch {
    return url;
  }
};
