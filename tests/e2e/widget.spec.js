/* The embedded widget on test-host.html (imitation of the client site), real crawled data. */
import { API, HOST, expect, searchButton, searchInput, test, widget } from "./helpers.js";

const SITE = "https://www.australiafreelancemarket.com.au";
const lastBot = (page) => widget(page).locator(".afm-msg--bot").last();

/* Waits until a bot answer has finished streaming (extras and rating buttons appear after the text). */
async function waitForAnswer(page) {
  await expect(lastBot(page).locator(".afm-rate, .afm-sources").first()).toBeVisible({ timeout: 45_000 });
}

test.beforeEach(async ({ page }) => {
  await page.goto(HOST);
  await expect(widget(page).locator(".afm-launcher")).toBeVisible();
});

test("floating icon opens the chat card and closes it", async ({ page, isMobile }) => {
  /* The icon sits above the cookie bar. */
  const bar = await page.locator("#cookie-bar").boundingBox();
  const launcherBottom = async () => {
    const box = await widget(page).locator(".afm-launcher").boundingBox();
    return box.y + box.height;
  };
  await expect.poll(launcherBottom).toBeLessThanOrEqual(bar.y); // the icon slides up (0.25 s) once the bar is measured
  const icon = await widget(page).locator(".afm-launcher").boundingBox();

  await widget(page).locator(".afm-launcher").click();
  const card = widget(page).locator(".afm-panel");
  await expect(card.locator(".afm-compose input")).toBeVisible(); /* straight into the chat, no cover page */
  expect(await card.locator(".afm-cover, .afm-primary").count()).toBe(0);
  if (isMobile) {
    /* Phones: a smaller card, not the whole screen; page visible above and beside it, the icon still there. */
    const box = await card.boundingBox();
    const view = page.viewportSize();
    expect(box.width).toBeLessThanOrEqual(view.width - 20);
    expect(box.height).toBeLessThanOrEqual(view.height * 0.75);
    expect(box.y).toBeGreaterThanOrEqual(64);
    await expect(widget(page).locator(".afm-launcher")).toBeVisible();
  }
  await widget(page).locator(".afm-close").click();
  await expect(card).toBeHidden();

  /* Accepting the cookie bar moves the icon back down. */
  await page.locator("#cookie-ok").click();
  await expect.poll(async () => (await widget(page).locator(".afm-launcher").boundingBox()).y).toBeGreaterThan(icon.y);
});

test("the floating button is the AI sign, not a person: a slim pill on desktop, a round icon on phones, see-through", async ({ page, isMobile }) => {
  const button = widget(page).locator(".afm-launcher");
  await expect(button.locator("svg.afm-ai-icon")).toBeVisible();
  expect(await widget(page).locator(".afm-mascot").count()).toBe(0);
  const box = await button.boundingBox();
  const opacity = Number(await button.evaluate((el) => getComputedStyle(el).opacity));
  expect(opacity).toBeGreaterThanOrEqual(0.7); /* 75%: more see-through than the first 90%, as the client asked */
  expect(opacity).toBeLessThanOrEqual(0.8);
  if (isMobile) {
    await expect(button.locator(".afm-launcher__text")).toBeHidden();
    expect(Math.round(box.width)).toBe(Math.round(box.height));
    expect(box.width).toBeLessThanOrEqual(56);
  } else {
    await expect(button.locator(".afm-launcher__title")).toHaveText("AI Assistant");
    await expect(button.locator(".afm-launcher__sub")).toHaveText("How can I help you?");
    expect(box.height).toBeLessThanOrEqual(56);
    expect(box.width).toBeLessThanOrEqual(240);
  }
});

