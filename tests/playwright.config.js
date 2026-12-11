import { defineConfig } from "@playwright/test";

/* E2E tests with video. Needs the API server on :3001 and the admin build on :5174 (started here if not running).
   Videos are copied to tests/reports/videos by e2e/helpers.js. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: "./reports/playwright-output",
  reporter: [["list"], ["json", { outputFile: "./reports/e2e-results.json" }], ["html", { outputFolder: "./reports/e2e-html", open: "never" }]],
  globalTeardown: "./e2e/teardown.js",
  use: { video: "on", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { browserName: "chromium", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    /* Tablet (iPad Air size, touch): the AI search field only. */
    { name: "tablet", testMatch: /search-field\.spec\.js/, use: { browserName: "chromium", viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  /* Local servers only when testing locally (no E2E_API). */
  webServer: process.env.E2E_API ? [] : [
    { command: "node src/index.js", cwd: "../server", url: "http://localhost:3001/health", reuseExistingServer: true, env: { ENABLE_SCHEDULER: "false" } },
    { command: "node node_modules/vite/bin/vite.js preview --port 5174 --strictPort", cwd: "../admin", url: "http://localhost:5174", reuseExistingServer: true },
  ],
});
