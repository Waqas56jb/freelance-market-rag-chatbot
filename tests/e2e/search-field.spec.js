/* The AI search field that replaces the site's "Enter search term" field in the "Find a freelancer" box.
   test-host.html copies the client's layout (220 px left column; full-width box on phones) with hostile site CSS;
   test-host-wide.html puts the field in a wide container, ?w=<px> sets the container width. */
import fs from "node:fs";
import path from "node:path";
import { API, HOST, IS_REMOTE, WIDE_HOST, expect, searchButton, searchField, searchInput, test, widget } from "./helpers.js";

const LONG = "Ask our AI assistant or search for a freelancer";
const SHORT = "Ask our AI assistant";
const SHOTS = path.resolve(import.meta.dirname, "../reports", IS_REMOTE ? "search-field-production" : "search-field");
const lastBot = (page) => widget(page).locator(".afm-msg--bot").last();
const userMessages = (page) => widget(page).locator(".afm-msg--user");

async function waitForAnswer(page) {
  await expect(lastBot(page).locator(".afm-rate, .afm-sources").first()).toBeVisible({ timeout: 45_000 });
}

/* Size, position and placeholder of the field in #frame (wide page) or the visible one (layout page). */
async function measure(page, selector) {
  return page.evaluate(async (sel) => {
    await document.fonts.ready;
    const host = [...document.querySelectorAll(sel)].find((h) => h.getBoundingClientRect().width > 0);
    const root = host.shadowRoot;
    const input = root.querySelector(".afm-sf__input");
    const button = root.querySelector(".afm-sf__go");
    const [h, i, b] = [host, input, button].map((el) => el.getBoundingClientRect());
    const style = getComputedStyle(input);
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const bs = getComputedStyle(button);
    return {
      hostWidth: h.width, hostHeight: h.height, hostLeft: h.left, hostRight: h.right,
      inputLeft: i.left, inputHeight: i.height, buttonLeft: b.left, buttonRight: b.right, buttonWidth: b.width, buttonHeight: b.height,
      placeholder: input.placeholder,
      placeholderWidth: ctx.measureText(input.placeholder).width,
      room: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      fontSize: style.fontSize, fontFamily: style.fontFamily, inputBorder: `${style.borderTopStyle} ${style.borderTopColor}`, inputBackground: style.backgroundColor,
      buttonText: button.textContent.trim(), buttonBackground: bs.backgroundColor, buttonBorder: bs.borderTopStyle,
      hostTransform: getComputedStyle(host).transform, hostOpacity: getComputedStyle(host).opacity,
    };
  }, selector);
}

function expectFits(m, width) {
  expect(Math.abs(m.hostWidth - width)).toBeLessThanOrEqual(1); /* 100% of the container */
  expect(m.hostHeight).toBe(26);
  expect(m.inputHeight).toBe(26);
  expect(m.inputLeft).toBeGreaterThanOrEqual(m.hostLeft - 0.5);
  expect(m.buttonRight).toBeLessThanOrEqual(m.hostRight + 0.5); /* nothing sticks out */
  expect(m.buttonWidth).toBe(30);
  expect(m.buttonHeight).toBe(26);
  expect(m.buttonText).toBe("»");
  expect(m.pageOverflow).toBeLessThanOrEqual(0); /* no horizontal scrolling */
  expect(m.placeholderWidth).toBeLessThanOrEqual(m.room); /* the whole placeholder is readable, not cut */
}

