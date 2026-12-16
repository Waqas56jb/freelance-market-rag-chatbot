/* OpenRouter readiness: the chat runs against a mock OpenAI-compatible server that uses OpenRouter's URL format
   (<host>/api/v1), an OpenRouter key format and an OpenRouter model name ("openai/gpt-4o-mini"). Only LLM_BASE_URL,
   LLM_API_KEY and LLM_MODEL are changed, as they would be on the server. Checks: the model id and key reach the
   provider, tool calls work, and tokens and cost are saved. Embeddings also go to the mock, so no real AI call is made.
   Data lives in the seeded "test" market and is removed afterwards. */
import http from "node:http";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MOCK_KEY = "sk-or-v1-mock-0000000000000000000000000000000000000000000000000000";
const MODEL = "openai/gpt-4o-mini";
const calls = [];
let sendCost = true;
/* When set, the mock refuses like OpenRouter does when money runs out: { path: "chat" | "embeddings", status, message }. */
let refuse = null;
let server;
let mod;

/* Server-sent events, the way OpenAI-compatible providers stream. */
function stream(res, chunks) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const c of chunks) res.write(`data: ${JSON.stringify({ id: "gen-mock", object: "chat.completion.chunk", model: MODEL, ...c })}\n\n`);
  res.end("data: [DONE]\n\n");
}

const ANSWER = JSON.stringify({
  outcome: "answer",
  people: [],
  source: null,
  answer: "Clients rate freelancers with **1 to 5 stars** after a job.",
  more_label: "See all",
});

function handleChat(body, res) {
  const usage = (prompt, completion, cost) => ({ choices: [], usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion, ...(sendCost ? { cost } : {}) } });
  if (!body.messages.some((m) => m.role === "tool")) {
    /* Round 1: the model asks for a search. */
    return stream(res, [
      { choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "search_knowledge", arguments: "" } }] } }] },
      { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{"query":"star rating"}' } }] } }] },
      { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] },
      usage(1200, 20, 0.00019),
    ]);
  }
  /* Round 2: the answer, streamed in pieces. */
  const pieces = ANSWER.match(/.{1,12}/gs);
  return stream(res, [
    ...pieces.map((p) => ({ choices: [{ index: 0, delta: { content: p } }] })),
    { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
    usage(1500, 60, 0.000262),
  ]);
}

/* A fixed pseudo-random unit vector per text, so searches are repeatable. */
function vector(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const v = Array.from({ length: 1536 }, () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 2 ** 32) - 0.5);
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : {};
      calls.push({ path: req.url, auth: req.headers.authorization, body });
      if (refuse && req.url === `/api/v1/${refuse.path === "chat" ? "chat/completions" : "embeddings"}`) {
        res.writeHead(refuse.status, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: { code: refuse.status, message: refuse.message } }));
      }
      if (req.url === "/api/v1/chat/completions") return handleChat(body, res);
      if (req.url === "/api/v1/embeddings") {
        const input = [].concat(body.input);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ object: "list", data: input.map((t, index) => ({ object: "embedding", index, embedding: vector(t) })), model: body.model, usage: { prompt_tokens: 50, total_tokens: 50, ...(sendCost ? { cost: 0.000005 } : {}) } }));
      }
      if (req.url === "/api/v1/models") {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ data: [{ id: MODEL, object: "model" }] }));
      }
      res.writeHead(404).end();
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  /* The switch: only these three (plus embeddings to the mock, so the test needs no real AI). Set before the app loads. */
  Object.assign(process.env, { LLM_BASE_URL: base, LLM_API_KEY: MOCK_KEY, LLM_MODEL: MODEL, EMBEDDING_BASE_URL: base, EMBEDDING_API_KEY: MOCK_KEY });
  mod = {
    ...(await import("../../src/rag/chat.js")),
    ...(await import("../../src/db.js")),
    ...(await import("../../src/llm.js")),
    config: (await import("../../src/config.js")).config,
    ...(await import("../../src/routes/admin/shared.js")),
    app: (await import("../../src/app.js")).createApp(),
    data: await import("../../scripts/test-data.js"),
  };
  await mod.data.seedTestData();
});

afterAll(async () => {
  await mod?.data.cleanupTestData();
  await mod?.pool.end();
  await new Promise((r) => server?.close(r));
});

