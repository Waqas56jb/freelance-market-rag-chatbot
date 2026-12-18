/* The conversational agent. The model reads the message and the conversation, and decides whether to answer directly
   (greetings, small talk), ask a clarifying question, or call tools (knowledge search, freelancer search, categories).
   The final answer is streamed token by token; cards and the source link are added when the text is complete.
   Facts come only from tool results; links, cards and sources are checked against those results before they are sent. */
import { config } from "../config.js";
import { query } from "../db.js";
import { costUsd } from "../lib/cost.js";
import { chatClient, chatModelId, isOpenRouter, isProviderRefusal } from "../llm.js";
import { getMarket, getSetting, saveSetting } from "../settings.js";
import { createAnswerStream, prepare, renderAnswer } from "./answerText.js";
import { asksPrivateData, isInjection, linkLabel } from "./privacy.js";
import { buildSystemPrompt, REPLY_FORMAT } from "./prompt.js";
import { abroadPlace, categoriesInMessage } from "./intent.js";

/* Words of a message about hiring someone or about the marketplace itself (not "the capital of France"). */
const ABOUT_HIRING =
  /\b(need|want|looking|find|hire|hiring|freelanc\w*|developers?|designers?|writers?|programmers?|translators?|experts?|someone|anyone|operate|available|sites?|website|marketplace|branch|office|work|jobs?|suche|brauche|cherche|busco|chahiye)\b/i;
import { categoryList, runTool, sisterSiteEvidence, TOOL_DEFINITIONS } from "./tools.js";

const HISTORY_MESSAGES = 20;
const MAX_ROUNDS = 4;
/* A session with no activity for this long starts a new conversation. */
export const SESSION_GAP_HOURS = 24;

export const MESSAGES = {
  refuse: "I can only help with questions about **Australia Freelance Market**: finding freelancers, fees, introductions and registration. What would you like to know?",
  privateData:
    "I can't share personal details such as a freelancer's age, gender, phone number or e-mail. You can contact any freelancer through the **free introduction** on their profile page.",
  budget: "The assistant is taking a short break. Please try again later, or contact our team by e-mail or phone.",
};

/* clarify: the assistant asked the visitor a question back; counted on its own, not as "no answer". */
const OUTCOMES = { answer: "answered", clarify: "clarifying", fallback: "no_answer", off_topic: "refused", refuse: "refused" };

/* Name of the chat provider, for the admin warning. */
const providerName = () =>
  isOpenRouter() ? "OpenRouter" : new URL(config.LLM_BASE_URL).hostname === "api.openai.com" ? "OpenAI" : "The AI provider";

export async function monthSpendUsd(marketId) {
  const { rows } = await query(
    `select coalesce(sum(m.cost_usd), 0)::float as usd from fmrc_messages m
     join fmrc_conversations c on c.id = m.conversation_id
     where c.market_id = $1 and m.created_at >= date_trunc('month', now())`,
    [marketId]
  );
  return rows[0].usd;
}

const toCard = (p) => ({
  name: p.name,
  rate: p.rate_text || "Rate on request",
  meta: [p.category, p.location].filter(Boolean).join(", "),
  tags: (p.skills ?? []).slice(0, 3),
  url: p.profile_url,
  photo: p.photo_url || null,
});

function device(userAgent = "") {
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(userAgent)) return "Tablet";
  if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(userAgent)) return "Mobile";
  return "Desktop";
}

/* The visitor's current conversation: same session, active within the last 24 hours. */
export async function currentConversation(marketId, sessionId) {
  const { rows } = await query(
    `select id from fmrc_conversations where market_id = $1 and session_id = $2
       and last_message_at > now() - interval '${SESSION_GAP_HOURS} hours' order by last_message_at desc limit 1`,
    [marketId, sessionId]
  );
  return rows[0]?.id ?? null;
}

async function getConversation(marketId, sessionId, userAgent, firstQuestion, isTest) {
  const id = await currentConversation(marketId, sessionId);
  if (id) return id;
  const ins = await query(
    "insert into fmrc_conversations (market_id, session_id, device, first_question, status, is_test) values ($1, $2, $3, $4, 'no_answer', $5) returning id",
    [marketId, sessionId, device(userAgent), firstQuestion.slice(0, 500), isTest]
  );
  return ins.rows[0].id;
}

