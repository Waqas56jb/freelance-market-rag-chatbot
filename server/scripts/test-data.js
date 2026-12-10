/* Seed and clean-up of TEST data. Everything lives in a separate market "test" (and is marked is_test),
   so it can never show up in real answers or in the admin for the real market. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../src/config.js";
import { typeOf } from "../src/crawler/crawl.js";
import { parseCategory, parsePage, parseProfile } from "../src/crawler/parse.js";
import { embedDocument, upsertDocument } from "../src/crawler/store.js";
import { query } from "../src/db.js";
import { DEFAULT_SETTINGS } from "../src/settings.js";

export const TEST_MARKET = "test";
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tests", "fixtures");
const BASE = config.SITE_URL.replace(/\/$/, "");

/* Saved copies of real pages. */
const PAGES = [
  ["home.html", "/"],
  ["faq-item.html", "/faq/How+does+the+introduction+process+work+exactly"],
  ["benefit.html", "/free-freelancer-search"],
  ["registration.html", "/registration"],
  ["tac.html", "/tac"],
  ["imprint.html", "/imprint"],
  ["category.html", "/c/IT-Programmer"],
  ["category-consultant.html", "/c/Consultant"],
  ["profile-3083.html", "/fl/3083"],
];

/* Made-up freelancers for search tests. Their URLs only exist in the test market. */
export const SEED_PEOPLE = [
  { freelancerId: "990001", name: "Ava", category: "Copywriter", hourlyRate: 45, location: "Fitzroy/Melbourne", focus: "Website copy, blog articles, product descriptions, SEO writing" },
  { freelancerId: "990002", name: "Ben", category: "Accountant", hourlyRate: 70, location: "Brisbane", focus: "Bookkeeping, BAS, Xero and MYOB, payroll for small business" },
  { freelancerId: "990003", name: "Chloe", category: "Graphic Designer", hourlyRate: 60, location: "Surry Hills/Sydney", focus: "Logo design, branding, brochures, social media graphics" },
];

function seedProfilePage(p) {
  const url = `${BASE}/fl/${p.freelancerId}`;
  const rateText = `$${p.hourlyRate}/hr`;
  return {
    url,
    type: "profile",
    title: `${p.name}, ${p.category}`,
    content: [
      `Freelancer profile: ${p.name} (#${p.freelancerId})`,
      `Category: ${p.category}`,
      `Hourly rate: ${rateText}`,
      `Location: ${p.location}`,
      `Main focus: ${p.focus}`,
      `Free introduction: request it on the profile page ${url}`,
    ].join("\n"),
    profile: {
      freelancerId: p.freelancerId,
      name: p.name,
      title: p.category,
      category: p.category,
      hourlyRate: p.hourlyRate,
      rateText,
      location: p.location,
      skills: p.focus.split(/,\s*/).slice(0, 5),
      description: p.focus,
      profileUrl: url,
      photoUrl: null,
    },
  };
}

function fixturePage(file, pathName) {
  const html = fs.readFileSync(path.join(FIXTURES, file), "utf8");
  const url = BASE + pathName;
  const type = typeOf(url);
  if (type === "profile") {
    const parsed = parseProfile(html, url);
    return { url, type, title: parsed.title, content: parsed.content, profile: parsed.profile };
  }
  if (type === "category") {
    const parsed = parseCategory(html, url);
    return { url, type, title: parsed.title, content: parsed.content };
  }
  const parsed = parsePage(html);
  return { url, type, title: parsed.title, content: parsed.content };
}

export async function cleanupTestData({ log = () => {} } = {}) {
  /* Deleting the market removes its documents, chunks, profiles, conversations, messages, feedback and settings (cascade). */
  const m = await query("delete from fmrc_markets where code = any($1) returning id", [[TEST_MARKET, "test-crawl"]]);
  /* Test rows written into real markets (chat evaluation on real data). */
  const c = await query("delete from fmrc_conversations where is_test returning id");
  const d = await query("delete from fmrc_documents where is_test returning id");
  log(`removed test market (${m.rowCount}), ${c.rowCount} test conversations, ${d.rowCount} test documents`);
  return { markets: m.rowCount, conversations: c.rowCount, documents: d.rowCount };
}

export async function seedTestData({ embed = true, log = () => {} } = {}) {
  await cleanupTestData();
  const { rows } = await query(
    "insert into fmrc_markets (code, name, base_url, language) values ($1, 'Test market', $2, 'en') returning id",
    [TEST_MARKET, config.SITE_URL]
  );
  const marketId = rows[0].id;
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await query("insert into fmrc_settings (market_id, key, value) values ($1, $2, $3)", [marketId, key, JSON.stringify(value)]);
  }

  const pages = [...PAGES.map(([file, p]) => fixturePage(file, p)), ...SEED_PEOPLE.map(seedProfilePage)];
  const docIds = [];
  let tokens = 0;
  for (const page of pages) {
    const saved = await upsertDocument(marketId, page, { isTest: true });
    docIds.push(saved.id);
    if (embed) tokens += await embedDocument(saved.id);
  }

  /* Conversations for the admin screens: answered and rated helpful; no answer, rated not helpful; answered without rating; a clarifying question back. */
  const conv = async (question, answer, outcome, rating, device, sources = null) => {
    const c = await query(
      `insert into fmrc_conversations (market_id, session_id, device, first_question, status, message_count, is_test)
       values ($1, $2, $3, $4, $5, 2, true) returning id`,
      [marketId, `seed-${Math.random().toString(36).slice(2, 10)}`, device, question, ["answered", "clarifying"].includes(outcome) ? outcome : "no_answer"]
    );
    const id = c.rows[0].id;
    await query("insert into fmrc_messages (conversation_id, role, content, created_at) values ($1, 'user', $2, now() - interval '2 seconds')", [id, question]);
    const m = await query(
      `insert into fmrc_messages (conversation_id, role, content, answered, outcome, sources, model, prompt_tokens, completion_tokens, cost_usd, latency_ms)
       values ($1, 'assistant', $2, $3, $4, $5, 'gpt-4o-mini', 900, 80, 0.000183, 2100) returning id`,
      [id, answer, outcome === "answered", outcome, sources ? JSON.stringify(sources) : null]
    );
    if (rating) await query("insert into fmrc_feedback (message_id, rating) values ($1, $2)", [m.rows[0].id, rating]);
    return { conversationId: id, messageId: m.rows[0].id };
  };
  const conversations = [
    await conv("What does it cost?", "**Free for clients.** The freelancer pays a one-off introduction fee.", "answered", "up", "Desktop", [{ label: "Free freelancer search", url: `${BASE}/free-freelancer-search` }]),
    await conv("Do you have plumbers in Brisbane?", "I could **not find that** on this website, so I will not guess.", "no_answer", "down", "Mobile"),
    await conv("How does an introduction work?", "It takes **3 short steps**.", "answered", null, "Tablet", [{ label: "How does the introduction process work exactly?", url: `${BASE}/faq/How+does+the+introduction+process+work+exactly` }]),
    await conv("12345", "Could you tell me a bit more? Are you looking for a freelancer?", "clarifying", null, "Mobile"),
  ];

  log(`seeded test market #${marketId}: ${pages.length} pages, ${conversations.length} conversations, ${tokens} embedding tokens`);
  return { marketId, docIds, conversations };
}
