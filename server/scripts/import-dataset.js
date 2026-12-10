/* Imports an Apify website-content-crawler export (JSON array) into the knowledge base of one market.
   Usage (from server/): node scripts/import-dataset.js [file] [--market au] [--dry-run]
   Default file: the newest data/dataset_*.json. The data/ folder is git-ignored and never deployed.

   Same rules as the crawler (src/crawler/rules.js): canonical URL without query string, the same page types,
   search/sign-in pages skipped, the same text stored only once, robots.txt respected.
   Pages the crawler already stored are compared by their words: only a page whose text really changed is replaced.
   Profiles are merged: facts from the export (stars, introduction fee, rate) are added to what the crawler read
   (main focus, background, photo). Birth year, gender and contact details are never read. */
import fs from "node:fs";
import path from "node:path";
import { loadRobots } from "../src/crawler/fetcher.js";
import { skillsFrom } from "../src/crawler/parse.js";
import { canonicalUrl, isFaqList, isSkippedUrl, profileContent, starCount, typeOf } from "../src/crawler/rules.js";
import { embedDocument, upsertDocument } from "../src/crawler/store.js";
import { pool, query } from "../src/db.js";
import { costUsd } from "../src/lib/cost.js";
import { isOnHost } from "../src/lib/urls.js";
import { getMarket, getSetting } from "../src/settings.js";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const DRY = flag("--dry-run");
const MARKET = option("--market", "au");
const dataDir = path.resolve("data");
const file =
  args.find((a) => a.endsWith(".json")) ??
  fs.readdirSync(dataDir).filter((f) => /^dataset_.*\.json$/.test(f)).sort().map((f) => path.join(dataDir, f)).pop();
if (!file) throw new Error("No dataset file given and none found in server/data/");

const items = JSON.parse(fs.readFileSync(file, "utf8"));
const market = await getMarket(MARKET);
const prices = await getSetting(market.id, "model_prices");
const robotsAllow = await loadRobots(market.base_url);

const skipped = {};
const skip = (reason) => (skipped[reason] = (skipped[reason] ?? 0) + 1);
const words = (s) => new Set(String(s).toLowerCase().replace(/[^\p{L}\p{N}$.%]+/gu, " ").split(" ").filter((w) => w.length > 1));
const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/* ---------- 1. Filter and canonical URLs ---------- */
const byUrl = new Map();
for (const item of items) {
  const status = item.crawl?.httpStatusCode;
  if (status !== 200) {
    skip(`HTTP ${status ?? "unknown"}`);
    continue;
  }
  const url = canonicalUrl(item.url, market.base_url);
  if (!url || !isOnHost(url, market.base_url)) {
    skip("other website");
    continue;
  }
  if (isSkippedUrl(url)) {
    skip("search, sign-in or feed page");
    continue;
  }
  if (!robotsAllow(url)) {
    skip("blocked by robots.txt");
    continue;
  }
  if (isFaqList(url)) {
    skip("FAQ overview (each FAQ is stored from its own page)");
    continue;
  }
  if (!squash(item.markdown || item.text)) {
    skip("empty page");
    continue;
  }
  /* "/fl/123?gmp" and "/fl/123" are one page: keep the address without a query string. */
  const prev = byUrl.get(url);
  if (prev) {
    skip("same page under a second address (query string)");
    if (new URL(prev.url).search && !new URL(item.url).search) byUrl.set(url, { ...item, canonical: url });
    continue;
  }
  byUrl.set(url, { ...item, canonical: url });
}

/* ---------- 2. Identical text under different addresses: keep one ---------- */
const existing = new Map(
  (await query("select id, url, type, title, content, status from fmrc_documents where market_id = $1", [market.id])).rows.map((r) => [r.url, r])
);
const byText = new Map();
for (const item of byUrl.values()) {
  const key = squash(item.text || item.markdown);
  const group = byText.get(key) ?? [];
  group.push(item);
  byText.set(key, group);
}
const candidates = [];
for (const group of byText.values()) {
  /* Prefer the address already in the knowledge base, then the shortest one. */
  group.sort((a, b) => (existing.has(b.canonical) ? 1 : 0) - (existing.has(a.canonical) ? 1 : 0) || a.canonical.length - b.canonical.length);
  candidates.push(group[0]);
  for (let i = 1; i < group.length; i++) skip("identical text to another page");
}

