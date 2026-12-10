/* Scheduled crawl for serverless hosting (Vercel Cron), and the continuation of a crawl that runs in slices.
   - GET /api/cron/crawl?mode=daily  once a day: crawls when the admin's Crawl settings have a crawl today
     (Daily; Weekly on Mondays; never for Manual only).
   - GET /api/cron/crawl             hourly (paid plans): crawls in the admin's start hour.
   - GET /api/cron/crawl?continue=ID next slice of a paused crawl (called by the crawl itself).
   All need "Authorization: Bearer <CRON_SECRET>". They answer at once and work on in the background. */
import crypto from "node:crypto";
import { Router } from "express";
import { waitUntil } from "@vercel/functions";
import { config } from "../config.js";
import { crawlStep, isCrawlRunning } from "../crawler/crawl.js";
import { HttpError, handle } from "../middleware/errors.js";
import { isDueNow, isDueToday } from "../scheduler.js";
import { getMarket, getSetting } from "../settings.js";

function authorised(req) {
  if (!config.CRON_SECRET) return false;
  const given = Buffer.from(req.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${config.CRON_SECRET}`);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

const logFailure = (err) => console.error(`[crawl] ${err.message}`);

export function cronRoutes() {
  const r = Router();
  r.get("/api/cron/crawl", handle(async (req, res) => {
    if (!authorised(req)) throw new HttpError(401, "Not allowed.");

    if (req.query.continue !== undefined) {
      const runId = Number(req.query.continue);
      if (!Number.isInteger(runId) || runId < 1) throw new HttpError(400, "continue must be a crawl run id.");
      res.status(202).json({ continuing: runId });
      waitUntil(crawlStep({ resumeRunId: runId }).catch(logFailure));
      return;
    }

    const market = await getMarket("au");
    const settings = await getSetting(market.id, "crawl");
    const due = req.query.mode === "daily" ? isDueToday(settings) : isDueNow(settings);
    if (!due) return res.json({ started: false, reason: "no crawl planned now" });
    if (await isCrawlRunning(market.id)) return res.json({ started: false, reason: "a crawl is already running" });
    res.status(202).json({ started: true });
    waitUntil(crawlStep({ marketCode: "au", trigger: "schedule" }).catch(logFailure));
  }));
  return r;
}
