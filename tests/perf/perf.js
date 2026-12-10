/* Phase F performance checks against the running server (http://localhost:3001):
   1. widget.js size, raw and gzipped;
   2. the widget does not block the page: test-host.html load times with and without widget.js (median of 5);
   3. answer time over 10 questions through POST /api/chat (end to end, real data).
   Writes tests/reports/perf.md and perf.json. Conversations it creates are marked as test data.
   Usage: cd tests && npm run perf */
import fs from "node:fs";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const API = process.env.API_URL || "http://localhost:3001";
const REPORTS = fileURLToPath(new URL("../reports/", import.meta.url));
const WIDGET_FILE = fileURLToPath(new URL("../../server/public/widget.js", import.meta.url));
const QUESTIONS = [
  "What does it cost?",
  "How does an introduction work?",
  "How do I register as a freelancer?",
  "Find an IT programmer in Sydney",
  "I need a copywriter",
  "How does the star rating work?",
  "Do freelancers pay again for follow-up projects?",
  "Do you have accountants in Brisbane?",
  "Where can I read the terms and conditions?",
  "What is the weather in Paris tomorrow?",
];
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 1. Size */
const raw = fs.readFileSync(WIDGET_FILE);
const size = { rawKb: +(raw.length / 1024).toFixed(1), gzipKb: +(zlib.gzipSync(raw, { level: 9 }).length / 1024).toFixed(1) };

/* 2. Page load with and without the widget */
const browser = await chromium.launch();
async function loadTimes(blockWidget) {
  const runs = [];
  for (let i = 0; i < 5; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    if (blockWidget) await page.route("**/widget.js", (r) => r.abort());
    await page.goto(`${API}/test-host.html`, { waitUntil: "load" });
    const t = await page.evaluate(() => {
      const n = performance.getEntriesByType("navigation")[0];
      return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd || performance.now()) };
    });
    if (!blockWidget) {
      t.async = await page.evaluate(() => document.querySelector('script[src*="widget.js"]')?.async ?? null);
      await page.locator("#afm-widget-host").waitFor({ state: "attached", timeout: 15000 });
      t.widgetReady = Math.round(await page.evaluate(() => performance.now()));
    }
    runs.push(t);
    await context.close();
  }
  return runs;
}
const without = await loadTimes(true);
const withWidget = await loadTimes(false);
await browser.close();
const page = {
  withoutWidget: { dclMs: median(without.map((r) => r.dcl)), loadMs: median(without.map((r) => r.load)) },
  withWidget: { dclMs: median(withWidget.map((r) => r.dcl)), loadMs: median(withWidget.map((r) => r.load)) },
  scriptIsAsync: withWidget.every((r) => r.async === true),
};

/* 3. Answer time over 10 questions (one new session each, 4 s apart to stay far below the rate limits) */
const answers = [];
for (const q of QUESTIONS) {
  const started = performance.now();
  const res = await fetch(`${API}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ market: "au", sessionId: `perf-${Date.now()}-${answers.length}`, message: q }),
  });
  const body = await res.json();
  answers.push({ question: q, status: res.status, outcome: body.outcome, ms: Math.round(performance.now() - started), messageId: body.messageId });
  await sleep(4000);
}
const ok = answers.filter((a) => a.status === 200);
const timing = {
  count: answers.length,
  ok: ok.length,
  avgMs: Math.round(ok.reduce((s, a) => s + a.ms, 0) / Math.max(ok.length, 1)),
  medianMs: median(ok.map((a) => a.ms)),
  maxMs: Math.max(...ok.map((a) => a.ms)),
};

/* Hide these conversations from the admin's reports. */
process.env.DOTENV_CONFIG_PATH = fileURLToPath(new URL("../../server/.env", import.meta.url));
const { query, pool } = await import("../../server/src/db.js");
await query(
  "update fmrc_conversations set is_test = true where id in (select conversation_id from fmrc_messages where id = any($1::uuid[]))",
  [ok.map((a) => a.messageId).filter(Boolean)]
);
await pool.end();

const result = { date: new Date().toISOString(), size, page, timing, answers: answers.map(({ messageId, ...a }) => a) };
fs.writeFileSync(`${REPORTS}perf.json`, JSON.stringify(result, null, 2));
fs.writeFileSync(
  `${REPORTS}perf.md`,
  `# Performance

Run on ${result.date} against ${API} (${/localhost|127\.0\.0\.1/.test(API) ? "local server" : "deployed server"}, shared Supabase in Tokyo region, OpenAI).

## widget.js
| | |
|---|---|
| Size | ${size.rawKb} kB (${size.gzipKb} kB gzipped) |
| Loaded with \`async\` | ${page.scriptIsAsync ? "yes" : "NO"} |
| test-host.html DOMContentLoaded, median of 5 | without widget ${page.withoutWidget.dclMs} ms · with widget ${page.withWidget.dclMs} ms |
| test-host.html load event, median of 5 | without widget ${page.withoutWidget.loadMs} ms · with widget ${page.withWidget.loadMs} ms |

## Answer time, 10 questions (POST /api/chat, end to end)
Average **${timing.avgMs} ms**, median ${timing.medianMs} ms, slowest ${timing.maxMs} ms; ${timing.ok}/${timing.count} answered with HTTP 200.

| Question | Outcome | Time |
|---|---|---|
${answers.map((a) => `| ${a.question} | ${a.outcome ?? a.status} | ${a.ms} ms |`).join("\n")}
`
);
console.log(JSON.stringify({ size, page, timing }, null, 2));
