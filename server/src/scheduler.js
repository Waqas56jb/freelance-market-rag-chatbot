import cron from "node-cron";
import { isCrawlRunning, runCrawl } from "./crawler/crawl.js";
import { TZ, zonedClock } from "./lib/format.js";
import { getMarket, getSetting } from "./settings.js";

/* Weekly crawls run on Mondays. */
const WEEKLY_DAY = 1;
let task = null;

/* "02:00" + "Daily" → "0 2 * * *". Null for "Manual only". */
export function cronFor(settings) {
  const [h, m] = String(settings.startTime || "02:00").split(":").map(Number);
  if (settings.frequency === "Daily") return `${m} ${h} * * *`;
  if (settings.frequency === "Weekly") return `${m} ${h} * * ${WEEKLY_DAY}`;
  return null;
}

/* "Today, 02:00", "Tomorrow, 02:00", "Mon, 02:00" or "Manual only". */
export function nextRunLabel(settings, now = new Date()) {
  if (!cronFor(settings)) return "Manual only";
  const [h, m] = String(settings.startTime).split(":").map(Number);
  const clock = zonedClock(now, settings.timezone || TZ);
  const passedToday = clock.hour * 60 + clock.minute >= h * 60 + m;
  let days;
  if (settings.frequency === "Daily") days = passedToday ? 1 : 0;
  else {
    days = (WEEKLY_DAY - clock.weekday + 7) % 7;
    if (days === 0 && passedToday) days = 7;
  }
  const time = settings.startTime;
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Tomorrow, ${time}`;
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][(clock.weekday + days) % 7]}, ${time}`;
}

/* For a once-a-day trigger (Vercel Hobby cron): does today (Sydney) have a crawl? Daily: yes; Weekly: Mondays. */
export function isDueToday(settings, now = new Date()) {
  if (!cronFor(settings)) return false;
  return settings.frequency === "Daily" || zonedClock(now, settings.timezone || TZ).weekday === WEEKLY_DAY;
}

/* For an hourly trigger (Vercel Cron on a paid plan): is a crawl due in this Sydney hour? Daily: at the start hour; Weekly: Mondays at that hour. */
export function isDueNow(settings, now = new Date()) {
  if (!cronFor(settings)) return false;
  const hour = Number(String(settings.startTime || "02:00").split(":")[0]);
  const clock = zonedClock(now, settings.timezone || TZ);
  if (clock.hour !== hour) return false;
  return settings.frequency === "Daily" || clock.weekday === WEEKLY_DAY;
}

/* (Re)reads the crawl settings and schedules the next crawls. Called at start-up and after the settings are saved. */
export async function startScheduler(marketCode = "au") {
  if (task) {
    task.stop();
    task = null;
  }
  const market = await getMarket(marketCode);
  const settings = await getSetting(market.id, "crawl");
  const expression = cronFor(settings);
  if (!expression) return null;
  task = cron.schedule(
    expression,
    async () => {
      if (await isCrawlRunning(market.id).catch(() => true)) return;
      runCrawl({ marketCode, trigger: "schedule" }).catch((err) => console.error(`[crawl] scheduled crawl failed: ${err.message}`));
    },
    { timezone: settings.timezone || TZ }
  );
  return expression;
}
