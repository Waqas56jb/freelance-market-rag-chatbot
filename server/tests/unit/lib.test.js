import { describe, expect, it } from "vitest";
import { chunkText } from "../../src/lib/chunker.js";
import { costUsd } from "../../src/lib/cost.js";
import { contentHash } from "../../src/lib/hash.js";
import { isAllowed, parseRobots, rulesFor } from "../../src/lib/robots.js";
import { checkMigrationSql } from "../../src/lib/sqlGuard.js";
import { estimateTokens } from "../../src/lib/tokens.js";
import { isOnHost, matchesPath, normalizeUrl } from "../../src/lib/urls.js";
import fs from "node:fs";
import { isDueNow, isDueToday } from "../../src/scheduler.js";

const UA = "FreelanceMarketAssistantBot/1.0";

describe("chunker", () => {
  it("returns nothing for empty text", () => {
    expect(chunkText("   ")).toEqual([]);
  });

  it("keeps a short text in one chunk with the title", () => {
    const chunks = chunkText("A short FAQ answer.", { title: "Page: FAQ" });
    expect(chunks).toEqual(["Page: FAQ\n\nA short FAQ answer."]);
  });

  it("splits long text into chunks no bigger than the maximum", () => {
    const para = "This sentence is about freelancers and their hourly rates on the market. ".repeat(20);
    const text = Array.from({ length: 12 }, () => para).join("\n\n");
    const chunks = chunkText(text, { title: "Page: Terms" });
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) {
      expect(c.startsWith("Page: Terms")).toBe(true);
      expect(estimateTokens(c)).toBeLessThanOrEqual(800 + 100);
    }
  });

  it("carries a small overlap into the next chunk", () => {
    const words = Array.from({ length: 1200 }, (_, i) => `word${i}.`).join(" ");
    const chunks = chunkText(words.replace(/\. /g, ".\n\n"));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[1].startsWith("…")).toBe(true);
  });
});