/* ---------- 3. Text cleaning ---------- */
const BOILERPLATE = [
  /^«?\s*back( to faq)?\b/i,
  /^if you have questions or suggestions to improve our service/i,
  /international marketplace might fit better/i,
  /^request this document for free by email/i,
  /show all documents/i,
  /^►/,
  /\bcookies?\b.{0,160}$/i,
];
function markdownText(md) {
  return String(md)
    .replace(/!\[[^\]]*\]\((?:[^()]|\([^)]*\))*\)/g, "")
    .replace(/\[\s*\]\((?:[^()]|\([^)]*\))*\)/g, "")
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, "$1")
    .replace(/\\([\\`*_{}[\]()#+\-.!<>])/g, "$1")
    .replace(/\*\*|__/g, "")
    .split("\n")
    .map((l) =>
      l
        .replace(/^#{1,6}\s*/, "")
        .replace(/^(AustraliaFreelanceMarket\.com\.au|Australia Freelance Market):\s*/i, "")
        .replace(/\s*\|\s*AustraliaFreelanceMarket\.com\.au\.?$/i, "")
        .replace(/[ \t]+/g, " ")
        .trim()
    )
    .filter((l) => !/^Registration Infotexte$/i.test(l));
}
/* Lines repeated on many pages (menus, notices, form instructions) are site furniture. */
const lineCount = new Map();
for (const item of candidates) {
  if (typeOf(item.canonical) === "profile") continue;
  for (const line of new Set(markdownText(item.markdown || item.text))) if (line.length > 15) lineCount.set(line, (lineCount.get(line) ?? 0) + 1);
}
const repeated = new Set([...lineCount].filter(([, n]) => n >= 15).map(([line]) => line));

function cleanText(item) {
  return markdownText(item.markdown || item.text)
    .filter((l) => !BOILERPLATE.some((re) => re.test(l)) && !repeated.has(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const SITE_PREFIX = /^(AustraliaFreelanceMarket\.com\.au|Australia Freelance Market):\s*/i;
function titleOf(item) {
  const h1 = (String(item.markdown).match(/^#\s+(.+)$/m) || [])[1];
  return squash((h1 || item.metadata?.title || item.canonical).replace(SITE_PREFIX, "").replace(/^Document\s*-\s*/i, "").replace(/\s*-\s*r$/i, "").replace(/\\/g, ""));
}

/* ---------- 4. Profiles: facts from the export merged with what the crawler read ---------- */
function linesOf(content) {
  const map = {};
  for (const line of String(content ?? "").split("\n")) {
    const m = line.match(/^([A-Za-z ]+):\s*(.*)$/);
    if (m) map[m[1].trim()] = m[2];
  }
  return map;
}

async function profilePage(item) {
  const url = item.canonical;
  const t = (item.metadata?.title || "").replace(SITE_PREFIX, "");
  const head = t.match(/^(⭐*)\s*(.+?),\s*Freelancer\s+(\d+),\s*(.+?)\.\s*Free introduction/i);
  const md = item.markdown || item.text;
  const name = squash((md.match(/Free introduction to\s+(.+?)\s*\(#\d+\)/i) || [])[1]);
  const rate = Number((md.match(/hourly rate \(\$\s?([\d.,]+)\s*\/\s*hr/i) || [])[1]?.replace(/,/g, "")) || null;
  const fee = Number((md.match(/introduction fee of \$\s?([\d.,]+)/i) || [])[1]?.replace(/,/g, "")) || null;
  if (!head || !name || /^\d+$/.test(name) || (rate ?? 0) >= 5000) return null; /* a notice, not a person */

  const old = existing.get(url);
  const before = old?.type === "profile" ? linesOf(old.content) : {};
  const { rows } = await query("select * from fmrc_profiles where market_id = $1 and profile_url = $2", [market.id, url]);
  const oldProfile = rows[0];
  const description = squash((item.metadata?.description || "").replace(SITE_PREFIX, "").replace(/^⭐+\s*/, "").replace(/(\.\.\.|…)$/, ""));
  const locationLine = before.Location || "";
  const focus = before["Main focus"] || "";
  const background = before["Professional background"] || "";
  const ratingText = (before.Rating || "").replace(/⭐/g, "").replace(/^\d of 3 stars\s*\(?|\)$/g, "").trim();

  const profile = {
    freelancerId: head[3],
    name,
    title: head[2],
    category: head[2],
    hourlyRate: rate ?? (oldProfile?.hourly_rate != null ? Number(oldProfile.hourly_rate) : null),
    rateText: rate ? `$${rate % 1 === 0 ? rate.toFixed(0) : rate.toFixed(2)}/hr` : oldProfile?.rate_text ?? null,
    location: oldProfile?.location || head[4],
    skills: oldProfile?.skills?.length ? oldProfile.skills : skillsFrom(description),
    description: oldProfile?.description && oldProfile.description.length >= description.length ? oldProfile.description : description,
    profileUrl: url,
    photoUrl: oldProfile?.photo_url ?? null,
    starRating: starCount(head[1]),
    introFee: fee,
  };
  const range = (locationLine.match(/\(([^)]*)\)\s*$/) || [])[1] || "";
  const content = profileContent({
    ...profile,
    range,
    since: before["Listed since"] || "",
    focus,
    background,
    stars: profile.starRating,
    ratingText,
  });
  return { url, type: "profile", title: `${name}, ${profile.category}`, content, profile };
}

/* Generic titles used by many pages ("Registration Infotexte" on every /r/ page) are replaced by the page's first sentence. */
const titleCount = new Map();
for (const item of candidates) titleCount.set(titleOf(item), (titleCount.get(titleOf(item)) ?? 0) + 1);
function bestTitle(item, content) {
  const title = titleOf(item);
  if ((titleCount.get(title) ?? 0) < 3 || typeOf(item.canonical) === "profile") return title;
  const first = content.split("\n").map(squash).find((l) => l && l !== title && !SITE_PREFIX.test(l) && l.length > 10) ?? title;
  const sentence = first.split(/(?<=[.!?])\s/)[0];
  return sentence.length > 90 ? `${sentence.slice(0, 87).replace(/\s\S*$/, "")}…` : sentence;
}

/* ---------- 5. Store and embed ---------- */
const result = { imported: 0, updated: 0, unchanged: 0, keptCrawled: 0, profiles: 0, chunks: 0, tokens: 0, failed: [] };
const byType = {};
const toEmbed = [];

for (const item of candidates) {
  let page;
  const type = typeOf(item.canonical);
  if (type === "profile") page = await profilePage(item);
  if (!page) {
    const content = cleanText(item);
    if (content.length < 40) {
      skip("too little text after cleaning");
      continue;
    }
    page = { url: item.canonical, type: type === "profile" ? "page" : type, title: bestTitle(item, content), content };
  }

  /* A page the crawler already read: replace it only when its words really differ (the formats differ slightly). */
  const old = existing.get(page.url);
  if (old && page.type !== "profile") {
    const a = words(old.content);
    const b = words(page.content);
    const shared = [...b].filter((w) => a.has(w)).length;
    const similarity = shared / Math.max(1, Math.min(a.size, b.size));
    /* The export is much thinner than the crawled page (e.g. only a cookie notice): keep the crawled text. */
    const thinner = b.size < a.size * 0.5;
    if (similarity >= 0.85 || (thinner && page.type !== "category")) {
      result.keptCrawled++;
      byType[old.type] = (byType[old.type] ?? 0) + 1;
      continue;
    }
    /* Category pages: the crawler's list of freelancers stays; the export adds the category's own description. */
    if (page.type === "category") {
      const intro = page.content
        .split("\n")
        .map(squash)
        .filter((l) => l.length > 30 && !/introduction to a freelancer is completely free|^Main focus|^Profes|^Found \d+/i.test(l))
        .slice(0, 2);
      const missing = intro.filter((l) => !old.content.includes(l));
      if (!missing.length) {
        result.keptCrawled++;
        byType.category = (byType.category ?? 0) + 1;
        continue;
      }
      page.content = `${missing.join("\n")}\n\n${old.content.replace(/^.*\n\n(?=[^\n]*Australia: Found)/s, "")}`;
      page.title = old.title ?? page.title;
    }
  }
  byType[page.type] = (byType[page.type] ?? 0) + 1;
  if (process.env.IMPORT_SAMPLE && byType[page.type] === Number(process.env.IMPORT_SAMPLE)) console.log(`\n===== ${page.type} ${page.url}\nTITLE: ${page.title}\n${page.content.slice(0, 1200)}`);
  if (DRY) {
    result[old ? "updated" : "imported"]++;
    continue;
  }
  const saved = await upsertDocument(market.id, page);
  if (saved.change === "new") result.imported++;
  else if (saved.change === "updated") result.updated++;
  else result.unchanged++;
  if (page.profile) result.profiles++;
  if (saved.status !== "excluded" && (saved.change !== "unchanged" || saved.status === "changed" || saved.chunkCount === 0)) toEmbed.push({ id: saved.id, url: page.url });
}

/* Embeddings, four pages at a time. */
let done = 0;
async function worker() {
  while (toEmbed.length) {
    const doc = toEmbed.shift();
    try {
      const tokens = await embedDocument(doc.id); /* add after the await: workers run in parallel */
      result.tokens += tokens;
    } catch (err) {
      result.failed.push(`${doc.url}: ${err.message}`);
    }
    if (++done % 50 === 0) console.log(`  embedded ${done} pages`);
  }
}
const embedTotal = toEmbed.length;
await Promise.all([worker(), worker(), worker(), worker()]);

if (!DRY) {
  result.chunks = (await query("select count(*)::int as n from fmrc_chunks where market_id = $1", [market.id])).rows[0].n;
}
const cost = costUsd(prices, "text-embedding-3-small", result.tokens).usd;

console.log(`\nDataset: ${path.basename(file)} (${items.length} items)${DRY ? "  [dry run: nothing written]" : ""}`);
console.log(`Imported (new pages):          ${result.imported}`);
console.log(`Updated (text changed):        ${result.updated}`);
console.log(`Unchanged:                     ${result.unchanged}`);
console.log(`Kept as crawled (same words):  ${result.keptCrawled}`);
console.log(`Profiles written:              ${result.profiles}`);
console.log(`Pages embedded:                ${embedTotal - result.failed.length} of ${embedTotal}`);
console.log(`Chunks in the knowledge base:  ${result.chunks}`);
console.log(`Embedding tokens / cost:       ${result.tokens} / $${cost.toFixed(4)}`);
console.log(`Pages by type in this import:  ${JSON.stringify(byType)}`);
console.log("Skipped:");
for (const [reason, n] of Object.entries(skipped).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${reason}`);
if (result.failed.length) console.log(`Failed:\n  ${result.failed.join("\n  ")}`);
await pool.end();
