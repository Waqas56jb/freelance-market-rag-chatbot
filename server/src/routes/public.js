import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { HttpError, handle } from "../middleware/errors.js";
import { chatIpLimit, chatSessionLimit, duplicateGuard, feedbackLimit, publicReadLimit } from "../middleware/limits.js";
import { answerQuestion, conversationMessages } from "../rag/chat.js";
import { getMarket, getSetting } from "../settings.js";

export const MAX_MESSAGE = 1000;

const market = z.string().regex(/^[a-z]{2,8}$/).default("au");
const sessionId = z.string().trim().regex(/^[A-Za-z0-9_-]{8,80}$/, "sessionId must be 8 to 80 letters, digits, - or _");

const chatBody = z.object({
  market,
  sessionId,
  message: z
    .string({ error: "message is required" })
    .max(MAX_MESSAGE, `message must be at most ${MAX_MESSAGE} characters`)
    .refine((s) => s.trim().length >= 1, "message must not be empty"),
});

const feedbackBody = z.object({
  messageId: z.string().uuid(),
  rating: z.enum(["up", "down"]),
});

/* Only fields the widget shows. Nothing secret lives in the widget settings. */
const PUBLIC_WIDGET_FIELDS = [
  "brandName", "logo", "assistantName", "coverHeading", "coverText", "greeting", "popularQuestions", "starterQuestions",
  "headerColor", "buttonColor", "position", "floatingIcon", "homepageSearch", "searchPlaceholder", "searchPlaceholderShort", "supportEmail", "supportPhone", "supportHours",
];

export function publicRoutes() {
  const r = Router();

  r.get("/health", handle(async (req, res) => {
    let db = "ok";
    try {
      await query("select 1");
    } catch {
      db = "down";
    }
    res.status(db === "ok" ? 200 : 503).json({ status: db === "ok" ? "ok" : "degraded", db, uptimeSeconds: Math.round(process.uptime()) });
  }));

  r.get("/api/widget-config", publicReadLimit, handle(async (req, res) => {
    const code = market.parse(req.query.market);
    const m = await getMarket(code).catch(() => {
      throw new HttpError(404, "Unknown market.");
    });
    const widget = await getSetting(m.id, "widget");
    const out = Object.fromEntries(PUBLIC_WIDGET_FIELDS.map((k) => [k, widget[k]]));
    /* Browsers keep it 60 s; a CDN in front (Vercel) only 20 s, so a saved change reaches new visitors quickly. */
    res.set({ "Cache-Control": "public, max-age=60", "CDN-Cache-Control": "public, max-age=20" }).json({ market: m.code, ...out });
  }));

  r.post("/api/chat", chatIpLimit, chatSessionLimit, duplicateGuard, handle(async (req, res) => {
    const body = chatBody.parse(req.body ?? {});
    await getMarket(body.market).catch(() => {
      throw new HttpError(404, "Unknown market.");
    });
    const reply = await answerQuestion({
      marketCode: body.market,
      sessionId: body.sessionId,
      message: body.message,
      userAgent: req.get("user-agent") ?? "",
    });
    res.json({
      messageId: reply.messageId,
      text: reply.text,
      ...(reply.people ? { people: reply.people } : {}),
      ...(reply.source ? { source: reply.source } : {}),
      outcome: reply.outcome,
    });
  }));

  /* Same as /api/chat, answered as Server-Sent Events: "token" {t} while the text is written, "reset" {} when the text so far
     is replaced, "status" {state}, then "done" with the final text, cards and source (or "error"). */
  r.post("/api/chat/stream", chatIpLimit, chatSessionLimit, duplicateGuard, handle(async (req, res) => {
    const body = chatBody.parse(req.body ?? {});
    await getMarket(body.market).catch(() => {
      throw new HttpError(404, "Unknown market.");
    });
    res.status(200).set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    });
    res.flushHeaders();
    const send = (event, data) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    send("start", {});
    try {
      const reply = await answerQuestion({
        marketCode: body.market,
        sessionId: body.sessionId,
        message: body.message,
        userAgent: req.get("user-agent") ?? "",
        onEvent: send,
      });
      send("done", {
        messageId: reply.messageId,
        text: reply.text,
        ...(reply.people ? { people: reply.people } : {}),
        ...(reply.source ? { source: reply.source } : {}),
        outcome: reply.outcome,
      });
    } catch (err) {
      console.error("[chat/stream]", err.message);
      send("error", { message: "Sorry, something went wrong while answering. Please try again." });
    }
    res.end();
  }));

  /* The visitor's current conversation (active within 24 hours), so a page reload shows it again. */
  r.get("/api/chat/history", publicReadLimit, handle(async (req, res) => {
    const q = z.object({ market, sessionId }).parse(req.query ?? {});
    const m = await getMarket(q.market).catch(() => {
      throw new HttpError(404, "Unknown market.");
    });
    res.set("Cache-Control", "no-store").json({ messages: await conversationMessages(m.id, q.sessionId) });
  }));

  r.post("/api/feedback", feedbackLimit, handle(async (req, res) => {
    const body = feedbackBody.parse(req.body ?? {});
    const { rows } = await query("select id from fmrc_messages where id = $1 and role = 'assistant'", [body.messageId]);
    if (!rows[0]) throw new HttpError(404, "Answer not found.");
    await query(
      `insert into fmrc_feedback (message_id, rating) values ($1, $2)
       on conflict (message_id) do update set rating = excluded.rating, reviewed = false, reviewed_at = null, created_at = now()`,
      [body.messageId, body.rating]
    );
    res.json({ ok: true, messageId: body.messageId, rating: body.rating });
  }));

  return r;
}