test("the chat shows the AI sign, the new texts and no \"Online\" line", async ({ page }) => {
  await widget(page).locator(".afm-launcher").click();
  expect(await widget(page).locator(".afm-live").count()).toBe(0);
  await expect(widget(page).locator(".afm-face svg.afm-ai-icon")).toBeVisible();
  await expect(widget(page).locator(".afm-head__name")).toHaveText("AI assistant");
  await expect(widget(page).locator(".afm-msg--bot").first()).toContainText("Hi, I'm your AI assistant from Australia Freelance Market! How can I help you today?");
  /* The popular questions are buttons right under the greeting. */
  await expect(widget(page).locator(".afm-chip")).toHaveText(["Find an IT programmer in Sydney", "What does it cost?", "How does an introduction work?"]);
  expect(await widget(page).locator(".afm-head__status").count()).toBe(0);
  await expect(widget(page).locator(".afm-legal")).toHaveText("Your questions are used to improve our agent. AI answers can be wrong. Check the linked pages.");
  expect(await widget(page).locator(".afm-mascot").count()).toBe(0);
});

test("a click or tap outside the chat card closes it, on computers and phones; clicks inside do not", async ({ page }) => {
  await widget(page).locator(".afm-launcher").click();
  const card = widget(page).locator(".afm-panel");
  await expect(card.locator(".afm-head__name")).toBeVisible();
  await card.locator(".afm-head__name").click();
  await card.locator(".afm-compose input").click();
  await expect(card).toBeVisible();
  /* The page beside the card (computers) or above it (phones, where it leaves room for this). */
  const box = await card.boundingBox();
  if (box.x >= 40) await page.mouse.click(box.x / 2, box.y + 40);
  else {
    expect(box.y).toBeGreaterThanOrEqual(40);
    await page.mouse.click(box.x + 10, box.y / 2);
  }
  await expect(card).toBeHidden();
  await widget(page).locator(".afm-launcher").click();
  await expect(card).toBeVisible();
});

test("the site's own CSS does not reach the widget", async ({ page }) => {
  const border = await widget(page).locator(".afm-launcher").evaluate((el) => getComputedStyle(el).borderStyle);
  expect(border).not.toBe("dashed");
  const button = await searchButton(page).evaluate((el) => getComputedStyle(el).borderStyle);
  expect(button).not.toBe("dashed");
});

test("popular question works and shows freelancer cards with the right profile URL", async ({ page, context }) => {
  await widget(page).locator(".afm-launcher").click();
  await widget(page).locator(".afm-chip", { hasText: "Find an IT programmer in Sydney" }).click();
  await waitForAnswer(page);
  const cards = lastBot(page).locator(".afm-fl li");
  await expect(cards.first()).toBeVisible();
  const href = await cards.first().locator(".afm-fl__link").getAttribute("href");
  expect(href).toMatch(new RegExp(`^${SITE}/fl/\\d+$`));
  const [profile] = await Promise.all([context.waitForEvent("page"), cards.first().locator(".afm-fl__link").click()]);
  await profile.waitForLoadState("domcontentloaded");
  expect(profile.url()).toBe(href);
  await profile.close();
});

test("typed question gets an answer with a source link, and ratings are saved", async ({ page }) => {
  const input = await openChat(page);
  await input.fill("How does an introduction work?");
  await input.press("Enter");
  await waitForAnswer(page);
  const source = lastBot(page).locator(".afm-sources a");
  await expect(source).toHaveAttribute("href", new RegExp(`^${SITE}/`));

  const up = page.waitForResponse((r) => r.url().endsWith("/api/feedback") && r.request().postDataJSON().rating === "up");
  await lastBot(page).getByRole("button", { name: "Helpful", exact: true }).click();
  expect((await up).status()).toBe(200);
  const down = page.waitForResponse((r) => r.url().endsWith("/api/feedback") && r.request().postDataJSON().rating === "down");
  await lastBot(page).getByRole("button", { name: "Not helpful" }).click();
  expect((await down).status()).toBe(200);
  await expect(lastBot(page).getByRole("button", { name: "Not helpful" })).toHaveAttribute("aria-pressed", "true");
});

