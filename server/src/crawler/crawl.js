import { config } from "../config.js";
import { query } from "../db.js";
import { isOnHost, matchesPath, normalizeUrl } from "../lib/urls.js";
import { getMarket, getSetting } from "../settings.js";
import { loadRobots, politeFetch } from "./fetcher.js";
import { parseCategory, parseFaqList, parseHome, parsePage, parseProfile } from "./parse.js";
import { canonicalUrl, isFaqList, isSkippedUrl, newsletterKey, typeOf } from "./rules.js";
import { duplicateOf, embedDocument, markRemoved, upsertDocument } from "./store.js";

export { typeOf };

/* Two addresses of the same page: one is another spelling of the other, or the same newsletter article. */
function isSamePage(a, b) {
  if (canonicalUrl(a) === canonicalUrl(b)) return true;
  const ka = newsletterKey(a);
  const kb = newsletterKey(b);
  return Boolean(ka && kb && ka.issue === kb.issue && (ka.words.startsWith(kb.words) || kb.words.startsWith(ka.words)));
}

/* Fetches and parses one URL. Returns { page, links } or { gone } / { failed }. */
async function fetchPage(url) {
  const res = await politeFetch(url);
  if (res.status === 404 || res.status === 410) return { gone: true };
  if (res.status !== 200 || !res.html) return { failed: res.error || `HTTP ${res.status}` };

  const type = typeOf(url);
  if (type === "profile") {
    const parsed = parseProfile(res.html, url);
    return { page: { url, type: parsed.profile ? type : "page", title: parsed.title, content: parsed.content, profile: parsed.profile }, links: [] };
  }
  if (type === "category") {
    const parsed = parseCategory(res.html, url);
    return { page: { url, type, title: parsed.title, content: parsed.content }, links: [...parsed.profileLinks, ...parsed.subcategoryLinks] };
  }
  const parsed = parsePage(res.html);
  /* List pages (/faq, /news, /references, /docs, …) lead to the pages they list; the include paths decide what is followed. */
  const links = isFaqList(url) ? parseFaqList(res.html, url) : parseHome(res.html, url).links;
  return { page: { url, type, title: parsed.title, content: parsed.content }, links, html: res.html };
}

/* The lock is the database: a unique index allows one 'running' row per market, across all server instances.
   A run counts as stale when its heartbeat (updated every 25 pages and between slices) is older than this. */
const STALE_MINUTES = 10;
/* On Vercel a request may run 300 s, so a crawl runs in slices that stop taking new pages after this long
   and continue in a new request. Elsewhere a crawl runs in one go. */
export const SLICE_MS = process.env.VERCEL ? 220_000 : Infinity;

async function markStaleRuns() {
  await query(
    `update fmrc_crawl_runs set status = 'failed', finished_at = now(), state = null,
       error = 'The crawl stopped without finishing (restart or time limit)'
     where status = 'running' and coalesce(heartbeat_at, started_at) < now() - interval '${STALE_MINUTES} minutes'`
  );
}

/* True while a crawl of the market (or of any market) is running anywhere. */
export async function isCrawlRunning(marketId = null) {
  await markStaleRuns();
  const { rows } = await query("select 1 from fmrc_crawl_runs where status = 'running' and ($1::int is null or market_id = $1) limit 1", [marketId]);
  return rows.length > 0;
}

const ZERO_STATS = { pages_read: 0, new_count: 0, updated_count: 0, removed_count: 0, failed_count: 0, embedding_tokens: 0 };

/* Full crawl of one market, recorded in fmrc_crawl_runs.
   timeBudgetMs: stop after this long, save the progress and return { partial: true }; resumeRunId continues such a run. */
