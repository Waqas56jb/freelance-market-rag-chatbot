import { Router } from "express";
import { z } from "zod";
import { isCrawlRunning, runCrawl, syncOne } from "../../crawler/crawl.js";
import { startCrawlJob, syncCrawlSchedule, usesCrawlJob } from "../../lib/gcp.js";
import { embedDocument } from "../../crawler/store.js";
import { query } from "../../db.js";
import { fmtDuration, fmtRelative } from "../../lib/format.js";
import { isOnHost, normalizeUrl } from "../../lib/urls.js";
import { HttpError, handle } from "../../middleware/errors.js";
import { startScheduler } from "../../scheduler.js";
import { getSetting, saveSetting } from "../../settings.js";
import { config } from "../../config.js";
import { STATUS_KEY, STATUS_LABEL, TYPE_KEY, TYPE_LABEL, intId, live, pageQuery, pathOnly } from "./shared.js";

const PAGE_TYPES = Object.values(TYPE_LABEL);
const FREQUENCIES = ["Daily", "Weekly", "Manual only"];
const START_TIMES = ["00:00", "01:00", "02:00", "03:00", "04:00", "05:00", "22:00", "23:00"];
const RUN_RESULT = { done: "Done", failed: "Failed", stopped: "Stopped", running: "Running" };

const knowledgeFilters = z.object({
  q: z.string().trim().max(200).optional(),
  type: z.enum(PAGE_TYPES).optional().or(z.literal("").transform(() => undefined)),
  status: z.enum(Object.values(STATUS_LABEL)).optional().or(z.literal("").transform(() => undefined)),
  ...pageQuery,
});

const pathRule = z.string().trim().min(1).max(200).regex(/^\/[^\s]*$/, "paths start with /");
const crawlBody = z.object({
  frequency: z.enum(FREQUENCIES),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM"),
  startUrl: z.string().url(),
  includePaths: z.array(pathRule).min(1).max(100),
  skipPaths: z.array(pathRule).max(100),
  leaveOutPersonalData: z.boolean(),
});

/* Paths robots.txt forbids are always skipped, whatever the admin saves. */
const ALWAYS_SKIP = ["/portrait/", "/worksample/", "/gmp/"];

const pageView = (d) => ({
  id: String(d.id),
  title: d.title || pathOnly(d.url),
  path: pathOnly(d.url),
  url: d.url,
  type: TYPE_LABEL[d.type] ?? d.type,
  chunks: d.chunk_count,
  lastSynced: fmtRelative(d.last_synced_at),
  status: STATUS_LABEL[d.status] ?? d.status,
});

async function getDoc(marketId, rawId) {
  const id = intId.parse(rawId);
  const { rows } = await query("select * from fmrc_documents where id = $1 and market_id = $2", [id, marketId]);
  if (!rows[0]) throw new HttpError(404, "Page not found.");
  return rows[0];
}

const docById = async (id) => pageView((await query("select * from fmrc_documents where id = $1", [id])).rows[0]);

/* Starts a full crawl. 409 if one is running. On Cloud Run the crawl runs as its own job (full CPU, no time limit of a
   web request, billed only while it runs); locally it runs inside this server. */
async function startCrawlInBackground(market, trigger) {
  if (await isCrawlRunning(market.id)) throw new HttpError(409, "A crawl is already running.");
  if (usesCrawlJob()) {
    if (market.code !== "au") throw new HttpError(400, "The crawl job is set up for the au market only.");
    await startCrawlJob(trigger);
    return;
  }
  runCrawl({ marketCode: market.code, trigger }).catch((err) => console.error(`[crawl] ${trigger} crawl failed: ${err.message}`));
}