/* The last 20 messages, oldest first. Cards shown earlier are described so follow-ups ("cheaper one?") can use them. */
async function history(conversationId) {
  const { rows } = await query(
    "select role, content, people from fmrc_messages where conversation_id = $1 order by created_at desc limit $2",
    [conversationId, HISTORY_MESSAGES]
  );
  return rows.reverse().map((m) => {
    let content = m.content.slice(0, 2000);
    if (m.role === "assistant" && Array.isArray(m.people) && m.people.length) {
      content += `\n[Cards shown: ${m.people.map((p) => `${p.name} (${p.meta}, ${p.rate})`).join("; ")}]`;
    }
    return { role: m.role, content };
  });
}

/* Messages for the history API: what the widget needs to show the conversation again. */
export async function conversationMessages(marketId, sessionId) {
  const id = await currentConversation(marketId, sessionId);
  if (!id) return [];
  const { rows } = await query(
    `select m.id, m.role, m.content, m.people, m.sources, f.rating from fmrc_messages m
     left join fmrc_feedback f on f.message_id = m.id
     where m.conversation_id = $1 order by m.created_at desc limit 60`,
    [id]
  );
  return rows.reverse().map((m) =>
    m.role === "user"
      ? { role: "user", text: m.content }
      : {
          role: "bot",
          messageId: m.id,
          text: m.content,
          ...(Array.isArray(m.people) && m.people.length ? { people: m.people } : {}),
          ...(Array.isArray(m.sources) && m.sources[0] ? { source: [m.sources[0].label, m.sources[0].url] } : {}),
          ...(m.rating ? { rating: m.rating } : {}),
        }
  );
}

/* The final reply is JSON {outcome, people, source, answer}; "answer" comes last.
   Returns the answer text decoded as far as it has arrived (an escape cut in half waits for the next token). */
const ESCAPES = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", '"': '"', "\\": "\\", "/": "/" };
export function answerSoFar(raw) {
  const start = /"answer"\s*:\s*"/.exec(raw);
  if (!start) return "";
  let out = "";
  for (let i = start.index + start[0].length; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') return out;
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) return out;
    if (next === "u") {
      const hex = raw.slice(i + 2, i + 6);
      if (hex.length < 4) return out;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
      continue;
    }
    out += ESCAPES[next] ?? next;
    i++;
  }
  return out;
}

export function parseReply(raw) {
  try {
    const reply = JSON.parse(raw);
    return reply && typeof reply === "object" && !Array.isArray(reply) ? reply : null;
  } catch {
    return null;
  }
}

/* Urdu written in Latin letters: two or more common Urdu words. */
const ROMAN_URDU = /\b(kya|kia|hai|hain|hy|mujhe|mujhay|chahiye|chahye|mein|main|ke liye|kay liye|kaise|kaisay|kitna|kitne|kitni|aap|ap|yeh|ye|nahi|nahin|karna|karta|karti|kaun|kon|kahan|theek|shukriya|bhai|acha|achha|batao|bataein|koi|sakta|sakti|wala|wali)\b/gi;
export const isRomanUrdu = (text) => !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text) && new Set((String(text).toLowerCase().match(ROMAN_URDU) ?? [])).size >= 2;

/* Outcome and card ids of a reply that is still arriving (they come before "answer"). */
export function replyHead(raw) {
  const outcome = /"outcome"\s*:\s*"([a-z_]+)"/.exec(raw)?.[1];
  let people = [];
  const list = /"people"\s*:\s*(\[[^\]]*\])/.exec(raw)?.[1];
  try {
    if (list) people = JSON.parse(list);
  } catch {
    /* not complete yet */
  }
  return { outcome, people };
}

/* Questions that name another country: web sites in the answer must come from the website's own text. */
const ABROAD_WORDS = /\b(germany|france|brazil|usa|uk|india|pakistan|canada|europe)\b/i;

