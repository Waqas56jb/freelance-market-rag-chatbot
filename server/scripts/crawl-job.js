/* Entry of the Cloud Run Job "fmrc-crawl": one full crawl of the au market, in one go, then exit.
   Started by Cloud Scheduler (trigger "schedule", the default) or by "Run crawl now" in the admin (trigger "manual").
   Usage: node scripts/crawl-job.js [schedule|manual] */
import { isCrawlRunning, runCrawl } from "../src/crawler/crawl.js";
import { pool } from "../src/db.js";
import { getMarket } from "../src/settings.js";

const trigger = process.argv[2] === "manual" ? "manual" : "schedule";
const started = Date.now();
let code = 0;
try {
  const market = await getMarket("au");
  if (await isCrawlRunning(market.id)) {
    console.log(`[crawl-job] a crawl is already running; nothing to do (${trigger})`);
  } else {
    console.log(`[crawl-job] ${trigger} crawl started`);
    const r = await runCrawl({ marketCode: "au", trigger, log: (m) => console.log(`[crawl] ${m}`) });
    console.log(
      `[crawl-job] run ${r.runId} finished in ${Math.round((Date.now() - started) / 1000)} s: pages read ${r.pages_read}, ` +
        `new ${r.new_count}, updated ${r.updated_count}, removed ${r.removed_count}, failed ${r.failed_count}`
    );
  }
} catch (err) {
  console.error(`[crawl-job] failed: ${err.message}`);
  code = 1;
} finally {
  await pool.end().catch(() => {});
}
process.exit(code);