async function savedMessage(id) {
  const { rows } = await mod.query("select model, prompt_tokens, completion_tokens, cost_usd::float as cost, outcome, content from fmrc_messages where id = $1", [id]);
  return rows[0];
}

describe("OpenRouter: switched by LLM_BASE_URL, LLM_API_KEY and LLM_MODEL only", () => {
  it("sends the OpenRouter model id and key, runs a tool round, and saves tokens and OpenRouter's billed cost", async () => {
    calls.length = 0;
    sendCost = true;
    const reply = await mod.answerQuestion({ marketCode: "test", sessionId: `openrouter-mock-${Date.now()}`, message: "How does the star rating work?", isTest: true });
    const chat = calls.filter((c) => c.path === "/api/v1/chat/completions");
    expect(chat).toHaveLength(2);
    for (const c of chat) {
      expect(c.body.model).toBe(MODEL);
      expect(c.auth).toBe(`Bearer ${MOCK_KEY}`);
      expect(c.body.stream).toBe(true);
    }
    expect(calls.some((c) => c.path === "/api/v1/embeddings")).toBe(true); /* the search tool ran */
    expect(reply.outcome).toBe("answered");
    expect(reply.text).toContain("1 to 5 stars");
    const row = await savedMessage(reply.messageId);
    expect(row.model).toBe(MODEL);
    expect(row.prompt_tokens).toBe(2700); /* both rounds */
    expect(row.completion_tokens).toBe(80);
    /* OpenRouter's own bill: usage.cost of both rounds (0.000190 + 0.000262) + of the search embedding (0.000005). */
    expect(row.cost).toBeCloseTo(0.000457, 6);
  });

  it("without usage.cost from the provider, the cost comes from the price table", async () => {
    sendCost = false;
    const reply = await mod.answerQuestion({ marketCode: "test", sessionId: `openrouter-mock-nocost-${Date.now()}`, message: "How does the star rating work?", isTest: true });
    const row = await savedMessage(reply.messageId);
    expect(row.prompt_tokens).toBe(2700);
    expect(row.completion_tokens).toBe(80);
    /* gpt-4o-mini: $0.15 / $0.60 per million tokens: 2700 × 0.15 + 80 × 0.6 = 453 micro-dollars, + 1 for the embedding
       (50 tokens at $0.02 per million, from the price table too). */
    expect(row.cost).toBeCloseTo(0.000454, 6);
  });

  it("writes the model the way the provider needs it", () => {
    const prices = { "gpt-4o-mini": {}, "gpt-4.1-mini": {} };
    const before = mod.config.LLM_MODEL;
    try {
      mod.config.LLM_MODEL = "openai/gpt-4o-mini";
      expect(mod.chatModelId("gpt-4o-mini", prices)).toBe("openai/gpt-4o-mini");
      expect(mod.chatModelId("gpt-4.1-mini", prices)).toBe("openai/gpt-4.1-mini"); /* the model picked in the admin */
      expect(mod.chatModelId(undefined, prices)).toBe("openai/gpt-4o-mini");
      mod.config.LLM_MODEL = "anthropic/claude-3.5-haiku"; /* not in the price list: used as written */
      expect(mod.chatModelId("gpt-4o-mini", prices)).toBe("anthropic/claude-3.5-haiku");
      mod.config.LLM_MODEL = "gpt-4o-mini"; /* OpenAI style */
      expect(mod.chatModelId("gpt-4.1-mini", prices)).toBe("gpt-4.1-mini");
      const url = mod.config.LLM_BASE_URL;
      mod.config.LLM_BASE_URL = "https://openrouter.ai/api/v1"; /* OpenRouter needs the prefix even if LLM_MODEL has none */
      expect(mod.isOpenRouter()).toBe(true);
      expect(mod.chatModelId("gpt-4.1-mini", prices)).toBe("openai/gpt-4.1-mini");
      mod.config.LLM_BASE_URL = url;
    } finally {
      mod.config.LLM_MODEL = before;
    }
  });
});