/* "See all on the website:" in the answer's language: the model's own words for it, or a known translation. */
const MORE_LABELS = [
  [(q) => isRomanUrdu(q), "Website par sab dekhein:"],
  [(q) => /[\u0600-\u06ff]/.test(q), "ویب سائٹ پر سب دیکھیں:"],
  [(q) => /[\u4e00-\u9fff]/.test(q), "在网站上查看全部："],
  [(q) => /\b(ich|sie|suche|einen|eine|und|ist|haben|gibt)\b/i.test(q), "Alle auf der Website ansehen:"],
  [(q) => /\b(je|vous|cherche|une|est|pour|avec)\b/i.test(q), "Tout voir sur le site :"],
  [(q) => /\b(busco|usted|una|para|hay|donde)\b/i.test(q), "Ver todos en el sitio web:"],
];
/* The model's label, unless it is missing, or English under an answer in another language: then the fixed translation
   for the answer's language (the model sometimes leaves the label in English, e.g. under a Roman Urdu answer). */
export function moreLabel(modelLabel, question, answer = "") {
  const label = String(modelLabel ?? "").replace(/[[\]()*<>`#_|]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  const sample = answer || question;
  const translated = isEnglish(sample) ? null : MORE_LABELS.find(([test]) => test(sample))?.[1];
  if (label && !(translated && /^see all on the website\s*:?$/i.test(label))) return /[:：]$/.test(label) ? label : `${label}:`;
  return translated ?? "See all on the website:";
}

/* Cards show at most 3 people: one line linking the category pages the search found, biggest first. */
export function categoryLinksLine(categoryPages, label = "See all on the website:") {
  if (!categoryPages?.size) return "";
  const links = [...categoryPages.entries()]
    .sort((a, b) => b[1].found - a[1].found)
    .slice(0, 4)
    .map(([url, c]) => `[${linkLabel(c.category)}](${url})`);
  return `${label} ${links.join(" · ")}`;
}

/* A question written in English: Latin letters only, not Roman Urdu, and more common English words than common German,
   French or Spanish ones. */
const OTHER_WORDS = new Set(("ich sie du wir er es der die das den dem ein eine einen und ist sind haben habe gibt suche nicht was wie wo wer für mit auch " +
  "je tu vous nous le la les un une des et est sont pour avec pas que qui où cherche " +
  "yo usted el los las una y es son para con por que busco hay donde").split(" "));
const ENGLISH_WORDS = new Set(("a an the is are am do does did you your we i me my it this that what how who where when why which can could would " +
  "have has need want find looking for of to in on with and or not no any some there here please hi hello thanks").split(" "));
export function isEnglish(text) {
  const s = String(text ?? "");
  if (/[^\u0000-\u024f\s\p{P}\p{S}\d]/u.test(s) || /[äöüß]/i.test(s) || isRomanUrdu(s)) return false;
  const words = s.toLowerCase().split(/[^\p{L}']+/u);
  const english = words.filter((w) => ENGLISH_WORDS.has(w)).length;
  return english > 0 && english > words.filter((w) => OTHER_WORDS.has(w)).length;
}

/* One model round, streamed. The raw reply so far goes to onRaw after every piece; tool calls are collected. */
async function streamRound({ model, messages, settings, allowTools, onRaw }) {
  const stream = await chatClient.chat.completions.create({
    model,
    messages,
    temperature: Number(settings.temperature ?? 0.2),
    max_tokens: Math.max(300, Number(settings.maxTokens ?? 400) + 60),
    stream: true,
    stream_options: { include_usage: true },
    response_format: REPLY_FORMAT,
    ...(allowTools ? { tools: TOOL_DEFINITIONS, tool_choice: "auto", parallel_tool_calls: true } : {}),
  });
  let full = "";
  const calls = [];
  let usage = {};
  for await (const chunk of stream) {
    if (chunk.usage) usage = chunk.usage;
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;
    if (delta.content) {
      full += delta.content;
      onRaw?.(full);
    }
    for (const tc of delta.tool_calls ?? []) {
      const call = (calls[tc.index] ??= { id: "", name: "", args: "" });
      if (tc.id) call.id = tc.id;
      if (tc.function?.name) call.name += tc.function.name;
      if (tc.function?.arguments) call.args += tc.function.arguments;
    }
  }
  return { full, calls: calls.filter(Boolean), usage };
}

/* Answers one visitor message.
   options.onEvent(type, data): "token" {t}, "reset" {} (text shown so far is dropped), "status" {state}.
   options.dryRun: nothing is saved (admin "Try it"); options.promptOverride: unsaved prompt settings to test.
   Returns the widget shape plus messageId, outcome and timings. */
export async function answerQuestion({ marketCode = "au", sessionId, message, userAgent = "", dryRun = false, promptOverride = null, isTest = false, onEvent = null }) {
  const started = Date.now();
  let firstTokenMs = null;
  const market = await getMarket(marketCode);
  const [promptSettings, modelSettings, prices, widget, categories, providerState] = await Promise.all([
    getSetting(market.id, "prompt"),
    getSetting(market.id, "model"),
    getSetting(market.id, "model_prices"),
    getSetting(market.id, "widget"),
    categoryList(market.id),
    getSetting(market.id, "provider_status"),
  ]);
  const prompt = promptOverride ? { ...promptSettings, ...promptOverride } : promptSettings;
  const question = message.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim();

  const conversationId = dryRun ? null : await getConversation(market.id, sessionId, userAgent, question, isTest);
  const past = conversationId ? await history(conversationId) : [];
  const emit = (type, data = {}) => onEvent?.(type, data);
  const token = (t) => {
    if (firstTokenMs === null) firstTokenMs = Date.now() - started;
    emit("token", { t });
  };

  const finish = async (reply, outcome, usage = {}) => {
    const latency = Date.now() - started;
    if (dryRun) return { ...reply, outcome, latencyMs: latency, firstTokenMs, toolCalls: usage.toolCalls ?? [] };
    const user = await query("insert into fmrc_messages (conversation_id, role, content) values ($1, 'user', $2) returning id", [conversationId, question]);
    const bot = await query(
      `insert into fmrc_messages (conversation_id, role, content, answered, outcome, sources, people, model, prompt_tokens, completion_tokens,
         cost_usd, latency_ms, first_token_ms, tool_calls)
       values ($1, 'assistant', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
      [
        conversationId, reply.text, outcome === "answered", outcome,
        reply.source ? JSON.stringify([{ label: reply.source[0], url: reply.source[1] }]) : null,
        reply.people ? JSON.stringify(reply.people) : null,
        usage.model ?? null, usage.promptTokens ?? 0, usage.completionTokens ?? 0, usage.cost ?? 0, latency, firstTokenMs,
        usage.toolCalls?.length ? JSON.stringify(usage.toolCalls) : null,
      ]
    );
    await query(
      `update fmrc_conversations set message_count = message_count + 2, last_message_at = now(),
         status = case when $2 then 'answered' when $3 and status = 'no_answer' then 'clarifying' else status end where id = $1`,
      [conversationId, outcome === "answered", outcome === "clarifying"]
    );
    return { messageId: bot.rows[0].id, userMessageId: user.rows[0].id, ...reply, outcome, latencyMs: latency, firstTokenMs };
  };

  /* Fixed answers that need no model call. */
  const fixed = (text, outcome) => {
    token(text);
    return finish({ text }, outcome);
  };
  if (isInjection(question)) return fixed(MESSAGES.refuse, "refused");
  if (asksPrivateData(question)) return fixed(MESSAGES.privateData, "refused");
  if (!dryRun && (await monthSpendUsd(market.id)) >= Number(modelSettings.monthlyBudget)) return fixed(MESSAGES.budget, "limited");
  /* The AI provider refused for money (OpenRouter key's daily limit or the account's credit used up): the visitor gets
     the short-break message instead of an error, and the admin shows a warning until an answer works again. */
  const refused = async (err) => {
    if (!isProviderRefusal(err)) throw err;
    await saveSetting(market.id, "provider_status", { refusedAt: new Date().toISOString(), status: err.status ?? null, provider: providerName() }).catch(() => {});
    return fixed(MESSAGES.budget, "limited");
  };

  const model = chatModelId(modelSettings.model, prices);
  const messages = [
    {
      role: "system",
      content: buildSystemPrompt(prompt, {
        brandName: widget.brandName,
        assistantName: widget.assistantName,
        siteUrl: market.base_url,
        categories: categories.map((c) => c.name),
        supportEmail: widget.supportEmail,
        supportPhone: widget.supportPhone,
        supportHours: widget.supportHours,
        notFoundMessage: prompt.notFoundMessage,
      }),
    },
    ...past,
    { role: "user", content: question },
  ];

  const ctx = { marketId: market.id, question, registry: { k: 0, f: 0, pages: new Map(), people: new Map(), links: new Set() }, usage: { embedTokens: 0 } };
  /* A country abroad in the message: what this website itself says about Freelance Market there is looked up first,
     so the reply can name a real sister site (and never an invented one). */
  const place = (ABOUT_HIRING.test(question) || categoriesInMessage(question, categories.map((c) => c.name)).length) && abroadPlace(question);
  if (place) {
    let evidence;
    try {
      evidence = await sisterSiteEvidence(place, ctx);
    } catch (err) {
      return refused(err);
    }
    messages.push({
      role: "system",
      content:
        `The visitor's message names a place outside Australia (${place}). This marketplace lists freelancers in Australia only. ` +
        (evidence.length
          ? `What this website says about Freelance Market there (cite the id in "source" if you use it): ${JSON.stringify(evidence)}. ` +
            "If it names a Freelance Market site for that country, mention it in one sentence with the web address exactly as written. "
          : "This website does not mention a Freelance Market site there: do not suggest one. ") +
        "If the visitor wants freelancers there, say kindly that this site covers Australia and offer Australian freelancers instead, without cards.",
    });
  }
  const toolCalls = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let providerCost = 0; /* null once a round comes without usage.cost */
  let full = "";

  /* The answer text is built by renderAnswer while it streams and at the end, so the saved message always starts with
     what the visitor already saw (see answerText.js). */
  const allowedUrls = () => [
    ...[...ctx.registry.pages.values()].map((p) => p.url),
    ...[...ctx.registry.people.values()].map((p) => p.url),
    ...ctx.registry.links,
    `mailto:${widget.supportEmail}`,
  ];
  const aboutAbroad = () => Boolean(place) || Boolean(ctx.registry.abroad) || ABROAD_WORDS.test(question);
  /* An English fallback uses the owner's "not found" text word for word, plus one line on what the assistant can do.
     Other languages keep the model's translation of it. */
  const englishFallback = `${prompt.notFoundMessage.trim()}\n\nI can help you **find freelancers** in Australia and answer questions about how ${widget.brandName || "the marketplace"} works.`;
  const usesFixedFallback = (kind) => kind === "fallback" && isEnglish(question);
  /* Cards: only for an answer, when suggestions are on, never for a place abroad; at most 3, no one twice. */
  const cardsFor = (kind, ids) =>
    kind === "answer" && prompt.suggestFreelancers && !ctx.registry.abroad
      ? (Array.isArray(ids) ? ids : [])
          .map((id) => ctx.registry.people.get(String(id).trim()))
          .filter(Boolean)
          .filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i)
          .slice(0, 3)
          .map(toCard)
      : [];
  const textRules = (cards) => {
    const urls = allowedUrls();
    return prepare({
      allowedUrls: urls,
      supportEmail: widget.supportEmail,
      supportPhone: widget.supportPhone,
      /* The owner's own "not found" text may name other contacts: they are kept. */
      allowEmails: prompt.notFoundMessage.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [],
      allowPhones: prompt.notFoundMessage.match(/\+?\d[\d\s().-]{7,}\d/g) ?? [],
      cards: cards.length ? cards : null,
      sitesText: aboutAbroad() ? [ctx.registry.evidenceText ?? "", ...urls, widget.supportEmail ?? ""].join(" ") : null,
    });
  };
  const live = createAnswerStream({ onToken: token, onReset: () => emit("reset") });
  /* Outcome and cards come before "answer" in the reply, so they are known while the answer streams. */
  const onRaw = (raw) => {
    if (!/"answer"\s*:\s*"/.test(raw)) return;
    const head = replyHead(raw);
    const kind = OUTCOMES[head.outcome] ? head.outcome : "answer";
    const fixedText = usesFixedFallback(kind);
    live.update(renderAnswer(fixedText ? englishFallback : answerSoFar(raw), textRules(cardsFor(kind, head.people)), fixedText));
  };

  try {
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      const res = await streamRound({ model, messages, settings: modelSettings, allowTools: round < MAX_ROUNDS, onRaw });
      promptTokens += res.usage.prompt_tokens ?? 0;
      completionTokens += res.usage.completion_tokens ?? 0;
      /* OpenRouter reports what it billed for the call (usage.cost, USD); that is used when every round has it. */
      providerCost = typeof res.usage.cost === "number" && providerCost !== null ? providerCost + res.usage.cost : null;
      if (!res.calls.length) {
        full = res.full;
        break;
      }
      /* Text written before a tool call is dropped; the answer comes after the results. */
      live.clear();
      emit("status", { state: "searching" });
      messages.push({
        role: "assistant",
        content: res.full || null,
        tool_calls: res.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args || "{}" } })),
      });
      const results = await Promise.all(
        res.calls.map(async (c) => {
          let args = {};
          try {
            args = JSON.parse(c.args || "{}");
          } catch {
            /* bad JSON from the model: run with no arguments */
          }
          const out = await runTool(c.name, args, ctx).catch((err) => {
            if (isProviderRefusal(err)) throw err; /* no credit for the search either: the short-break message */
            return { error: `tool failed: ${err.message}` };
          });
          toolCalls.push({ name: c.name, args, results: out.results?.length ?? out.freelancers?.length ?? out.categories?.length ?? 0, total: out.total });
          return { role: "tool", tool_call_id: c.id, content: JSON.stringify(out) };
        })
      );
      messages.push(...results);
      /* Tool results are English; this keeps the reply in the visitor's language. */
      messages.push({
        role: "system",
        content: isRomanUrdu(question)
          ? `Reminder: the visitor writes Roman Urdu (Urdu in Latin letters): ${JSON.stringify(question.slice(0, 300))}. Write "answer" in Roman Urdu.`
          : isEnglish(question)
            ? `Reminder: the visitor writes English: ${JSON.stringify(question.slice(0, 300))}. Write "answer" in English.`
            : `Reminder: the visitor's last message was ${JSON.stringify(question.slice(0, 300))}. Write "answer" in exactly the language and script of that message.`,
      });
    }
  } catch (err) {
    live.clear();
    return refused(err);
  }
  /* An answer worked: a warning about an earlier refusal is cleared. */
  if (providerState.refusedAt) await saveSetting(market.id, "provider_status", {}).catch(() => {});

  /* The provider's own bill when it sends one (OpenRouter does, OpenAI does not), else the price table. */
  const chatCost = providerCost !== null ? Math.round(providerCost * 1_000_000) / 1_000_000 : costUsd(prices, model, promptTokens, completionTokens).usd;
  const embedCost = typeof ctx.usage.embedCost === "number" ? ctx.usage.embedCost : costUsd(prices, "text-embedding-3-small", ctx.usage.embedTokens).usd;
  const meta = { model, promptTokens, completionTokens, cost: Math.round((chatCost + embedCost) * 1_000_000) / 1_000_000, toolCalls };

  const marker = parseReply(full) ?? { ...replyHead(full), answer: answerSoFar(full) };
  if (process.env.RAG_DEBUG) console.error(JSON.stringify({ question, full, marker, toolCalls }, null, 1));
  const kind = OUTCOMES[marker.outcome] ? marker.outcome : "answer";
  const outcome = OUTCOMES[kind];
  let cards = cardsFor(kind, marker.people);
  let rules = textRules(cards);
  let source = usesFixedFallback(kind) ? englishFallback : String(marker.answer ?? "");
  let text = renderAnswer(source, rules, true);
  if (!text && cards.length) {
    /* Every line repeated a card: keep the lines rather than show nothing. */
    rules = textRules([]);
    text = renderAnswer(source, rules, true);
  }
  if (!text) {
    source = prompt.notFoundMessage;
    text = renderAnswer(source, rules, true);
  }
  /* Added at the end: the support contact for a fallback that lacks it; the category pages under the cards. */
  const extra = [];
  if (kind === "fallback" && !text.includes(widget.supportEmail) && !text.replace(/\D/g, "").includes(String(widget.supportPhone).replace(/\D/g, ""))) {
    extra.push(prompt.notFoundMessage.split("\n").filter((l) => /mailto:|^\s*-\s|team can help/i.test(l)).join("\n"));
  }
  if (cards.length && !/\/c\//.test(text)) {
    const line = categoryLinksLine(ctx.registry.categoryPages, moreLabel(marker.more_label, question, text));
    if (line) extra.push(line);
  }
  if (extra.length) text = renderAnswer(`${source}\n\n${extra.join("\n\n")}`, rules, true);
  /* The rest of the answer is sent; the shown text now equals the saved one. */
  live.show(text);

  const reply = { text };
  if (cards.length) reply.people = cards;
  const page = marker.source ? ctx.registry.pages.get(String(marker.source).trim()) : null;
  if (kind === "answer" && prompt.showSources && page) reply.source = [page.title, page.url];
  return finish(reply, outcome, meta);
}
