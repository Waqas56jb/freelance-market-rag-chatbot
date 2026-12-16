import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../../config.js";
import { query } from "../../db.js";
import { TZ, fmtTokens, fmtUsd, lastDays } from "../../lib/format.js";
import { chatClient, chatModelId } from "../../llm.js";
import { HttpError, handle } from "../../middleware/errors.js";
import { MAX_MESSAGE } from "../public.js";
import { answerQuestion, monthSpendUsd } from "../../rag/chat.js";
import { DEFAULT_SETTINGS, getSetting, saveSetting } from "../../settings.js";
import { budgetStatus, live, providerStatus } from "./shared.js";
import { providerName } from "./reports.js";

const TONES = ["Friendly and plain", "Professional", "Short and direct"];
const LENGTHS = ["Short", "Medium"];
const POSITIONS = ["Bottom right", "Bottom left"];

const promptBody = z.object({
  systemPrompt: z.string().trim().min(20).max(6000),
  tone: z.enum(TONES),
  answerLength: z.enum(LENGTHS),
  notFoundMessage: z.string().trim().min(10).max(1500),
  showSources: z.boolean(),
  suggestFreelancers: z.boolean(),
});

const modelBody = z.object({
  model: z.string().trim().min(2).max(100),
  temperature: z.coerce.number().min(0).max(1.5),
  maxTokens: z.coerce.number().int().min(100).max(2000),
  monthlyBudget: z.coerce.number().min(0).max(100_000),
  minSimilarity: z.coerce.number().min(0.1).max(0.9).optional(),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "use a colour like #1B6A96");
const line = (max) => z.string().trim().max(max);
const questions = z.array(z.string().trim().min(2).max(120)).min(1).max(6);
const widgetBody = z.object({
  brandName: line(80).min(2).optional(),
  logo: z.union([z.literal(""), z.string().url().max(500)]).optional(),
  assistantName: line(80).min(2),
  coverHeading: line(120).min(2),
  coverText: line(300),
  greeting: line(400).min(2),
  popularQuestions: questions,
  starterQuestions: questions.optional(),
  headerColor: hex,
  buttonColor: hex,
  position: z.enum(POSITIONS),
  floatingIcon: z.boolean(),
  homepageSearch: z.boolean(),
  searchPlaceholder: line(120).min(2).optional(),
  searchPlaceholderShort: line(60).min(2).optional(),
  supportEmail: z.string().email().optional(),
  supportPhone: line(40).optional(),
  supportHours: line(80).optional(),
});

const maskKey = (key) => (key ? `${key.slice(0, 3)}••••••••••••${key.slice(-4)}` : "");

/* Chat models we know prices for. The provider's own list is checked once in a while. */
let modelCache = { at: 0, ids: null, connected: false };
async function availableModels(prices) {
  const priced = Object.keys(prices).filter((m) => !m.startsWith("text-embedding"));
  if (Date.now() - modelCache.at > 10 * 60_000 && !config.isTest) {
    try {
      const list = await chatClient.models.list();
      const ids = new Set();
      for await (const m of list) ids.add(m.id);
      modelCache = { at: Date.now(), ids, connected: true };
    } catch {
      modelCache = { at: Date.now(), ids: null, connected: false };
    }
  }
  const models = modelCache.ids ? priced.filter((m) => modelCache.ids.has(m) || modelCache.ids.has(`openai/${m}`)) : priced;
  return { models: models.length ? models : priced, connected: config.isTest ? true : modelCache.connected };
}

function embedCode(req, market) {
  const base = config.PUBLIC_URL ?? `${req.protocol}://${req.get("host")}`;
  return `<script src="${base.replace(/\/$/, "")}/widget.js" data-market="${market.code}" async></script>`;
}
const SEARCH_CODE = `<div class="afm-search"></div>`;

export function settingsRoutes() {
  const r = Router();

  /* ---------- Prompt ---------- */
  r.get("/prompt", handle(async (req, res) => {
    res.json({ ...(await getSetting(req.market.id, "prompt")), tones: TONES, answerLengths: LENGTHS });
  }));

  r.put("/prompt", handle(async (req, res) => {
    const body = promptBody.parse(req.body ?? {});
    res.json({ ...(await saveSetting(req.market.id, "prompt", body)), tones: TONES, answerLengths: LENGTHS });
  }));

  /* Answers a question with the (unsaved) settings from the form. Nothing is saved. */
  r.post("/prompt/test", handle(async (req, res) => {
    const body = z
      .object({ question: z.string().max(MAX_MESSAGE).refine((s) => s.trim().length > 0, "question must not be empty"), settings: promptBody.partial().optional() })
      .parse(req.body ?? {});
    const reply = await answerQuestion({
      marketCode: req.market.code,
      sessionId: `admin-test-${crypto.randomUUID()}`,
      message: body.question,
      dryRun: true,
      promptOverride: body.settings ?? null,
    });
    res.json({
      title: {
        answered: "Reply with these settings.",
        clarifying: "The assistant asks a question back.",
        no_answer: "No answer found on the site.",
      }[reply.outcome] ?? "The assistant declined.",
      text: reply.text,
      ...(reply.people ? { people: reply.people } : {}),
      ...(reply.source ? { source: reply.source } : {}),
      outcome: reply.outcome,
      latencyMs: reply.latencyMs,
    });
  }));

  /* ---------- Model and cost ---------- */
  r.get("/model", handle(async (req, res) => {
    const [stored, prices] = await Promise.all([getSetting(req.market.id, "model"), getSetting(req.market.id, "model_prices")]);
    const { budgetAlert: _unused, ...settings } = stored;
    const { models, connected } = await availableModels(prices);
    res.json({ ...settings, models, connected, provider: providerName(), activeModel: chatModelId(settings.model, prices), apiKeyMasked: maskKey(config.llmKey) });
  }));

  r.get("/model/list", handle(async (req, res) => {
    const prices = await getSetting(req.market.id, "model_prices");
    const { models, connected } = await availableModels(prices);
    res.json({ connected, provider: providerName(), models: models.map((id) => ({ id, inputPerMillion: prices[id].input, outputPerMillion: prices[id].output })) });
  }));

  r.put("/model", handle(async (req, res) => {
    const body = modelBody.parse(req.body ?? {});
    const prices = await getSetting(req.market.id, "model_prices");
    const model = body.model.replace(/^openai\//, "");
    if (!prices[model] || model.startsWith("text-embedding")) throw new HttpError(400, `Unknown model "${body.model}". Pick one from the list.`);
    const current = await getSetting(req.market.id, "model");
    /* budgetAlert (an e-mail switch that never sent anything) is no longer stored. */
    const { budgetAlert: _unused, ...kept } = { ...current, ...body };
    const saved = await saveSetting(req.market.id, "model", { ...kept, model, minSimilarity: body.minSimilarity ?? current.minSimilarity ?? DEFAULT_SETTINGS.model.minSimilarity });
    const { models, connected } = await availableModels(prices);
    res.json({ ...saved, models, connected, provider: providerName(), activeModel: chatModelId(saved.model, prices), apiKeyMasked: maskKey(config.llmKey) });
  }));

  r.get("/model/usage", handle(async (req, res) => {
    const id = req.market.id;
    const month = `m.created_at >= date_trunc('month', now() at time zone '${TZ}') at time zone '${TZ}'`;
    const base = `from fmrc_messages m join fmrc_conversations c on c.id = m.conversation_id where c.market_id = $1${live("c")}`;
    const [settings, spend, totals, daily, byModel] = await Promise.all([
      getSetting(id, "model"),
      monthSpendUsd(id),
      query(
        `select coalesce(sum(m.prompt_tokens + m.completion_tokens), 0)::bigint as tokens, count(distinct m.conversation_id)::int as conversations,
                coalesce(sum(m.cost_usd), 0)::float as usd ${base} and ${month}`,
        [id]
      ),
      query(`select to_char(m.created_at at time zone '${TZ}', 'YYYY-MM-DD') as day, sum(m.cost_usd)::float as usd ${base} and m.created_at >= now() - interval '15 days' group by 1`, [id]),
      query(
        `select m.model, count(distinct m.conversation_id)::int as conversations, sum(m.prompt_tokens + m.completion_tokens)::bigint as tokens, sum(m.cost_usd)::float as usd
         ${base} and ${month} and m.model is not null group by 1 order by 4 desc`,
        [id]
      ),
    ]);
    const t = totals.rows[0];
    const days = lastDays(14);
    const byDay = Object.fromEntries(daily.rows.map((x) => [x.day, x.usd]));
    res.json({
      stats: [
        { label: "Cost this month", value: fmtUsd(spend), note: `Budget limit ${fmtUsd(settings.monthlyBudget)}` },
        { label: "Cost per conversation", value: t.conversations ? fmtUsd(t.usd / t.conversations) : "–", note: "Average this month" },
        { label: "Tokens used", value: fmtTokens(t.tokens), note: "This month" },
      ],
      daily: { labels: days.map((x) => x.label), values: days.map((x) => Number((byDay[x.key] ?? 0).toFixed(4))) },
      usage: byModel.rows.map((u) => ({ model: u.model, conversations: u.conversations, tokens: fmtTokens(u.tokens), cost: fmtUsd(u.usd) })),
      budget: await budgetStatus(id),
      provider: await providerStatus(id),
    });
  }));

  /* ---------- Widget ---------- */
  r.get("/widget", handle(async (req, res) => {
    res.json({ ...(await getSetting(req.market.id, "widget")), positions: POSITIONS, embedCode: embedCode(req, req.market), searchCode: SEARCH_CODE });
  }));

  r.put("/widget", handle(async (req, res) => {
    const body = widgetBody.parse(req.body ?? {});
    const current = await getSetting(req.market.id, "widget");
    const saved = await saveSetting(req.market.id, "widget", { ...current, ...body, starterQuestions: body.starterQuestions ?? body.popularQuestions });
    res.json({ ...saved, positions: POSITIONS, embedCode: embedCode(req, req.market), searchCode: SEARCH_CODE });
  }));

  return r;
}