describe("content hash", () => {
  it("ignores whitespace differences", () => {
    expect(contentHash("a  b\n\nc")).toBe(contentHash("a b c"));
  });
  it("changes when the text changes", () => {
    expect(contentHash("rate $90/hr")).not.toBe(contentHash("rate $95/hr"));
  });
  it("is a sha256 hex string", () => {
    expect(contentHash("x")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("robots.txt rules", () => {
  const groups = parseRobots(fs.readFileSync(new URL("../fixtures/robots.txt", import.meta.url), "utf8"));
  const rules = rulesFor(groups, UA);

  it("blocks the paths the real site disallows", () => {
    expect(isAllowed(rules, "/gmp/anything")).toBe(false);
    expect(isAllowed(rules, "/portrait/portrait_1.jpg")).toBe(false);
    expect(isAllowed(rules, "/worksample/x.pdf")).toBe(false);
  });

  it("allows normal pages", () => {
    expect(isAllowed(rules, "/fl/3083")).toBe(true);
    expect(isAllowed(rules, "/faq")).toBe(true);
    expect(isAllowed(rules, "/c/IT-Programmer")).toBe(true);
  });

  it("uses the longest matching rule, and Allow wins a tie", () => {
    const r = rulesFor(parseRobots("User-agent: *\nDisallow: /a/\nAllow: /a/b\nDisallow: /x$\n"), UA);
    expect(isAllowed(r, "/a/c")).toBe(false);
    expect(isAllowed(r, "/a/b/c")).toBe(true);
    expect(isAllowed(r, "/x")).toBe(false);
    expect(isAllowed(r, "/xy")).toBe(true);
  });

  it("prefers a group named for our crawler", () => {
    const r = rulesFor(parseRobots("User-agent: *\nDisallow: /\n\nUser-agent: FreelanceMarketAssistantBot\nDisallow: /private\n"), UA);
    expect(isAllowed(r, "/faq")).toBe(true);
    expect(isAllowed(r, "/private/x")).toBe(false);
  });
});

describe("URL validation", () => {
  const base = "https://www.australiafreelancemarket.com.au";

  it("accepts only the market's own host, with or without www", () => {
    expect(isOnHost(`${base}/faq`, base)).toBe(true);
    expect(isOnHost("https://australiafreelancemarket.com.au/tac", base)).toBe(true);
    expect(isOnHost("https://example.com/faq", base)).toBe(false);
    expect(isOnHost("https://australiafreelancemarket.com.au.evil.com/", base)).toBe(false);
    expect(isOnHost("https://user:pw@www.australiafreelancemarket.com.au/", base)).toBe(false);
    expect(isOnHost("javascript:alert(1)", base)).toBe(false);
    expect(isOnHost("not a url", base)).toBe(false);
  });

  it("normalises URLs the same way every time", () => {
    expect(normalizeUrl("/c/Photo&Video#top", base)).toBe(`${base}/c/Photo%26Video`);
    expect(normalizeUrl("/faq/", base)).toBe(`${base}/faq`);
    expect(normalizeUrl("//www.australiafreelancemarket.com.au//fl//3083", base)).toBe(`${base}/fl/3083`);
    expect(normalizeUrl("mailto:x@y.z", base)).toBeNull();
  });

  it("gives the same URL when applied again (no %2526 or %252C)", () => {
    const hrefs = [
      "/c/Photo&Video",
      "/c/Photo%26Video",
      "/c/Photo%2526Video",
      "/nl/176→Geoffrey-Blainey%2C-an-Australian-pioneer",
      "/nl/174→Mental-Health-%26-Wellbeing-for-Freelancers",
      "/nl/166→Joke-of-the-month-Why-engineers-don%E2%80%99t-become-managers",
      "/docs/a%2Fb",
    ];
    for (const href of hrefs) {
      const once = normalizeUrl(href, base);
      expect(normalizeUrl(once, base)).toBe(once);
      expect(once).not.toMatch(/%25/);
    }
    expect(normalizeUrl("/c/Photo%2526Video", base)).toBe(`${base}/c/Photo%26Video`);
    expect(normalizeUrl("/nl/176→Geoffrey-Blainey%2C-an", base)).toBe(normalizeUrl("/nl/176→Geoffrey-Blainey,-an", base));
    expect(normalizeUrl("/docs/a%2Fb", base)).toBe(`${base}/docs/a%2Fb`);
  });

  it("matches include and skip paths", () => {
    expect(matchesPath("/", "/")).toBe(true);
    expect(matchesPath("/faq", "/")).toBe(false);
    expect(matchesPath("/c/IT-Programmer", "/c/")).toBe(true);
    expect(matchesPath("/faq/How+does", "/faq")).toBe(true);
    expect(matchesPath("/faqs", "/faq")).toBe(false);
  });
});

describe("cost calculation", () => {
  const prices = { "gpt-4o-mini": { input: 0.15, output: 0.6 }, "text-embedding-3-small": { input: 0.02, output: 0 } };

  it("uses the price per million tokens", () => {
    expect(costUsd(prices, "gpt-4o-mini", 1_000_000, 0).usd).toBeCloseTo(0.15);
    expect(costUsd(prices, "gpt-4o-mini", 1000, 200).usd).toBeCloseTo(0.00027, 6);
  });

  it("understands OpenRouter names and dated versions", () => {
    expect(costUsd(prices, "openai/gpt-4o-mini", 1_000_000, 1_000_000).usd).toBeCloseTo(0.75);
    expect(costUsd(prices, "gpt-4o-mini-2024-07-18", 1_000_000, 0).priced).toBe(true);
  });

  it("flags unknown models with cost 0", () => {
    expect(costUsd(prices, "some-model", 1000, 1000)).toEqual({ usd: 0, priced: false });
  });
});

describe("migration safety check", () => {
  it("accepts fmrc_ objects and the vector extension", () => {
    expect(checkMigrationSql("create extension if not exists vector;\ncreate table if not exists fmrc_x (id int);\ncreate index fmrc_x_idx on fmrc_x (id);")).toEqual([]);
  });
  it("refuses objects without the prefix and whole-database commands", () => {
    expect(checkMigrationSql("create table users (id int);").length).toBeGreaterThan(0);
    expect(checkMigrationSql("drop schema public cascade;").length).toBeGreaterThan(0);
    expect(checkMigrationSql("truncate orders;").length).toBeGreaterThan(0);
    expect(checkMigrationSql("create index fmrc_i on orders (id);").length).toBeGreaterThan(0);
    expect(checkMigrationSql("create extension if not exists pg_cron;").length).toBeGreaterThan(0);
  });
});

describe("scheduled crawl hour (Vercel Cron)", () => {
  /* Monday 14 Dec 2026, 02:xx in Sydney (UTC+11) is Sunday 13 Dec, 15:xx UTC. */
  it("Daily runs in the start hour, Sydney time", () => {
    expect(isDueNow({ frequency: "Daily", startTime: "02:00" }, new Date("2026-12-13T15:30:00Z"))).toBe(true);
    expect(isDueNow({ frequency: "Daily", startTime: "02:00" }, new Date("2026-12-13T16:30:00Z"))).toBe(false);
  });
  it("Weekly runs on Mondays only; Manual only never", () => {
    expect(isDueNow({ frequency: "Weekly", startTime: "02:00" }, new Date("2026-12-13T15:10:00Z"))).toBe(true);
    expect(isDueNow({ frequency: "Weekly", startTime: "02:00" }, new Date("2026-12-14T15:10:00Z"))).toBe(false);
    expect(isDueNow({ frequency: "Manual only", startTime: "02:00" }, new Date("2026-12-13T15:10:00Z"))).toBe(false);
  });
  it("once-a-day trigger: Daily every day, Weekly on Sydney Mondays, Manual only never", () => {
    const monday = new Date("2026-12-13T15:00:00Z"); // Monday 02:00 in Sydney
    const tuesday = new Date("2026-12-14T15:00:00Z");
    expect(isDueToday({ frequency: "Daily", startTime: "02:00" }, tuesday)).toBe(true);
    expect(isDueToday({ frequency: "Weekly", startTime: "02:00" }, monday)).toBe(true);
    expect(isDueToday({ frequency: "Weekly", startTime: "02:00" }, tuesday)).toBe(false);
    expect(isDueToday({ frequency: "Manual only", startTime: "02:00" }, monday)).toBe(false);
  });
});