test("inline search bar opens the chat with the question", async ({ page }) => {
  await searchInput(page).fill("What does it cost?");
  await searchButton(page).click();
  await expect(widget(page).locator(".afm-msg--user").last()).toHaveText("What does it cost?");
  await waitForAnswer(page);
  await expect(lastBot(page)).toContainText(/free|fee/i);
});

test("unknown question shows the fallback with the support contact", async ({ page }) => {
  await searchInput(page).fill("Do you have plumbers in Brisbane?");
  await searchInput(page).press("Enter");
  await expect(lastBot(page)).toContainText(/not find|could not|couldn.t/i, { timeout: 45_000 });
  await expect(lastBot(page).locator('a[href^="mailto:"]')).toBeVisible();
});

test("script tags in a question are shown as text, never run", async ({ page }) => {
  let alerted = false;
  page.on("dialog", (d) => {
    alerted = true;
    d.dismiss();
  });
  await searchInput(page).fill("<img src=x onerror=alert(1)><script>alert(2)</script> what does it cost?");
  await searchInput(page).press("Enter");
  await waitForAnswer(page);
  await expect(widget(page).locator(".afm-msg--user").last()).toContainText("<script>");
  expect(await widget(page).locator(".afm-log script, .afm-log img[src='x']").count()).toBe(0);
  expect(alerted).toBe(false);
});

/* Opens the chat with the floating button (straight into the chat) and returns the input. */
async function openChat(page) {
  await widget(page).locator(".afm-launcher").click();
  const input = widget(page).locator(".afm-compose input");
  await expect(input).toBeVisible();
  return input;
}

test("typing dots appear within 300 ms of sending, and the answer streams in word by word", async ({ page }) => {
  const input = await openChat(page);
  await input.fill("What does it cost for clients?");
  /* In-page probe: time from the Enter key to the dots, and every length of the answer text while it arrives. */
  await page.evaluate(() => {
    const root = document.getElementById("afm-widget-host").shadowRoot;
    const probe = (window.__afmProbe = { sent: 0, dots: 0, lengths: [] });
    root.addEventListener("keydown", (e) => e.key === "Enter" && (probe.sent = performance.now()), true);
    new MutationObserver(() => {
      if (!probe.sent) return;
      if (!probe.dots && root.querySelector(".afm-typing")) probe.dots = performance.now();
      const answers = root.querySelectorAll(".afm-msg--bot .afm-md");
      const n = answers.length > 1 ? answers[answers.length - 1].textContent.length : 0;
      if (n && n !== probe.lengths.at(-1)) probe.lengths.push(n);
    }).observe(root, { childList: true, subtree: true, characterData: true });
  });
  await input.press("Enter");
  await expect(widget(page).locator(".afm-head__status")).toHaveText("Typing");
  await waitForAnswer(page);
  await expect(widget(page).locator(".afm-head__status")).toHaveCount(0); /* no "Online now" line once the answer is there */
  const probe = await page.evaluate(() => window.__afmProbe);
  expect(probe.dots, "typing dots shown").toBeGreaterThan(0);
  expect(probe.dots - probe.sent, "ms from Enter to the typing dots").toBeLessThan(300);
  expect(probe.lengths.length, `text lengths seen while streaming: ${probe.lengths.join(", ")}`).toBeGreaterThanOrEqual(3);
  expect(probe.lengths.every((n, i) => i === 0 || n >= probe.lengths[i - 1] * 0.5)).toBe(true);
});