export async function runCrawl({ marketCode = "au", trigger = "manual", log = () => {}, timeBudgetMs = Infinity, resumeRunId = null } = {}) {
  const started = Date.now();
  const outOfTime = () => Date.now() - started > timeBudgetMs;
  let market;
  let runId;
  let state = null;
  if (resumeRunId) {
    const { rows } = await query(
      "select r.id, r.state, m.code from fmrc_crawl_runs r join fmrc_markets m on m.id = r.market_id where r.id = $1 and r.status = 'running'",
      [resumeRunId]
    );
    if (!rows[0]?.state) throw Object.assign(new Error("There is no paused crawl to continue"), { status: 409 });
    market = await getMarket(rows[0].code);
    runId = rows[0].id;
    state = rows[0].state;
    await query("update fmrc_crawl_runs set heartbeat_at = now() where id = $1", [runId]);
    /* Possibly a new server instance: keep the polite gap to the previous slice's last request. */
    await new Promise((resolve) => setTimeout(resolve, config.CRAWL_DELAY_MS));
  } else {
    market = await getMarket(marketCode);
    await markStaleRuns();
    try {
      runId = (await query("insert into fmrc_crawl_runs (market_id, trigger, heartbeat_at) values ($1, $2, now()) returning id", [market.id, trigger])).rows[0].id;
    } catch (err) {
      if (err.code === "23505") throw Object.assign(new Error("A crawl is already running"), { status: 409 });
      throw err;
    }
  }
  const settings = await getSetting(market.id, "crawl");
  const stats = { ...ZERO_STATS, ...(state?.stats ?? {}) };
  const byType = state?.byType ?? {};
  const heartbeat = () =>
    query("update fmrc_crawl_runs set heartbeat_at = now(), pages_read = $2 where id = $1", [runId, stats.pages_read]);

  try {
    const base = settings.startUrl || market.base_url;
    const robotsAllow = await loadRobots(base); /* read again in every slice */
    /* May be read at all: own host, robots.txt, not on the skip list. */
    const readable = (url) => {
      if (!url || !isOnHost(url, market.base_url) || !robotsAllow(url)) return false;
      const path = decodeURIComponent(new URL(url).pathname);
      return !settings.skipPaths.some((rule) => matchesPath(path, rule));
    };
    /* Followed by the crawl: readable and on the include list. */
    const allowed = (url) => readable(url) && settings.includePaths.some((rule) => matchesPath(decodeURIComponent(new URL(url).pathname), rule));

    const seen = new Set(state?.seen ?? []);
    const goneUrls = new Set(state?.gone ?? []);
    const queue = state?.queue ?? [];
    const enqueue = (url) => {
      const n = canonicalUrl(url, base);
      if (n && !seen.has(n) && !isSkippedUrl(n) && allowed(n)) {
        seen.add(n);
        queue.push(n);
      }
    };

    /* Saves the progress and ends this slice. */
    const pause = async (phase, removalAfterId = 0) => {
      await query(
        `update fmrc_crawl_runs set state = $2, heartbeat_at = now(), pages_read = $3, new_count = $4, updated_count = $5,
           removed_count = $6, failed_count = $7, embedding_tokens = $8 where id = $1`,
        [runId, JSON.stringify({ phase, queue, seen: [...seen], gone: [...goneUrls], stats, byType, removalAfterId }),
         stats.pages_read, stats.new_count, stats.updated_count, stats.removed_count, stats.failed_count, stats.embedding_tokens]
      );
      log(`paused after ${stats.pages_read} pages, ${queue.length} left; continues in the next slice`);
      return { runId, partial: true, ...stats, byType };
    };

    /* Start: homepage links (categories, benefit pages), the fixed pages from the include list, the FAQ list. */
    const home = normalizeUrl("/", base);
    let homeRes = null;
    if (!state) {
      homeRes = await politeFetch(home);
      if (homeRes.status !== 200) throw new Error(`Homepage returned HTTP ${homeRes.status}`);
      enqueue(home);
      parseHome(homeRes.html, home).links.forEach(enqueue);
      settings.includePaths.filter((p) => !p.endsWith("/") && p !== "/").forEach((p) => enqueue(p));
      /* Categories first (they list the profiles), then everything else. */
      queue.sort((a, b) => (typeOf(a) === "category" ? -1 : 0) - (typeOf(b) === "category" ? -1 : 0));
    }

    if ((state?.phase ?? "pages") === "pages") {
      while (queue.length) {
        if (outOfTime()) return pause("pages");
        const url = queue.shift();
        const faqList = isFaqList(url);
        const result = url === home && homeRes ? { page: { url, type: "page", ...parsePage(homeRes.html) }, links: [] } : await fetchPage(url);
        if (result.gone) {
          goneUrls.add(url);
          continue;
        }
        if (result.failed) {
          stats.failed_count++;
          log(`skip ${url}: ${result.failed}`);
          continue;
        }
        stats.pages_read++;
        result.links.forEach(enqueue);
        if (faqList) continue; /* the list only has cut answers; every FAQ is stored from its own page */
        /* A page with no text of its own (only site furniture), or the same text as a page under another address,
           is not stored; an older copy of it in the knowledge base is removed. */
        const empty = result.page.type !== "profile" && result.page.content.replace(/\s+/g, " ").trim().length < 40;
        /* The same text under another spelling of this page's address, not read in this crawl, is an old copy: this page is
           stored under its address, and the old spelling is removed at the end. When the site links both spellings, the one
           read first in this crawl is kept. */
        let duplicate = empty ? null : await duplicateOf(market.id, url, result.page.content, runId);
        if (duplicate && !duplicate.readThisRun && isSamePage(duplicate.url, url)) duplicate = null;
        if (empty || duplicate) {
          stats[empty ? "empty_count" : "duplicate_count"] = (stats[empty ? "empty_count" : "duplicate_count"] ?? 0) + 1;
          /* An older copy of this page is removed when it has no text, or when the page it repeats was read in this crawl. */
          if (empty || duplicate.readThisRun) {
            const old = (await query("select id from fmrc_documents where market_id = $1 and url = $2 and status not in ('removed', 'excluded') and not is_test", [market.id, url])).rows[0];
            if (old) {
              await markRemoved(old.id);
              stats.removed_count++;
            }
          }
          continue;
        }

        const saved = await upsertDocument(market.id, result.page);
        byType[result.page.type] = (byType[result.page.type] ?? 0) + 1;
        if (saved.change === "new") stats.new_count++;
        if (saved.change === "updated") stats.updated_count++;
        if (saved.change !== "unchanged" || saved.status === "changed" || (saved.chunkCount === 0 && saved.status !== "excluded")) {
          try {
            stats.embedding_tokens += await embedDocument(saved.id);
          } catch (err) {
            log(`embedding failed for ${url}: ${err.message}`);
          }
        }
        if (stats.pages_read % 25 === 0) {
          log(`${stats.pages_read} pages read, ${queue.length} left`);
          await heartbeat();
        }
      }
    }

    /* Removed pages: known before, not found now. Skipped when many requests failed, so an outage never wipes the index. */
    const failRate = stats.failed_count / Math.max(1, stats.pages_read + stats.failed_count);
    if (failRate < 0.1) {
      const { rows: known } = await query(
        `select id, url, length(regexp_replace(content, '\\s+', ' ', 'g')) as text_length from fmrc_documents
         where market_id = $1 and status <> 'removed' and is_test = false and id > $2 order by id`,
        [market.id, state?.phase === "removal" ? state.removalAfterId : 0]
      );
      /* Newsletter articles this crawl read, by issue: an older copy under another spelling of the address is removed. */
      const readArticles = new Map();
      for (const url of seen) {
        const key = goneUrls.has(url) ? null : newsletterKey(url);
        if (key) readArticles.set(key.issue, [...(readArticles.get(key.issue) ?? []), key.words]);
      }
      /* Called only for pages this crawl did not read. A cut-off title ("…Mental-Health-") counts when it has 12+ letters. */
      const isOtherSpelling = (doc) => {
        const canonical = canonicalUrl(doc.url);
        if (canonical && canonical !== doc.url && seen.has(canonical) && !goneUrls.has(canonical)) return true;
        const key = newsletterKey(doc.url);
        if (!key) return false;
        return (readArticles.get(key.issue) ?? []).some((words) => words === key.words || (key.words.length >= 12 && words.startsWith(key.words)));
      };
      let lastId = state?.phase === "removal" ? state.removalAfterId : 0;
      for (const doc of known) {
        if (outOfTime()) return pause("removal", lastId);
        if (!seen.has(doc.url) || goneUrls.has(doc.url)) {
          if (!goneUrls.has(doc.url) && (isOtherSpelling(doc) || doc.text_length < 40)) {
            await markRemoved(doc.id);
            stats.removed_count++;
          } else if (await isGone(doc.url, readable)) {
            await markRemoved(doc.id);
            stats.removed_count++;
          }
        }
        lastId = doc.id;
      }
    } else {
      log(`not marking pages as removed: ${Math.round(failRate * 100)}% of requests failed`);
    }

    await finishRun(runId, stats, "done");
    return { runId, ...stats, byType };
  } catch (err) {
    await finishRun(runId, stats, "failed", err.message);
    throw err;
  }
}