describe("OpenRouter refuses because the key's daily limit or the credit is used up", () => {
  const SHORT_BREAK = "The assistant is taking a short break. Please try again later, or contact our team by e-mail or phone.";
  let token;
  const admin = async () => {
    if (!token) token = (await request(mod.app).post("/api/admin/login").send({ email: mod.config.ADMIN_EMAIL, password: mod.config.ADMIN_PASSWORD })).body.token;
    return (await request(mod.app).get("/api/admin/me?market=test").set("Authorization", `Bearer ${token}`)).body;
  };
  const marketId = async () => (await mod.query("select id from fmrc_markets where code = 'test'")).rows[0].id;

  it("402 (credit used up) on the chat: the visitor gets the short-break message, never an error, and the admin shows a warning", async () => {
    sendCost = true;
    refuse = { path: "chat", status: 402, message: "Insufficient credits. Add more using https://openrouter.ai/settings/credits" };
    try {
      /* Through the streaming route, as the widget calls it. */
      const res = await request(mod.app)
        .post("/api/chat/stream")
        .send({ market: "test", sessionId: `openrouter-refused-${Date.now()}`, message: "How does the star rating work?" })
        .buffer(true)
        .parse((r, cb) => {
          let s = "";
          r.on("data", (d) => (s += d));
          r.on("end", () => cb(null, s));
        });
      expect(res.status).toBe(200);
      expect(res.body).not.toContain("event: error");
      const done = JSON.parse(res.body.split("event: done\ndata: ")[1].split("\n")[0]);
      expect(done.outcome).toBe("limited");
      expect(done.text).toBe(SHORT_BREAK);
      expect(res.body).not.toMatch(/insufficient|credits|402/i); /* the provider's text never reaches the visitor */
      const saved = (await mod.query("select outcome, content, cost_usd::float as cost from fmrc_messages where id = $1", [done.messageId])).rows[0];
      expect(saved).toEqual({ outcome: "limited", content: SHORT_BREAK, cost: 0 });
    } finally {
      refuse = null;
    }
    const status = await mod.providerStatus(await marketId());
    expect(status.level).toBe("refused");
    expect(status.status).toBe(402);
    expect(Date.now() - new Date(status.refusedAt).getTime()).toBeLessThan(60_000);
    /* Every admin page reads /me: the warning is there. */
    const me = await admin();
    expect(me.provider).toMatchObject({ level: "refused", status: 402, provider: "The AI provider" }); /* "OpenRouter" on openrouter.ai */
  });

  it("the next answer that works clears the warning", async () => {
    const reply = await mod.answerQuestion({ marketCode: "test", sessionId: `openrouter-ok-again-${Date.now()}`, message: "How does the star rating work?", isTest: true });
    expect(reply.outcome).toBe("answered");
    expect((await mod.providerStatus(await marketId())).level).toBe("ok");
    expect((await admin()).provider).toEqual({ level: "ok" });
  });

  it("403 'Key limit exceeded' during the search (embeddings): the same short-break message", async () => {
    refuse = { path: "embeddings", status: 403, message: "Key limit exceeded (daily limit). Manage it using https://openrouter.ai/settings/keys" };
    try {
      const reply = await mod.answerQuestion({ marketCode: "test", sessionId: `openrouter-keylimit-${Date.now()}`, message: "How does the star rating work?", isTest: true });
      expect(reply.outcome).toBe("limited");
      expect(reply.text).toBe(SHORT_BREAK);
      expect(calls.at(-1).path).toBe("/api/v1/embeddings"); /* refused at the search, after the first model round */
    } finally {
      refuse = null;
    }
    expect((await mod.providerStatus(await marketId())).level).toBe("refused");
    await mod.answerQuestion({ marketCode: "test", sessionId: `openrouter-ok-again2-${Date.now()}`, message: "How does the star rating work?", isTest: true });
    expect((await mod.providerStatus(await marketId())).level).toBe("ok");
  });

  it("only money refusals count: a plain rate limit or a server error is not treated as used-up credit", () => {
    const e = (status, message, code) => Object.assign(new Error(message), { status, code });
    expect(mod.isProviderRefusal(e(402, "Insufficient credits"))).toBe(true);
    expect(mod.isProviderRefusal(e(403, "Key limit exceeded (daily limit)"))).toBe(true);
    expect(mod.isProviderRefusal(e(429, "You exceeded your current quota", "insufficient_quota"))).toBe(true); /* OpenAI */
    expect(mod.isProviderRefusal(e(429, "Rate limit exceeded: free-models-per-min"))).toBe(false);
    expect(mod.isProviderRefusal(e(403, "Your input was flagged by moderation"))).toBe(false);
    expect(mod.isProviderRefusal(e(500, "Internal error"))).toBe(false);
    expect(mod.isProviderRefusal(new Error("socket hang up"))).toBe(false);
  });
});
