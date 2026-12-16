import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool, query } from "./db.js";
import { startScheduler } from "./scheduler.js";

if (!config.JWT_SECRET) throw new Error("Missing or invalid settings in server/.env: JWT_SECRET (at least 32 characters)");

/* A crawl that was "running" when the server stopped will never finish. */
await query("update fmrc_crawl_runs set status = 'failed', finished_at = now(), error = 'Server restarted during the crawl' where status = 'running' and started_at < now() - interval '3 hours'");

const app = createApp();
const server = app.listen(config.PORT, () => {
  console.log(`Freelance Market assistant API on port ${config.PORT}`);
});

if (config.ENABLE_SCHEDULER === "true") {
  const expression = await startScheduler("au").catch((err) => {
    console.error(`[scheduler] not started: ${err.message}`);
    return null;
  });
  console.log(expression ? `Crawl scheduled (${expression}, Australia/Sydney)` : "Crawl schedule: manual only");
}

function shutdown() {
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
