/* The admin panel against the real server and data. Every setting changed here is put back afterwards. */
import { ADMIN, API, HOST, WIDE_HOST, adminApi, adminCredentials, adminToken, expect, recordMessageId, searchInput, test, widget } from "./helpers.js";

const SITE = "https://www.australiafreelancemarket.com.au";
const PAGES = [
  ["/dashboard", "Conversations"],
  ["/conversations", "Export CSV"],
  ["/analytics", "Top questions"],
  ["/feedback", "Ratings"],
  ["/knowledge", "Pages indexed"],
  ["/crawl", "Crawl history"],
  ["/prompt", "Instructions for the assistant"],
  ["/model", "Cost this month"],
  ["/widget", "Embed code"],
];

async function signIn(page) {
  const { email, password } = adminCredentials();
  await page.goto(`${ADMIN}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/* Sidebar on desktop; on phones it opens from the menu button. */
async function go(page, path, isMobile) {
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  /* The admin may live below a path (/admin on Cloud Run), so links are matched by their end. */
  await page.locator(`.side a[href$="${path}"], nav a[href$="${path}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

test.describe("sign-in", () => {
  test("wrong password is rejected, the right one signs in, logout signs out", async ({ page, isMobile }) => {
    await page.goto(`${ADMIN}/dashboard`);
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("Email").fill(adminCredentials().email);
    await page.getByLabel("Password").fill("definitely-wrong");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator(".login__error")).toHaveText(/not correct/);
    await expect(page).toHaveURL(/\/login$/);

    await signIn(page);
    await expect(page.getByText("Sample data")).toHaveCount(0);
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click(); // on phones, Sign out is in the slide-in menu
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto(`${ADMIN}/knowledge`);
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("every page loads real data", () => {
  test("all nine pages", async ({ page, isMobile }) => {
    await signIn(page);
    for (const [path, text] of PAGES) {
      await go(page, path, isMobile);
      await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible(); // the phone hides the top-bar subtitle, which can also match
      await expect(page.locator(".toast:not([hidden])")).toHaveCount(0);
    }
    await go(page, "/knowledge", isMobile);
    const indexed = await page.locator(".tile", { hasText: "Pages indexed" }).locator(".tile__value").innerText();
    expect(Number(indexed.replace(/\D/g, ""))).toBeGreaterThan(100);
  });
});

test.describe("admin tasks", () => {
  test.skip(({ isMobile }) => isMobile, "Admin tasks run on desktop; the phone run checks sign-in and every page.");

  test("conversations: search, filters, drawer and CSV export", async ({ page }) => {
    /* A known conversation to find. */
    const res = await fetch(`${API}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: `e2e-conv-${Date.now()}`, message: "How does the star rating work?" }) });
    recordMessageId((await res.json()).messageId);

    await signIn(page);
    await go(page, "/conversations");
    await page.getByLabel("Date range").selectOption("Last 14 days");
    await page.getByLabel("Search questions").fill("star rating");
    const row = page.locator("tbody tr", { hasText: "How does the star rating work?" }).first();
    await expect(row).toBeVisible();
    await page.getByLabel("Result").selectOption("Answered");
    await expect(row).toBeVisible();
    await page.getByLabel("Result").selectOption("No answer");
    await expect(row).toBeHidden();
    await page.getByLabel("Result").selectOption("");
    await row.click();
    const drawer = page.locator(".drawer");
    await expect(drawer).toContainText("star");
    await expect(drawer.locator(".msg--bot")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^conversations-.*\.csv$/);
  });

  test("feedback: mark a not-helpful answer as reviewed", async ({ page }) => {
    const chat = await (await fetch(`${API}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: `e2e-fb-${Date.now()}`, message: "Do you offer a mobile app?" }) })).json();
    recordMessageId(chat.messageId);
    await fetch(`${API}/api/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messageId: chat.messageId, rating: "down" }) });

    await signIn(page);
    await go(page, "/feedback");
    const row = page.locator("tbody tr", { hasText: "Do you offer a mobile app?" }).first();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Mark reviewed" }).click();
    await expect(page.locator(".toast")).toHaveText("Marked as reviewed");
    await expect(page.locator("tbody tr", { hasText: "Do you offer a mobile app?" })).toHaveCount(0);
  });

  test("knowledge base: add a page, re-sync, exclude and include", async ({ page }) => {
    const url = `${SITE}/faq/Can+one+freelancer+be+listed+in+several+categories`;
    await signIn(page);
    await go(page, "/knowledge");
    await page.getByLabel("Page URL").fill(url);
    await page.getByRole("button", { name: "Add page" }).click();
    await expect(page.locator(".toast")).toHaveText("Page added and indexed", { timeout: 45_000 });

    await page.getByLabel("Search pages").fill("several categories");
    const row = page.locator("tbody tr", { hasText: "Can one freelancer be listed in several categories?" });
    await expect(row).toHaveCount(1);
    await row.getByRole("button", { name: "Re-sync" }).click();
    await expect(page.locator(".toast")).toHaveText("Page re-synced", { timeout: 45_000 });
    await row.getByRole("button", { name: "Exclude" }).click();
    await expect(row).toContainText("Excluded");
    await expect(row.getByRole("button", { name: "Re-sync" })).toBeDisabled();
    await row.getByRole("button", { name: "Include" }).click();
    await expect(row).toContainText("Synced", { timeout: 45_000 });

    /* Only the site's own host can be added. */
    await page.getByLabel("Page URL").fill("https://example.com/some-page");
    await page.getByRole("button", { name: "Add page" }).click();
    await expect(page.locator(".toast")).toContainText("Only pages on");
  });

  test("crawl settings: change and save the schedule", async ({ page }) => {
    const token = await adminToken();
    const before = await adminApi(token, "GET", "/api/admin/crawl-settings");
    try {
      await signIn(page);
      await go(page, "/crawl");
      await page.getByLabel(/Start time/).fill("03:15");
      await page.getByLabel("Weekly").check();
      await page.getByRole("button", { name: "Save schedule" }).click();
      await expect(page.locator(".toast")).toHaveText("Schedule saved");
      await page.reload();
      await expect(page.getByLabel(/Start time/)).toHaveValue("03:15");
      await expect(page.getByLabel("Weekly")).toBeChecked();
    } finally {
      const { frequencies, startTimes, timezone, ...restore } = before;
      await adminApi(token, "PUT", "/api/admin/crawl-settings", restore);
    }
  });

  test("prompt: an edited text shows up in the next chat answer", async ({ page }) => {
    const token = await adminToken();
    const before = await adminApi(token, "GET", "/api/admin/prompt");
    const marker = `E2E check ${Date.now()}: I could not find that.`;
    try {
      await signIn(page);
      await go(page, "/prompt");
      await page.getByLabel("Message when no answer is found").fill(marker);
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator(".toast")).toHaveText("Instructions saved");

      /* "Try it" answers with the text on screen. */
      await page.getByLabel("Test question").fill("Do you have plumbers in Brisbane?");
      await page.getByRole("button", { name: "Ask" }).click();
      await expect(page.locator(".msg--bot")).toContainText(marker, { timeout: 45_000 });

      /* The widget uses the saved text. */
      await page.goto(HOST);
      await searchInput(page).fill("Do you have plumbers in Perth?");
      await searchInput(page).press("Enter");
      await expect(widget(page).locator(".afm-msg--bot").last()).toContainText(marker, { timeout: 45_000 });
    } finally {
      const { tones, answerLengths, ...restore } = before;
      await adminApi(token, "PUT", "/api/admin/prompt", restore);
    }
  });

  test("model settings: change and save", async ({ page }) => {
    const token = await adminToken();
    const before = await adminApi(token, "GET", "/api/admin/model");
    try {
      await signIn(page);
      await go(page, "/model");
      await expect(page.getByText("Connected")).toBeVisible();
      await page.getByLabel(/Longest answer/).fill("450");
      await page.getByLabel(/Monthly budget/).fill("25");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator(".toast")).toHaveText("Model settings saved");
      await page.reload();
      await expect(page.getByLabel(/Longest answer/)).toHaveValue("450");
      await expect(page.getByLabel(/Monthly budget/)).toHaveValue("25");
      /* The e-mail switch is gone; the page explains the 80% warning and the 100% stop. */
      await expect(page.getByText(/Email me/)).toHaveCount(0);
      await expect(page.getByText(/From 80%, a warning shows/)).toBeVisible();
    } finally {
      await adminApi(token, "PUT", "/api/admin/model", {
        model: before.model, temperature: before.temperature, maxTokens: before.maxTokens, monthlyBudget: before.monthlyBudget,
      });
    }
  });

  test("budget: a warning banner shows on every page from 80% of the budget", async ({ page }) => {
    const token = await adminToken();
    const before = await adminApi(token, "GET", "/api/admin/model");
    const { budget } = await adminApi(token, "GET", "/api/admin/me");
    test.skip(!(budget?.spentUsd > 0), "nothing spent this month yet");
    const restore = { model: before.model, temperature: before.temperature, maxTokens: before.maxTokens, monthlyBudget: before.monthlyBudget };
    try {
      await signIn(page);
      await expect(page.locator(".budget-banner")).toHaveCount(0);
      /* A budget just above this month's spending (about 85%): the banner shows, the chat keeps working. */
      await adminApi(token, "PUT", "/api/admin/model", { ...restore, monthlyBudget: Number((budget.spentUsd / 0.85).toFixed(4)) });
      await page.reload();
      const banner = page.locator(".budget-banner");
      await expect(banner).toBeVisible();
      await expect(banner).toContainText(/(8[4-9]|9\d)% of the monthly AI budget is used/);
      await expect(banner).toContainText("At 100% the assistant pauses");
      await expect(banner).not.toHaveClass(/--stopped/);
      await go(page, "/conversations");
      await expect(page.locator(".budget-banner")).toBeVisible();
    } finally {
      await adminApi(token, "PUT", "/api/admin/model", restore);
    }
    await page.reload();
    await expect(page.locator(".budget-banner")).toHaveCount(0);
  });

  test("widget settings: new text, colour and search field text show in the widget", async ({ page, browser }) => {
    const token = await adminToken();
    const before = await adminApi(token, "GET", "/api/admin/widget");
    try {
      await signIn(page);
      await go(page, "/widget");
      await page.getByLabel("Greeting in the chat").fill("Hello from the E2E test");
      await page.getByLabel("Header color").fill("#ff8800");
      await page.getByLabel("Search field text").fill("Ask the E2E assistant about freelancers and fees");
      await page.getByLabel(/^Short text/).fill("Ask the E2E bot");
      await expect(page.locator(".preview__msg")).toHaveText("Hello from the E2E test");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator(".toast")).toContainText("Widget settings saved");

      /* A fresh visitor (new browser context, no cache) sees the change. A CDN may keep the old config up to 20 s,
         so new visitors are tried until it shows (at most about a minute). */
      let seen = null;
      let placeholders = null;
      for (let attempt = 0; attempt < 8 && !seen; attempt++) {
        const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const site = await visitor.newPage();
        await site.goto(HOST);
        await site.locator("#afm-widget-host .afm-launcher").click();
        const title = await site.locator("#afm-widget-host .afm-msg--bot").first().innerText();
        if (title.trim() === "Hello from the E2E test") {
          seen = await site.locator("#afm-widget-host .afm-widget").evaluate((el) => getComputedStyle(el).getPropertyValue("--afm-sky").trim().toLowerCase());
          /* The 200 px sidebar field shows the short text; the wide field the full one. */
          const narrow = await searchInput(site).getAttribute("placeholder");
          await site.goto(WIDE_HOST);
          await expect(searchInput(site)).toBeVisible();
          placeholders = { narrow, wide: await searchInput(site).getAttribute("placeholder") };
        } else {
          await site.waitForTimeout(8000);
        }
        await visitor.close();
      }
      expect(seen).toBe("#ff8800");
      expect(placeholders).toEqual({ narrow: "Ask the E2E bot", wide: "Ask the E2E assistant about freelancers and fees" });
    } finally {
      const { positions, embedCode, searchCode, ...restore } = before;
      await adminApi(token, "PUT", "/api/admin/widget", restore);
      /* Wait until the CDN serves the restored settings again (at most ~20 s), so later tests see the real texts. */
      for (let attempt = 0; attempt < 15; attempt++) {
        const live = await fetch(`${API}/api/widget-config?market=au`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
        const w = live.widget ?? live;
        if (w.searchPlaceholderShort === restore.searchPlaceholderShort && w.searchPlaceholder === restore.searchPlaceholder) break;
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  });
});