/* One slice of a crawl; when it pauses, the next slice is started as a new request (serverless only). */
export async function crawlStep(options) {
  const result = await runCrawl({ ...options, timeBudgetMs: SLICE_MS });
  if (result.partial) await continueInNewRequest(result.runId);
  return result;
}

async function continueInNewRequest(runId) {
  const host = config.PUBLIC_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null);
  if (!host || !config.CRON_SECRET) {
    console.error("[crawl] cannot continue the crawl: PUBLIC_URL and CRON_SECRET are needed");
    return;
  }
  /* The route answers 202 at once and works on in the background, so this request is short. */
  const res = await fetch(`${host.replace(/\/$/, "")}/api/cron/crawl?continue=${runId}`, {
    headers: { Authorization: `Bearer ${config.CRON_SECRET}` },
    signal: AbortSignal.timeout(30_000),
  }).catch((err) => ({ status: 0, statusText: err.message }));
  if (res.status !== 202) console.error(`[crawl] continuing run ${runId} failed: ${res.status} ${res.statusText ?? ""}`);
}

/* A page counts as removed when it is no longer allowed to be read, or the site answers 404/410.
   Pages added by hand are checked directly, since the crawl may not link to them. */
async function isGone(url, allowed) {
  if (!allowed(url)) return true;
  const res = await politeFetch(url, { retries: 1 });
  return res.status === 404 || res.status === 410;
}