export function knowledgeRoutes() {
  const r = Router();

  r.get("/knowledge", handle(async (req, res) => {
    const f = knowledgeFilters.parse(req.query);
    const id = req.market.id;
    const params = [id];
    const where = [];
    if (f.q) {
      params.push(`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      where.push(`(d.title ilike $${params.length} or d.url ilike $${params.length})`);
    }
    if (f.type) {
      params.push(TYPE_KEY[f.type]);
      where.push(`d.type = $${params.length}`);
    }
    if (f.status) {
      params.push(STATUS_KEY[f.status]);
      where.push(`d.status = $${params.length}`);
    } else where.push("d.status <> 'removed'");

    const [list, stats] = await Promise.all([
      query(
        /* Only the listed columns: the page text of ~800 documents would be megabytes. */
        `select d.id, d.title, d.url, d.type, d.chunk_count, d.last_synced_at, d.status, count(*) over ()::int as total from fmrc_documents d
         where d.market_id = $1${live("d")} and ${where.join(" and ")}
         order by case d.type when 'faq' then 1 when 'terms' then 2 when 'page' then 3 when 'category' then 4 else 5 end, d.title
         limit ${f.pageSize} offset ${(f.page - 1) * f.pageSize}`,
        params
      ),
      query(
        `select count(*) filter (where d.status in ('synced', 'changed'))::int as indexed,
                coalesce(sum(d.chunk_count) filter (where d.status in ('synced', 'changed')), 0)::int as chunks,
                count(*) filter (where d.type = 'profile' and d.status in ('synced', 'changed'))::int as profiles,
                count(*) filter (where d.type = 'profile' and d.status in ('synced', 'changed') and d.created_at >= now() - interval '7 days')::int as new_profiles,
                count(*) filter (where d.type = 'faq' and d.status in ('synced', 'changed'))::int as faqs,
                count(*) filter (where d.type = 'faq' and d.status = 'changed')::int as faqs_changed,
                count(*) filter (where d.status = 'changed')::int as changed
         from fmrc_documents d where d.market_id = $1${live("d")}`,
        [id]
      ),
    ]);
    const s = stats.rows[0];
    res.json({
      stats: [
        { label: "Pages indexed", value: s.indexed.toLocaleString("en-AU"), note: `${s.chunks.toLocaleString("en-AU")} text chunks` },
        { label: "Freelancer profiles", value: String(s.profiles), note: `${s.new_profiles} new this week` },
        { label: "FAQ answers", value: String(s.faqs), note: s.faqs_changed ? `${s.faqs_changed} changed` : "All synced" },
        { label: "Changed on site", value: String(s.changed), note: s.changed ? "Will update at next crawl" : "Nothing waiting" },
      ],
      pageTypes: PAGE_TYPES,
      pages: list.rows.map(pageView),
      total: list.rows[0]?.total ?? 0,
      page: f.page,
      pageSize: f.pageSize,
      crawlRunning: await isCrawlRunning(id),
    });
  }));

  /* Add a page by URL. Only the market's own host. */
  r.post("/knowledge", handle(async (req, res) => {
    const { url } = z.object({ url: z.string().trim().url("Enter a full URL starting with https://").max(500) }).parse(req.body ?? {});
    const normalized = normalizeUrl(url, req.market.base_url);
    if (!normalized || !isOnHost(normalized, req.market.base_url)) {
      throw new HttpError(400, `Only pages on ${new URL(req.market.base_url).host} can be added.`);
    }
    const id = await syncOne(req.market.id, normalized);
    res.status(201).json({ page: await docById(id) });
  }));

  r.post("/knowledge/resync-all", handle(async (req, res) => {
    await startCrawlInBackground(req.market, "admin");
    res.status(202).json({ started: true, message: "Re-sync started. It reads the whole site politely and takes a few minutes." });
  }));

  r.post("/knowledge/:id/resync", handle(async (req, res) => {
    const doc = await getDoc(req.market.id, req.params.id);
    if (doc.status === "excluded") throw new HttpError(409, "Include the page before re-syncing it.");
    const id = await syncOne(req.market.id, doc.url);
    res.json({ page: await docById(id) });
  }));

  /* Exclude or include a page. Excluded pages lose their chunks and are never used in answers. */
  r.patch("/knowledge/:id", handle(async (req, res) => {
    const doc = await getDoc(req.market.id, req.params.id);
    const { excluded } = z.object({ excluded: z.boolean() }).parse(req.body ?? {});
    if (excluded) {
      await query("update fmrc_documents set status = 'excluded', updated_at = now() where id = $1", [doc.id]);
      await embedDocument(doc.id);
    } else if (doc.status === "excluded") {
      await query("update fmrc_documents set status = 'changed', updated_at = now() where id = $1", [doc.id]);
      try {
        await embedDocument(doc.id);
      } catch (err) {
        /* Not embedded: show it as excluded again, so the admin sees it and can retry. */
        await query("update fmrc_documents set status = 'excluded' where id = $1", [doc.id]).catch(() => {});
        throw err;
      }
    }
    res.json({ page: await docById(doc.id) });
  }));

  /* ---------- Crawl ---------- */
  r.get("/crawl-settings", handle(async (req, res) => {
    const settings = await getSetting(req.market.id, "crawl");
    res.json({ ...settings, frequencies: FREQUENCIES, startTimes: START_TIMES });
  }));

  r.put("/crawl-settings", handle(async (req, res) => {
    const body = crawlBody.parse(req.body ?? {});
    if (!isOnHost(body.startUrl, req.market.base_url)) throw new HttpError(400, `The start URL must be on ${new URL(req.market.base_url).host}.`);
    const current = await getSetting(req.market.id, "crawl");
    const saved = await saveSetting(req.market.id, "crawl", {
      ...current,
      ...body,
      skipPaths: [...new Set([...ALWAYS_SKIP, ...body.skipPaths])],
      /* Personal data is always left out; the switch is shown but cannot turn it off. */
      leaveOutPersonalData: true,
    });
    let schedule = null;
    if (req.market.code === "au") {
      /* Cloud Run: the Cloud Scheduler job follows the new settings (a failure is reported, the settings stay saved). */
      if (config.CRAWL_SCHEDULER_JOB) {
        schedule = await syncCrawlSchedule(saved).catch((err) => {
          console.error(`[crawl] schedule not updated: ${err.message}`);
          throw new HttpError(502, "Saved, but the crawl schedule could not be updated. Please save again.");
        });
      } else if (config.ENABLE_SCHEDULER === "true") await startScheduler(req.market.code).catch(() => {});
    }
    res.json({ ...saved, frequencies: FREQUENCIES, startTimes: START_TIMES, ...(schedule ? { schedule } : {}) });
  }));

  r.post("/crawl/run", handle(async (req, res) => {
    await startCrawlInBackground(req.market, "manual");
    res.status(202).json({ started: true, message: "Crawl started. It takes about 15 minutes." });
  }));

  r.get("/crawl/history", handle(async (req, res) => {
    const { rows } = await query(
      "select * from fmrc_crawl_runs where market_id = $1 order by started_at desc limit 20",
      [req.market.id]
    );
    res.json({
      running: await isCrawlRunning(req.market.id),
      items: rows.map((run) => ({
        id: String(run.id),
        started: fmtRelative(run.started_at),
        duration: run.finished_at ? fmtDuration(new Date(run.finished_at) - new Date(run.started_at)) : "Running",
        pagesRead: run.pages_read,
        added: run.new_count,
        updated: run.updated_count,
        removed: run.removed_count,
        failed: run.failed_count,
        trigger: run.trigger,
        result: RUN_RESULT[run.status] ?? run.status,
      })),
    });
  }));

  return r;
}
