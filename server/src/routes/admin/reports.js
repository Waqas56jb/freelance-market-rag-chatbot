import { Router } from "express";
import { z } from "zod";
import { config } from "../../config.js";
import { isCrawlRunning } from "../../crawler/crawl.js";
import { query } from "../../db.js";
import { TZ, dayKey, fmtDateTime, fmtDay, fmtHourRange, fmtRelative, fmtUsd, lastDays, pct } from "../../lib/format.js";
import { HttpError, handle } from "../../middleware/errors.js";
import { nextRunLabel } from "../../scheduler.js";
import { getSetting } from "../../settings.js";
import { RESULT_KEY, RESULT_LABEL, intId, live, pageQuery, pathOnly, rangeQuery, rangeSql, uuid } from "./shared.js";

export const providerName = () => {
  const host = new URL(config.LLM_BASE_URL).host;
  if (host.includes("openrouter")) return "OpenRouter";
  if (host.includes("openai")) return "OpenAI";
  return host;
};

const RATING_SQL = `coalesce((select case when bool_or(f.rating = 'down') then 'Not helpful' when bool_or(f.rating = 'up') then 'Helpful' end
   from fmrc_feedback f join fmrc_messages fm on fm.id = f.message_id where fm.conversation_id = c.id), 'No rating')`;

const conversationFilters = z.object({
  q: z.string().trim().max(200).optional(),
  result: z.enum(["Answered", "Clarifying", "No answer"]).optional().or(z.literal("").transform(() => undefined)),
  rating: z.enum(["Helpful", "Not helpful", "No rating"]).optional().or(z.literal("").transform(() => undefined)),
  ...rangeQuery,
  ...pageQuery,
});

const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/* Shared by the list and the CSV export. */
async function listConversations(marketId, f, { all = false } = {}) {
  const params = [marketId];
  const where = [];
  if (f.q) {
    params.push(`%${likeEscape(f.q)}%`);
    where.push(`exists (select 1 from fmrc_messages um where um.conversation_id = c.id and um.role = 'user' and um.content ilike $${params.length})`);
  }
  if (f.result) {
    params.push(RESULT_KEY[f.result]);
    where.push(`c.status = $${params.length}`);
  }
  const range = rangeSql("c.started_at", f, params, "All time");
  let ratingFilter = "";
  if (f.rating) {
    params.push(f.rating);
    ratingFilter = `where rating = $${params.length}`;
  }
  const limit = all ? 10_000 : f.pageSize;
  const offset = all ? 0 : (f.page - 1) * f.pageSize;
  const { rows } = await query(
    `with conv as (
       select c.id, c.started_at, c.first_question, c.message_count, c.status, c.device, ${RATING_SQL} as rating
       from fmrc_conversations c
       where c.market_id = $1 and c.message_count > 0 and ${range}${live("c")} ${where.length ? "and " + where.join(" and ") : ""}
     )
     select *, count(*) over ()::int as total from conv ${ratingFilter}
     order by started_at desc limit ${limit} offset ${offset}`,
    params
  );
  return {
    total: rows[0]?.total ?? 0,
    items: rows.map((c) => ({
      id: c.id,
      time: fmtDateTime(c.started_at),
      startedAt: c.started_at,
      question: c.first_question ?? "",
      messages: c.message_count,
      result: RESULT_LABEL[c.status] ?? c.status,
      rating: c.rating,
      device: c.device,
    })),
  };
}

/* Cells that start with = + - @ are prefixed so spreadsheet apps do not run them as formulas. */
const csvCell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

/* User message just before an assistant message. */
const QUESTION_BEFORE = (alias) => `(select um.content from fmrc_messages um where um.conversation_id = ${alias}.conversation_id
  and um.role = 'user' and um.created_at <= ${alias}.created_at order by um.created_at desc limit 1)`;

async function unhelpfulList(marketId) {
  const { rows } = await query(
    `select f.id, f.created_at, m.content as answer, ${QUESTION_BEFORE("m")} as question
     from fmrc_feedback f join fmrc_messages m on m.id = f.message_id join fmrc_conversations c on c.id = m.conversation_id
     where c.market_id = $1 and f.rating = 'down' and not f.reviewed${live("c")}
     order by f.created_at desc limit 200`,
    [marketId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    question: r.question ?? "",
    answer: r.answer.length > 160 ? `${r.answer.slice(0, 157)}…` : r.answer,
    date: fmtDay(r.created_at),
  }));
}

