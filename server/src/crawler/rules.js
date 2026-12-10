/* Rules shared by the crawler and the dataset import, so both store pages the same way:
   one canonical URL per page, the same page types, the same skipped pages and the same profile text. */
import { normalizeUrl } from "../lib/urls.js";

/* Absolute URL without query string or #hash ("/fl/123?gmp" → "/fl/123"); "/index.php" is the homepage. */
export function canonicalUrl(href, base) {
  const n = normalizeUrl(href, base);
  if (!n) return null;
  const u = new URL(n);
  u.search = "";
  u.hash = "";
  if (/^\/index\.php$/i.test(u.pathname)) u.pathname = "/";
  /* Newsletter articles are linked as "/nl/166&Title:-words" and "/nl/166→Title-words": the site's own form is "→" without ":". */
  const nl = u.pathname.match(/^\/nl\/(\d+)%26(.+)$/);
  if (nl) return normalizeUrl(`/nl/${nl[1]}→${decodeURI(nl[2]).replace(/:/g, "")}`, u.origin);
  return u.toString();
}

/* The same newsletter article under another spelling of its address: issue number and the letters of its title.
   "/nl/166&Expert-survey:-COVID-19" and "/nl/166→Expert-survey-COVID-19" give the same key; null for other pages. */
export function newsletterKey(url) {
  let path = new URL(url).pathname;
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(path); i++) {
    try {
      path = decodeURIComponent(path);
    } catch {
      break;
    }
  }
  const m = path.match(/^\/nl\/(\d+)(?:&|→)(.+)$/);
  if (!m) return null;
  const words = m[2].toLowerCase().replace(/[^a-z0-9]/g, "");
  return words.length >= 8 ? { issue: m[1], words } : null;
}

/* Search results, sign-in and feeds: never stored. */
const SKIP = [/^\/s(\/|$)/, /^\/au-fs(\/|$)/, /^\/login(\/|$)/, /^\/password(\/|$)/, /^\/rss(\/|$)/];
export function isSkippedUrl(url) {
  const path = decodeURIComponent(new URL(url).pathname);
  return SKIP.some((re) => re.test(path));
}

/* The FAQ overview only repeats the start of every answer; each FAQ is stored from its own page. */
export const isFaqList = (url) => new URL(url).pathname === "/faq";

export const PAGE_TYPES = ["profile", "faq", "category", "terms", "page", "testimonial", "news", "document", "info"];

export function typeOf(url) {
  const path = new URL(url).pathname;
  if (/^\/fl\/\d+/.test(path)) return "profile";
  if (path === "/faq" || path.startsWith("/faq/")) return "faq";
  if (path.startsWith("/c/")) return "category";
  if (path.startsWith("/ref/")) return "testimonial";
  if (path.startsWith("/nl/")) return "news";
  if (path.startsWith("/dx/") || path.startsWith("/d/")) return "document";
  if (path.startsWith("/r/") || path.startsWith("/bo/")) return "info";
  if (path === "/tac") return "terms";
  return "page";
}

/* Stars in a profile title or rating text: "⭐⭐ Trainer, …" → 2. */
export const starCount = (text) => (String(text ?? "").match(/⭐/g) ?? []).length || null;

/* The stored text of a freelancer profile (what is embedded and searched). Never birth year, gender or contact details. */
export function profileContent(p) {
  return [
    `Freelancer profile: ${p.name} (#${p.freelancerId})`,
    p.category && `Category: ${p.category}`,
    p.rateText && `Hourly rate: ${p.rateText}`,
    p.location && `Location: ${p.location}${p.range ? ` (${p.range.replace(/[()]/g, "")})` : ""}`,
    p.stars ? `Rating: ${p.stars} of 3 stars${p.ratingText ? ` (${p.ratingText})` : ""}` : p.ratingText && `Rating: ${p.ratingText}`,
    p.since && `Listed since: ${p.since}`,
    p.introFee != null && `Introduction fee paid by the freelancer: $${Number(p.introFee).toFixed(2)} (free for the client)`,
    p.focus && `Main focus: ${p.focus}`,
    p.background && `Professional background: ${p.background}`,
    !p.focus && p.description && `Description: ${p.description}`,
    p.skills?.length && `Skills: ${p.skills.join(", ")}`,
    `Free introduction: request it on the profile page ${p.profileUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}
