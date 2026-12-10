import { config } from "../config.js";
import { isAllowed, parseRobots, rulesFor } from "../lib/robots.js";
import { pathOf } from "../lib/urls.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequestAt = 0;

/* Polite GET: at least CRAWL_DELAY_MS between requests, clear User-Agent,
   two retries on network errors and 5xx. Returns { status, html, error }. */
export async function politeFetch(url, { retries = 2 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const wait = lastRequestAt + config.CRAWL_DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": config.CRAWL_USER_AGENT, Accept: "text/html,application/xhtml+xml" },
        redirect: "follow",
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status >= 500 && attempt < retries) continue;
      return { status: res.status, html: res.ok ? await res.text() : "", finalUrl: res.url };
    } catch (err) {
      if (attempt === retries) return { status: 0, html: "", error: err.message };
      await sleep(2000 * (attempt + 1));
    }
  }
  return { status: 0, html: "", error: "unreachable" };
}

/* robots.txt is read fresh at the start of every crawl. */
export async function loadRobots(baseUrl) {
  const res = await politeFetch(new URL("/robots.txt", baseUrl).toString());
  const rules = rulesFor(parseRobots(res.status === 200 ? res.html : ""), config.CRAWL_USER_AGENT);
  return (url) => isAllowed(rules, pathOf(url));
}