test("a page reload keeps the conversation, and New chat starts a fresh one", async ({ page }) => {
  const input = await openChat(page);
  await input.fill("Find a copywriter in Melbourne");
  await input.press("Enter");
  await waitForAnswer(page);
  await expect(lastBot(page).locator(".afm-fl li").first()).toBeVisible();

  /* Reload: the same chat comes back when the widget is opened again. */
  await page.reload();
  await widget(page).locator(".afm-launcher").click();
  await expect(widget(page).locator(".afm-msg--user")).toHaveText(["Find a copywriter in Melbourne"]);
  await expect(lastBot(page).locator(".afm-fl li").first()).toBeVisible();

  /* New chat: only the greeting and the starter questions are left. */
  await widget(page).getByRole("button", { name: "New chat" }).click();
  await expect(widget(page).locator(".afm-msg--user")).toHaveCount(0);
  await expect(widget(page).locator(".afm-msg--bot")).toHaveCount(1);

  /* …and it stays fresh after another reload. */
  await page.reload();
  await widget(page).locator(".afm-launcher").click();
  await expect(widget(page).locator(".afm-chip").first()).toBeVisible();
  await expect(widget(page).locator(".afm-msg--user")).toHaveCount(0);
});

test("a greeting gets a friendly reply, not the fallback", async ({ page }) => {
  const input = await openChat(page);
  await input.fill("hi");
  await input.press("Enter");
  await waitForAnswer(page);
  await expect(lastBot(page)).not.toContainText(/not find/i);
  await expect(lastBot(page).locator(".afm-fl li")).toHaveCount(0);
});

test("an answer with a numbered and a bullet list streams in and ends exactly as the saved message", async ({ page }) => {
  const input = await openChat(page);
  await input.fill("How do I hire a freelancer here? Give the steps as a numbered list and the main benefits for clients as bullet points.");
  /* In-page probe on the answer being written: the most list items seen at any moment, and the text after each change. */
  await page.evaluate(() => {
    const root = document.getElementById("afm-widget-host").shadowRoot;
    const probe = (window.__afmLists = { maxItems: 0, texts: [] });
    new MutationObserver(() => {
      const answers = root.querySelectorAll(".afm-msg--bot .afm-md");
      if (answers.length < 2) return;
      const md = answers[answers.length - 1];
      probe.maxItems = Math.max(probe.maxItems, md.querySelectorAll("li").length);
      if (md.textContent !== probe.texts.at(-1)) probe.texts.push(md.textContent);
    }).observe(root, { childList: true, subtree: true, characterData: true });
  });
  await input.press("Enter");
  await waitForAnswer(page);

  const answer = lastBot(page).locator(".afm-md");
  const ordered = await answer.locator("ol > li").count();
  const bullets = await answer.locator("ul > li").count();
  expect(ordered, "numbered list items").toBeGreaterThanOrEqual(2);
  expect(bullets, "bullet list items").toBeGreaterThanOrEqual(2);
  const probe = await page.evaluate(() => window.__afmLists);
  expect(probe.texts.length, "the answer arrived in several steps").toBeGreaterThanOrEqual(3);
  /* Nothing that was shown is taken back: every state is the start of the next one, and no list item disappears. */
  probe.texts.forEach((t, i) => i && expect(t.startsWith(probe.texts[i - 1]), `step ${i} continues step ${i - 1}`).toBe(true));
  expect(ordered + bullets, "list items at the end vs. the most seen while streaming").toBe(probe.maxItems);
  const streamedHtml = await answer.innerHTML();
  const streamedText = await answer.textContent();

  /* The saved message, from the API and rendered again after a reload, is the same as what was streamed. */
  const sessionId = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith("afm-chat-session-"))?.[1]);
  const history = await page.request.get(`${API}/api/chat/history?market=au&sessionId=${encodeURIComponent(sessionId)}`);
  const saved = (await history.json()).messages.filter((m) => m.role === "bot").at(-1).text;
  expect(saved.split("\n").filter((l) => /^\s*\d+[.)]\s/.test(l))).toHaveLength(ordered);
  expect(saved.split("\n").filter((l) => /^\s*[-*•]\s/.test(l))).toHaveLength(bullets);
  await page.reload();
  await widget(page).locator(".afm-launcher").click();
  const restored = lastBot(page).locator(".afm-md");
  await expect(restored).toHaveText(streamedText);
  expect(await restored.innerHTML()).toBe(streamedHtml);
});
