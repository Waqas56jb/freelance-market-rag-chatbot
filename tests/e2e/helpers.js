import fs from "node:fs";
import path from "node:path";
import { test as base, expect } from "@playwright/test";

/* Local by default. For the live site: E2E_API=https://freelance-market-api.vercel.app E2E_ADMIN=https://freelance-market-admin-lac.vercel.app */
export const API = (process.env.E2E_API || "http://localhost:3001").replace(/\/$/, "");
export const ADMIN = (process.env.E2E_ADMIN || "http://localhost:5174").replace(/\/$/, "");
export const IS_REMOTE = Boolean(process.env.E2E_API);
export const HOST = `${API}/test-host.html`;
const REPORTS = path.resolve(import.meta.dirname, "../reports");
export const IDS_FILE = path.join(REPORTS, "e2e-message-ids.txt");

/* Admin login from server/.env, read only here and never printed. */
export function adminCredentials() {
  const env = fs.readFileSync(path.resolve(import.meta.dirname, "../../server/.env"), "utf8");
  const get = (k) => (env.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] ?? "").trim();
  return { email: get("ADMIN_EMAIL"), password: get("ADMIN_PASSWORD") };
}

export async function adminToken() {
  const res = await fetch(`${API}/api/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(adminCredentials()) });
  return (await res.json()).token;
}

export async function adminApi(token, method, p, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

/* Every chat answer made during E2E is recorded, so the teardown can mark those conversations as test data. */
export function recordMessageId(id) {
  if (id) fs.appendFileSync(IDS_FILE, `${id}\n`);
}

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    /* Body reads are async: keep them and wait for them before the page closes, or the last answers are missed. */
    const reads = [];
    page.on("response", (res) => {
      if (res.url().endsWith("/api/chat") && res.status() === 200) {
        reads.push(res.json().then((body) => recordMessageId(body.messageId)).catch(() => {}));
      }
      /* Streamed answers: the message id is in the final "done" event. */
      if (res.url().endsWith("/api/chat/stream") && res.status() === 200) {
        reads.push(
          res
            .text()
            .then((body) => recordMessageId((body.match(/event: done\ndata: (.*)/) || [])[1] && JSON.parse(body.match(/event: done\ndata: (.*)/)[1]).messageId))
            .catch(() => {})
        );
      }
    });
    await use(page);
    await Promise.all(reads);
    /* Copy the video to tests/reports/videos with a readable name. */
    const video = page.video();
    await page.close();
    if (video) {
      const dir = path.join(REPORTS, IS_REMOTE ? "videos-production" : "videos");
      fs.mkdirSync(dir, { recursive: true });
      const name = `${testInfo.project.name}--${testInfo.titlePath.slice(1).join("--")}`.replace(/[^a-z0-9-]+/gi, "-").replace(/-+/g, "-").toLowerCase();
      await video.saveAs(path.join(dir, `${name}.webm`)).catch(() => {});
    }
  },
});
export { expect };

/* The widget lives in Shadow DOM; Playwright locators pierce open shadow roots. */
export const widget = (page) => page.locator("#afm-widget-host");

/* The AI search field the visitor sees: the sidebar one on desktop, the full-width one on phones (as on the client site). */
export const searchField = (page) => page.locator(".afm-search").filter({ visible: true }).first();
export const searchInput = (page) => searchField(page).locator(".afm-sf__input");
export const searchButton = (page) => searchField(page).locator(".afm-sf__go");
export const WIDE_HOST = `${API}/test-host-wide.html`;