async function finishRun(runId, s, status, error = null) {
  await query(
    `update fmrc_crawl_runs set finished_at = now(), state = null, pages_read = $2, new_count = $3, updated_count = $4, removed_count = $5,
       failed_count = $6, embedding_tokens = $7, status = $8, error = $9 where id = $1`,
    [runId, s.pages_read, s.new_count, s.updated_count, s.removed_count, s.failed_count, s.embedding_tokens, status, error]
  );
}

/* Adds or re-syncs one page (admin "Add page" and "Re-sync"). Only the market's own host, never robots-blocked paths. */
export async function syncOne(marketId, rawUrl) {
  const market = (await query("select * from fmrc_markets where id = $1", [marketId])).rows[0];
  const url = normalizeUrl(rawUrl, market.base_url);
  if (!url || !isOnHost(url, market.base_url)) throw Object.assign(new Error("Only pages on the market's own website can be added"), { status: 400 });
  const robotsAllow = await loadRobots(market.base_url);
  if (!robotsAllow(url)) throw Object.assign(new Error("This page is blocked by the website's robots.txt"), { status: 400 });

  const result = await fetchPage(url);
  if (result.gone) throw Object.assign(new Error("The page was not found on the website"), { status: 404 });
  if (result.failed) throw Object.assign(new Error(`The page could not be read: ${result.failed}`), { status: 502 });

  const saved = await upsertDocument(marketId, result.page);
  if (saved.status !== "excluded") await embedDocument(saved.id);
  return saved.id;
}
