import { query } from "./db.js";

const SUPPORT_EMAIL = "info@australiafreelancemarket.com.au";
const SUPPORT_PHONE = "+61-2-5592 7526";
const SUPPORT_HOURS = "Mon to Fri 8am to 6pm";

/* Defaults copied from the client config and the admin design. Stored in fmrc_settings per market. */
export const DEFAULT_SETTINGS = {
  prompt: {
    systemPrompt:
      "You are the friendly assistant for Australia Freelance Market. Help visitors find the right freelancer and understand how the marketplace works.\n\n" +
      "Chat naturally: greet people back, answer small talk briefly, and ask a short question when a request is unclear.\n" +
      "Facts only come from the website. If something is not on the website, say so and offer the support contact. Never guess.\n\n" +
      "Keep answers short: 2 to 4 sentences, or a short list. Use bold for the key fact.\n" +
      "When the visitor describes a job, suggest up to 3 matching freelancers.\n" +
      "Link the page an answer came from.",
    tone: "Friendly and plain",
    answerLength: "Short",
    notFoundMessage:
      "I could **not find that** on this website, so I will not guess.\n\n" +
      "Our team can help:\n" +
      `- [Email support](mailto:${SUPPORT_EMAIL})\n` +
      `- Call **${SUPPORT_PHONE}**, ${SUPPORT_HOURS}`,
    showSources: true,
    suggestFreelancers: true,
  },
  model: {
    model: "gpt-4o-mini",
    temperature: 0.2,
    maxTokens: 400,
    monthlyBudget: 20,
    minSimilarity: 0.25,
  },
  /* USD per 1 million tokens. Edit here when prices or models change. */
  model_prices: {
    "gpt-4o-mini": { input: 0.15, output: 0.6 },
    "gpt-4.1-mini": { input: 0.4, output: 1.6 },
    "gpt-4.1": { input: 2, output: 8 },
    "gpt-4o": { input: 2.5, output: 10 },
    "gpt-5-mini": { input: 0.25, output: 2 },
    "gpt-5-nano": { input: 0.05, output: 0.4 },
    "text-embedding-3-small": { input: 0.02, output: 0 },
  },
  crawl: {
    frequency: "Daily",
    startTime: "02:00",
    timezone: "Australia/Sydney",
    startUrl: "https://www.australiafreelancemarket.com.au",
    includePaths: [
      "/", "/faq", "/tac", "/c/", "/fl/", "/registration", "/imprint", "/references", "/docs", "/news",
      "/free-freelancer-search", "/nobel-prize-winner-reinhard-selten", "/most-efficient-introduction-of-freelancers",
      "/approx-30-cheaper-hourly-rates", "/professional-conduct-of-freelancers-and-clients", "/fast-freelancer-introduction",
      "/no-hourly-rate-negotiations", "/freelancer-review",
      "/nl/", "/ref/", "/dx/", "/d/", "/r/", "/bo/",
    ],
    skipPaths: ["/portrait/", "/worksample/", "/gmp/"],
    leaveOutPersonalData: true,
  },
  widget: {
    brandName: "Australia Freelance Market",
    logo: "",
    assistantName: "Freelance Market assistant",
    coverHeading: "Hi, I'm your Freelance Market assistant",
    coverText: "Ask me about freelancers, fees or how introductions work.",
    greeting: "Hi, welcome! I'm your Freelance Market assistant. How can I help you today?",
    popularQuestions: ["Find an IT programmer in Sydney", "What does it cost?", "How does an introduction work?"],
    starterQuestions: ["Find an IT programmer in Sydney", "What does it cost?", "How does an introduction work?"],
    headerColor: "#8ECFF5",
    buttonColor: "#1B6A96",
    position: "Bottom right",
    floatingIcon: true,
    homepageSearch: true,
    searchPlaceholder: "Ask our AI assistant or search for a freelancer",
    searchPlaceholderShort: "Ask our AI assistant",
    supportEmail: SUPPORT_EMAIL,
    supportPhone: SUPPORT_PHONE,
    supportHours: SUPPORT_HOURS,
  },
};

export async function getSetting(marketId, key) {
  const { rows } = await query("select value from fmrc_settings where market_id = $1 and key = $2", [marketId, key]);
  return { ...DEFAULT_SETTINGS[key], ...(rows[0]?.value ?? {}) };
}

export async function saveSetting(marketId, key, value) {
  await query(
    `insert into fmrc_settings (market_id, key, value, updated_at) values ($1, $2, $3, now())
     on conflict (market_id, key) do update set value = excluded.value, updated_at = now()`,
    [marketId, key, JSON.stringify(value)]
  );
  return getSetting(marketId, key);
}

/* Market by code; cached, markets rarely change. */
const marketCache = new Map();
export async function getMarket(code = "au") {
  if (!marketCache.has(code)) {
    const { rows } = await query("select * from fmrc_markets where code = $1", [code]);
    if (!rows[0]) throw new Error(`Market "${code}" is missing. Run npm run migrate.`);
    marketCache.set(code, rows[0]);
  }
  return marketCache.get(code);
}