export function reportRoutes() {
  const r = Router();

  /* ---------- Dashboard ---------- */
  r.get("/dashboard", handle(async (req, res) => {
    const id = req.market.id;
    const [conv, outcomes, ratings, cost, daily, docs, lastRun, crawl] = await Promise.all([
      query(`select count(*)::int as n from fmrc_conversations c where c.market_id = $1 and c.message_count > 0 and c.started_at >= now() - interval '14 days'${live("c")}`, [id]),
      query(
        `select count(*) filter (where m.outcome = 'answered')::int as answered, count(*) filter (where m.outcome = 'no_answer')::int as no_answer,
                count(*) filter (where m.outcome = 'clarifying')::int as clarifying
         from fmrc_messages m join fmrc_conversations c on c.id = m.conversation_id
         where c.market_id = $1 and m.role = 'assistant' and m.created_at >= now() - interval '14 days'${live("c")}`,
        [id]
      ),
      query(
        `select count(*) filter (where f.rating = 'up')::int as up, count(*)::int as total
         from fmrc_feedback f join fmrc_messages m on m.id = f.message_id join fmrc_conversations c on c.id = m.conversation_id
         where c.market_id = $1 and f.created_at >= now() - interval '14 days'${live("c")}`,
        [id]
      ),
      query(
        `select coalesce(sum(m.cost_usd), 0)::float as usd from fmrc_messages m join fmrc_conversations c on c.id = m.conversation_id
         where c.market_id = $1 and m.created_at >= date_trunc('month', now() at time zone '${TZ}') at time zone '${TZ}'${live("c")}`,
        [id]
      ),
      query(
        `select to_char(c.started_at at time zone '${TZ}', 'YYYY-MM-DD') as day, count(*)::int as n from fmrc_conversations c
         where c.market_id = $1 and c.message_count > 0 and c.started_at >= now() - interval '15 days'${live("c")} group by 1`,
        [id]
      ),
      query(
        `select count(*) filter (where d.status in ('synced', 'changed'))::int as indexed, count(*) filter (where d.status = 'changed')::int as changed
         from fmrc_documents d where d.market_id = $1${live("d")}`,
        [id]
      ),
      query("select started_at, finished_at, status from fmrc_crawl_runs where market_id = $1 and status <> 'running' order by started_at desc limit 1", [id]),
      getSetting(id, "crawl"),
    ]);

    const o = outcomes.rows[0];
    const asked = o.answered + o.no_answer;
    const rt = ratings.rows[0];
    const days = lastDays(14);
    const byDay = Object.fromEntries(daily.rows.map((x) => [x.day, x.n]));
    const d = docs.rows[0];
    const run = lastRun.rows[0];

    let status = "Up to date";
    if (await isCrawlRunning(req.market.id)) status = "Crawl running";
    else if (run?.status === "failed") status = "Last crawl failed";
    else if (d.changed > 0) status = `${d.changed} pages waiting`;
    else if (!run) status = "Not crawled yet";

    res.json({
      stats: [
        { label: "Conversations", value: String(conv.rows[0].n), note: "Last 14 days" },
        /* Clarifying questions are neither answered nor unanswered: they are left out of the percentage and shown in the note. */
        {
          label: "Questions answered",
          value: pct(o.answered, asked),
          note: `${o.no_answer} had no answer on the site${o.clarifying ? ` · ${o.clarifying} clarifying question${o.clarifying === 1 ? "" : "s"}` : ""}`,
        },
        { label: "Rated helpful", value: pct(rt.up, rt.total), note: `${rt.up} of ${rt.total} ratings` },
        { label: "AI cost", value: fmtUsd(cost.rows[0].usd), note: `This month, via ${providerName()}` },
      ],
      daily: { labels: days.map((x) => x.label), values: days.map((x) => byDay[x.key] ?? 0) },
      knowledge: {
        status,
        facts: [
          { label: "Pages indexed", value: String(d.indexed) },
          { label: "Last crawl", value: run ? fmtRelative(run.finished_at ?? run.started_at) : "Never" },
          { label: "Next crawl", value: nextRunLabel(crawl) },
        ],
      },
    });
  }));

  /* ---------- Conversations ---------- */
  r.get("/conversations", handle(async (req, res) => {
    const f = conversationFilters.parse(req.query);
    const { items, total } = await listConversations(req.market.id, f);
    res.json({ items, total, page: f.page, pageSize: f.pageSize });
  }));

  r.get("/conversations/export.csv", handle(async (req, res) => {
    const f = conversationFilters.parse(req.query);
    const { items } = await listConversations(req.market.id, f, { all: true });
    const header = ["Time", "First question", "Messages", "Result", "Rating", "Device"];
    const lines = [header, ...items.map((c) => [c.time, c.question, c.messages, c.result, c.rating, c.device])].map((row) => row.map(csvCell).join(","));
    res
      .set("Content-Type", "text/csv; charset=utf-8")
      .set("Content-Disposition", `attachment; filename="conversations-${dayKey(new Date())}.csv"`)
      .send("﻿" + lines.join("\r\n"));
  }));

  r.get("/conversations/:id", handle(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const conv = await query(
      `select c.id, c.started_at, c.first_question, c.message_count, c.status, c.device, ${RATING_SQL} as rating
       from fmrc_conversations c where c.id = $1 and c.market_id = $2`,
      [id, req.market.id]
    );
    if (!conv.rows[0]) throw new HttpError(404, "Conversation not found.");
    const { rows } = await query(
      `select m.id, m.role, m.content, m.outcome, m.sources, m.people, m.created_at, f.rating
       from fmrc_messages m left join fmrc_feedback f on f.message_id = m.id
       where m.conversation_id = $1 order by m.created_at, m.role desc`,
      [id]
    );
    const c = conv.rows[0];
    res.json({
      conversation: { id: c.id, time: fmtDateTime(c.started_at), question: c.first_question, messages: c.message_count, result: RESULT_LABEL[c.status], rating: c.rating, device: c.device },
      messages: rows.map((m) => ({
        id: m.id,
        role: m.role === "assistant" ? "bot" : "user",
        text: m.content,
        time: fmtDateTime(m.created_at),
        ...(m.outcome ? { outcome: m.outcome } : {}),
        ...(m.sources?.[0] ? { source: pathOnly(m.sources[0].url), sourceUrl: m.sources[0].url, sourceLabel: m.sources[0].label } : {}),
        ...(m.people ? { people: m.people } : {}),
        ...(m.rating ? { rating: m.rating === "up" ? "Helpful" : "Not helpful" } : {}),
      })),
    });
  }));

  /* ---------- Analytics ---------- */
  r.get("/analytics", handle(async (req, res) => {
    const f = z.object(rangeQuery).parse(req.query);
    const id = req.market.id;
    const params = [id];
    const range = rangeSql("m.created_at", f, params);
    const convParams = [id];
    const convRange = rangeSql("c.started_at", f, convParams);
    const base = `from fmrc_messages m join fmrc_conversations c on c.id = m.conversation_id where c.market_id = $1 and ${range}${live("c")}`;
    const [avg, busiest, suggested, topics, unanswered] = await Promise.all([
      query(`select coalesce(avg(c.message_count), 0)::float as avg, count(*)::int as n from fmrc_conversations c where c.market_id = $1 and c.message_count > 0 and ${convRange}${live("c")}`, convParams),
      query(`select extract(hour from m.created_at at time zone '${TZ}')::int as hour, count(*)::int as n ${base} and m.role = 'user' group by 1 order by 2 desc limit 1`, params),
      query(`select count(*)::int as n ${base} and m.role = 'assistant' and m.people is not null`, params),
      query(
        `select topic, count(*)::int as count from (
           select coalesce(m.sources->0->>'label', case when m.people is not null then 'Finding a freelancer' end) as topic
           ${base} and m.role = 'assistant' and m.outcome = 'answered'
         ) t where topic is not null group by 1 order by 2 desc, 1 limit 7`,
        params
      ),
      query(
        `select lower(trim(q.question)) as key, min(q.question) as question, count(*)::int as count
         from (select ${QUESTION_BEFORE("m")} as question ${base} and m.role = 'assistant' and m.outcome = 'no_answer') q
         where q.question is not null group by 1 order by 3 desc, 2 limit 10`,
        params
      ),
    ]);
    const hour = busiest.rows[0];
    res.json({
      stats: [
        { label: "Messages per conversation", value: avg.rows[0].n ? avg.rows[0].avg.toFixed(1) : "–", note: "Average" },
        { label: "Busiest time", value: hour ? fmtHourRange(hour.hour) : "–", note: "Sydney time" },
        { label: "Freelancers suggested", value: String(suggested.rows[0].n), note: "Answers with freelancer cards" },
      ],
      topQuestions: topics.rows.map((t) => ({ topic: t.topic, count: t.count })),
      unansweredQuestions: unanswered.rows.map((u) => ({ question: u.question, count: u.count })),
    });
  }));

  /* ---------- Feedback ---------- */
  r.get("/feedback", handle(async (req, res) => {
    const { rows } = await query(
      `select count(*) filter (where f.rating = 'up')::int as helpful, count(*) filter (where f.rating = 'down')::int as not_helpful
       from fmrc_feedback f join fmrc_messages m on m.id = f.message_id join fmrc_conversations c on c.id = m.conversation_id
       where c.market_id = $1 and f.created_at >= now() - interval '14 days'${live("c")}`,
      [req.market.id]
    );
    res.json({ summary: { helpful: rows[0].helpful, notHelpful: rows[0].not_helpful }, unhelpful: await unhelpfulList(req.market.id) });
  }));

  r.patch("/feedback/:id", handle(async (req, res) => {
    const id = intId.parse(req.params.id);
    const body = z.object({ reviewed: z.boolean().default(true) }).parse(req.body ?? {});
    const { rowCount } = await query(
      `update fmrc_feedback f set reviewed = $2, reviewed_at = case when $2 then now() end
       from fmrc_messages m join fmrc_conversations c on c.id = m.conversation_id
       where f.id = $1 and m.id = f.message_id and c.market_id = $3`,
      [id, body.reviewed, req.market.id]
    );
    if (!rowCount) throw new HttpError(404, "Feedback not found.");
    res.json({ ok: true, unhelpful: await unhelpfulList(req.market.id) });
  }));

  return r;
}
