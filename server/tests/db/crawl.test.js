/* The crawler against a small local site that reproduces what the real site does:
   three link forms for one newsletter article ("/nl/166→Title", "/nl/166→Title:" and "/nl/166&Title:"), a "%2C" in an address,
   an "&" inside a title, newsletter sub-pages with only the footer, and the same footer page in two issues.
   Older copies like those the import and earlier crawls stored are put in first. The crawl runs in slices
   (as on Vercel), then a second time. Uses the real database (its own market, deleted afterwards) and real embeddings. */
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { query } from "../../src/db.js";
import { runCrawl } from "../../src/crawler/crawl.js";
import { parsePage } from "../../src/crawler/parse.js";
import { newsletterKey } from "../../src/crawler/rules.js";
import { upsertDocument } from "../../src/crawler/store.js";
import { DEFAULT_SETTINGS } from "../../src/settings.js";

const CODE = "test-crawl";
const FOOTER =
  "<p>If you have suggestions or want to subscribe to our newsletter, please leave your message here:</p><p>This article was published in the Australian Freelance Market News 166.</p>";
const article = (title, body) => `<html><head><title>${title}</title></head><body><nav><a href="/">Home</a></nav><div itemprop="articleBody"><h1>${title}</h1>${body}${FOOTER}</div></body></html>`;

const NETWORKING = article("Networking for freelancers: Our 8 best tips", "<p>Go to meetups, keep in touch with former clients and ask for referrals after every project.</p>");
const MENTAL = article("Mental Health & Wellbeing for Freelancers", "<p>Take breaks, keep fixed working hours and talk to other freelancers about the pressure of working alone.</p>");
const ABOUT = article("About Australia Freelance Market", "<p>Postal address: 49 Frenchs Forest Rd, Frenchs Forest NSW 2086. Freelance Market does not guarantee the statements in this newsletter.</p>");
const FAQ = article("How can I view, update, pause or delete my profile?", "<p>Sign in, open My profile and choose Edit, Pause or Delete. Changes are visible at once.</p>");
const STUB = article("", "");

let server;
let base;
let marketId;

function route(rawPath) {
  /* The real site decodes the address once; a slug that still holds "%" (double-encoded) finds no article. */
  const path = decodeURIComponent(rawPath);
  if (path === "/robots.txt") return [200, "User-agent: *\nAllow: /\n", "text/plain"];
  if (path === "/")
    return [200, `<html><body><div itemprop="articleBody"><h1>Welcome</h1><p>Find Australian freelancers for every kind of project, free of charge for clients.</p><a href="/nl/166">News 166</a> <a href="/faq/How+can+I+view%2C+update%2C+pause+or+delete">FAQ</a></div></body></html>`];
  if (path === "/nl/166")
    return [200, `<html><body><div itemprop="articleBody"><h1>Australian Freelance Market News 166</h1><p>This issue covers networking, mental health and news about the marketplace for freelancers.</p>
      <a href="/nl/166→Networking-for-freelancers-Our-8-best-tips">a</a>
      <a href="${base}/nl/166&Networking-for-freelancers:-Our-8-best-tips">b</a>
      <a href="${base}/nl/166%E2%86%92Networking-for-freelancers:-Our-8-best-tips">b2</a>
      <a href="/nl/166→Mental-Health-%26-Wellbeing-for-Freelancers">c</a>
      <a href="/nl/166→About-Australia-Freelance-Market">d</a>
      <a href="/nl/165→About-Australia-Freelance-Market">e</a>
      <a href="/nl/166→Joke-of-the-month">f</a></div></body></html>`];
  if (path.includes("%")) return [200, STUB];
  if (/^\/nl\/166(→|&)Networking-for-freelancers:?-Our-8-best-tips$/.test(path)) return [200, NETWORKING];
  if (path === "/nl/166→Mental-Health-&-Wellbeing-for-Freelancers" || path === "/nl/166→Mental-Health-") return [200, MENTAL];
  if (/^\/nl\/16[56]→About-Australia-Freelance-Market$/.test(path)) return [200, ABOUT.replace("News 166", `News ${path.slice(4, 7)}`)];
  if (path === "/nl/166→Joke-of-the-month") return [200, STUB];
  if (path === "/faq/How+can+I+view,+update,+pause+or+delete") return [200, FAQ];
  return [404, "not found"];
}

async function liveDocs() {
  return (await query("select id, url, content_hash from fmrc_documents where market_id = $1 and status <> 'removed' order by url", [marketId])).rows;
}

