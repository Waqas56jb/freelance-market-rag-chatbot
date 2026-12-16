/* Google Cloud calls made by the server on Cloud Run: start the crawl job, and keep the Cloud Scheduler job in step with
   the admin's crawl settings. Credentials come from the Cloud Run metadata server (the service's own service account),
   so no key file and no extra package are needed. Off Cloud Run (local runs, tests) these are not used. */
import { config } from "../config.js";
import { TZ } from "./format.js";

let cached = { token: null, until: 0 };

async function accessToken() {
  if (cached.token && Date.now() < cached.until) return cached.token;
  const res = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {
    headers: { "Metadata-Flavor": "Google" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`metadata server: ${res.status}`);
  const body = await res.json();
  cached = { token: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
  return cached.token;
}

async function google(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${new URL(url).pathname}: ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

/* True when crawls run as a Cloud Run Job (CRAWL_JOB set), not inside this server. */
export const usesCrawlJob = () => Boolean(config.CRAWL_JOB);

/* Starts one execution of the crawl job. trigger is recorded on the crawl run ("manual" from the admin). */
export async function startCrawlJob(trigger = "manual") {
  const op = await google("POST", `https://run.googleapis.com/v2/${config.CRAWL_JOB}:run`, {
    overrides: { containerOverrides: [{ args: ["scripts/crawl-job.js", trigger] }] },
  });
  return op.name;
}

/* Cloud Scheduler cron for the admin's settings: "Daily" 02:30 → "30 2 * * *"; Weekly on Mondays; null for Manual only. */
export function schedulerCron(settings, weeklyDay = 1) {
  const [h, m] = String(settings.startTime || "02:00").split(":").map(Number);
  if (settings.frequency === "Daily") return `${m} ${h} * * *`;
  if (settings.frequency === "Weekly") return `${m} ${h} * * ${weeklyDay}`;
  return null;
}

/* Makes the Cloud Scheduler job follow the admin's crawl settings: new time and frequency, paused for "Manual only".
   Returns what the job looks like afterwards. */
export async function syncCrawlSchedule(settings) {
  if (!config.CRAWL_SCHEDULER_JOB) return null;
  const base = `https://cloudscheduler.googleapis.com/v1/${config.CRAWL_SCHEDULER_JOB}`;
  const cron = schedulerCron(settings);
  let job = await google("GET", base);
  if (cron) {
    const timeZone = settings.timezone || TZ;
    if (job.schedule !== cron || job.timeZone !== timeZone) {
      job = await google("PATCH", `${base}?updateMask=schedule,timeZone`, { schedule: cron, timeZone });
    }
    if (job.state === "PAUSED") job = await google("POST", `${base}:resume`);
  } else if (job.state !== "PAUSED") {
    job = await google("POST", `${base}:pause`);
  }
  return { schedule: job.schedule, timeZone: job.timeZone, state: job.state };
}