test.describe("AI search field", () => {
  const WIDTHS = [180, 220, 320, 768, 1200];

  test("fits field widths 180, 220, 320, 768 and 1200 px: no overflow, placeholder readable, button visible", async ({ page }, info) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    const viewport = page.viewportSize().width;
    const results = [];
    /* Widths wider than the screen exist only on desktop; on the phone the field is also tested at full width. */
    for (const width of [...WIDTHS.filter((w) => w <= viewport - 30), "full"]) {
      await page.goto(width === "full" ? WIDE_HOST : `${WIDE_HOST}?w=${width}`);
      await expect(searchButton(page)).toBeVisible();
      const expected = width === "full" ? Math.min(viewport - 30, 1200) : width;
      const m = await measure(page, "#frame .afm-search");
      expectFits(m, expected);
      if (expected < 260) expect(m.placeholder).toBe(SHORT);
      if (expected >= 768) expect(m.placeholder).toBe(LONG);
      results.push(`${width}: field ${Math.round(m.hostWidth)} px, "${m.placeholder}" (${Math.round(m.placeholderWidth)} of ${Math.round(m.room)} px), text ${m.fontSize}`);
      await page.locator("#frame").screenshot({ path: path.join(SHOTS, `${info.project.name}-${width}.png`) });
    }
    info.annotations.push({ type: "widths", description: results.join("; ") });
    console.log(`[${info.project.name}] ${results.join(" | ")}`);
  });

  test("replaces the search field in the 'Find a freelancer' box and looks like the site's field, despite hostile site CSS", async ({ page, isMobile }, info) => {
    await page.goto(HOST);
    const field = searchField(page);
    await expect(field.locator(".afm-sf__go")).toBeVisible();
    /* Desktop and tablet: in the 220 px left column (200 px inside the box). Phone (652 px and less): the full-width box,
       like the client site. */
    const phoneLayout = page.viewportSize().width <= 652;
    const inSidebar = await field.evaluate((el) => Boolean(el.closest("#sidebar")));
    expect(inSidebar).toBe(!phoneLayout);
    const width = phoneLayout ? page.viewportSize().width - 30 - 20 : 200;
    const m = await measure(page, ".afm-search");
    expectFits(m, width);
    expect(m.inputBorder).toBe("solid rgb(204, 204, 204)");
    expect(m.inputBackground).toBe("rgb(255, 255, 255)");
    expect(m.fontFamily).toContain("Work Sans");
    /* 13 px in the 200 px sidebar; 16 px on touch screens from 260 px (iOS does not zoom when the field is tapped). */
    expect(m.fontSize).toBe(width < 260 ? "13px" : isMobile ? "16px" : "14px");
    expect(m.buttonBackground).toBe("rgb(239, 239, 239)");
    expect(m.buttonBorder).toBe("solid"); /* the page makes every button border dashed */
    expect(m.hostTransform).toBe("none"); /* the page rotates [class*=search] */
    expect(m.hostOpacity).toBe("1");
    /* The category list follows right below, as on the site. */
    const gap = await field.evaluate((el) => el.parentElement.querySelector("ul").getBoundingClientRect().top - el.getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThan(5);
    expect(gap).toBeLessThan(30);
    await page.screenshot({ path: path.join(SHOTS, `${info.project.name}-layout.png`) });
  });

  test("a question typed in the field opens the chat and gets an answer with a source", async ({ page }) => {
    await page.goto(HOST);
    await searchInput(page).fill("How does an introduction work?");
    await searchInput(page).press("Enter");
    await expect(widget(page).locator(".afm-panel")).toBeVisible();
    await expect(userMessages(page).last()).toHaveText("How does an introduction work?");
    await waitForAnswer(page);
    await expect(lastBot(page)).toContainText(/introduc/i);
    /* The answer links its source page on the client site. */
    await expect(lastBot(page).locator(".afm-sources a").first()).toHaveAttribute("href", /^https:\/\/www\.australiafreelancemarket\.com\.au\//);
    await expect(searchInput(page)).toHaveValue("");
  });

  test("a skill only ('copywriter') shows freelancer cards", async ({ page }) => {
    await page.goto(HOST);
    await searchInput(page).fill("copywriter");
    await searchButton(page).click();
    await waitForAnswer(page);
    const cards = lastBot(page).locator(".afm-fl li");
    await expect(cards.first()).toBeVisible();
    await expect(lastBot(page)).toContainText(/copywriter/i);
    const href = await cards.first().locator(".afm-fl__link").getAttribute("href");
    expect(href).toMatch(/^https:\/\/www\.australiafreelancemarket\.com\.au\/fl\/\d+$/);
  });

  test("an empty submit just opens the chat", async ({ page }) => {
    await page.goto(HOST);
    await searchButton(page).click();
    await expect(widget(page).locator(".afm-panel")).toBeVisible();
    await expect(widget(page).locator(".afm-compose input")).toBeVisible();
    await expect(userMessages(page)).toHaveCount(0);
    /* Enter in the empty field does the same. */
    await widget(page).locator(".afm-close").click();
    await expect(widget(page).locator(".afm-panel")).toBeHidden();
    await searchInput(page).press("Enter");
    await expect(widget(page).locator(".afm-panel")).toBeVisible();
    await expect(userMessages(page)).toHaveCount(0);
  });

  test("the floating icon still works and shares the conversation with the field", async ({ page }) => {
    await page.goto(HOST);
    await searchInput(page).fill("IT programmer Sydney");
    await searchInput(page).press("Enter");
    await waitForAnswer(page);
    await expect(lastBot(page).locator(".afm-fl li").first()).toBeVisible();

    await widget(page).locator(".afm-close").click();
    await expect(widget(page).locator(".afm-panel")).toBeHidden();
    await widget(page).locator(".afm-launcher").click();
    await expect(widget(page).locator(".afm-panel")).toBeVisible();
    await expect(userMessages(page).filter({ hasText: "IT programmer Sydney" })).toHaveCount(1);

    /* A second question from the field goes into the same chat and the same saved conversation. */
    await widget(page).locator(".afm-close").click();
    await searchInput(page).fill("Any cheaper ones?");
    await searchInput(page).press("Enter");
    await expect(userMessages(page)).toHaveCount(2);
    await waitForAnswer(page);
    const session = await page.evaluate(() => localStorage.getItem("afm-chat-session-au"));
    const history = await (await fetch(`${API}/api/chat/history?market=au&sessionId=${encodeURIComponent(session)}`)).json();
    expect(history.messages.filter((m) => m.role === "user").map((m) => m.text)).toEqual(["IT programmer Sydney", "Any cheaper ones?"]);
  });

  test("keyboard only: Tab to the field, type, Enter", async ({ page }) => {
    await page.goto(HOST);
    await expect(searchButton(page)).toBeVisible();
    const focus = () =>
      page.evaluate(() => {
        const a = document.activeElement;
        if (!a?.classList.contains("afm-search")) return null;
        return a.shadowRoot.activeElement?.className ?? null;
      });
    let found = false;
    for (let i = 0; i < 25 && !found; i++) {
      await page.keyboard.press("Tab");
      found = (await focus()) === "afm-sf__input";
    }
    expect(found).toBe(true);
    /* The » button is the next stop, and back. */
    await page.keyboard.press("Tab");
    expect(await focus()).toBe("afm-sf__go");
    await page.keyboard.press("Shift+Tab");
    expect(await focus()).toBe("afm-sf__input");

    await page.keyboard.type("What does it cost?");
    await page.keyboard.press("Enter");
    await expect(userMessages(page).last()).toHaveText("What does it cost?");
    await waitForAnswer(page);
    await expect(lastBot(page)).toContainText(/free|fee/i);
    /* Escape closes the chat again. */
    await page.keyboard.press("Escape");
    await expect(widget(page).locator(".afm-panel")).toBeHidden();
  });
});