async function crawlInSlices() {
  let result = await runCrawl({ marketCode: CODE, timeBudgetMs: 3000 });
  let slices = 1;
  while (result.partial) {
    result = await runCrawl({ resumeRunId: result.runId, timeBudgetMs: 3000 });
    slices++;
  }
  return { ...result, slices };
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const [status, body, type = "text/html; charset=utf-8"] = route(req.url);
    res.writeHead(status, { "Content-Type": type });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  await query("delete from fmrc_markets where code = $1", [CODE]);
  marketId = (await query("insert into fmrc_markets (code, name, base_url, language) values ($1, 'Crawl test', $2, 'en') returning id", [CODE, base])).rows[0].id;
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const v = key === "crawl" ? { ...value, startUrl: base, includePaths: ["/", "/nl/", "/faq"], skipPaths: [] } : value;
    await query("insert into fmrc_settings (market_id, key, value) values ($1, $2, $3)", [marketId, key, JSON.stringify(v)]);
  }
  /* What the import and the earlier crawls left: a double-encoded address with the same text, the "&" form with the
     export's text, a title cut at "&", and a footer-only stub. */
  const old = [
    [`${base}/faq/How+can+I+view%252C+update%252C+pause+or+delete`, parsePage(FAQ).content],
    [`${base}/nl/166%26Networking-for-freelancers:-Our-8-best-tips`, "Networking for freelancers: Our 8 best tips. Go to meetups and keep in touch (imported text)."],
    [`${base}/nl/166%E2%86%92Mental-Health-`, "Mental Health & Wellbeing for Freelancers. Take breaks and keep fixed working hours (imported text)."],
    [`${base}/nl/166%E2%86%92Joke-of-the-month`, "If you have suggestions or want to subscribe to our newsletter, please leave your message here:"],
  ];
  for (const [url, content] of old) await upsertDocument(marketId, { url, type: "news", title: "old", content });
}, 60_000);

afterAll(async () => {
  await query("delete from fmrc_markets where code = $1", [CODE]);
  await new Promise((resolve) => server.close(resolve));
});

describe("crawl: one copy per page, also across slices and spellings", () => {
  let first;

  it("a crawl in several slices keeps every page once and removes the old copies", async () => {
    first = await crawlInSlices();
    expect(first.slices).toBeGreaterThan(1);
    expect(first.failed_count).toBe(0);

    const live = await liveDocs();
    const paths = live.map((d) => decodeURIComponent(new URL(d.url).pathname));
    /* Every page with text is there once, under the site's own address. */
    expect(paths).toContain("/faq/How+can+I+view,+update,+pause+or+delete");
    expect(paths).toContain("/nl/166→Networking-for-freelancers-Our-8-best-tips");
    expect(paths.filter((p) => p.includes("Networking"))).toHaveLength(1); /* also linked as "→…freelancers:-Our…" */
    expect(paths).toContain("/nl/166→Mental-Health-&-Wellbeing-for-Freelancers");
    expect(paths.filter((p) => p.endsWith("About-Australia-Freelance-Market"))).toHaveLength(1);
    /* No old spelling, no stub. */
    expect(paths.some((p) => p.includes("%") || p.includes("&Networking") || p.endsWith("Mental-Health-") || p.includes("Joke"))).toBe(false);
    /* No two live pages with the same text or the same newsletter article. */
    expect(new Set(live.map((d) => d.content_hash)).size).toBe(live.length);
    const keys = live.map((d) => newsletterKey(d.url)).filter(Boolean).map((k) => `${k.issue}|${k.words}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(live).toHaveLength(6); /* home, News 166, networking, mental health, about, FAQ */

    const content = (await query("select content from fmrc_documents where market_id = $1 and status <> 'removed'", [marketId])).rows.map((r) => r.content).join("\n");
    expect(content).not.toMatch(/subscribe to our newsletter|This article was published in/);
    const chunkless = (await query("select count(*)::int n from fmrc_documents where market_id = $1 and status = 'synced' and chunk_count = 0", [marketId])).rows[0].n;
    expect(chunkless).toBe(0);
  }, 180_000);

  it("a second crawl changes nothing", async () => {
    const before = await liveDocs();
    const second = await crawlInSlices();
    expect({ new: second.new_count, updated: second.updated_count, removed: second.removed_count, failed: second.failed_count }).toEqual({ new: 0, updated: 0, removed: 0, failed: 0 });
    expect(await liveDocs()).toEqual(before);
  }, 180_000);
});
