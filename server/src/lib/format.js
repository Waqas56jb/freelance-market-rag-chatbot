/* Display helpers for the admin. All times are shown in the market's time zone. */
export const TZ = "Australia/Sydney";

const parts = (date, tz = TZ) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-AU", { timeZone: tz, year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(new Date(date))
      .map((p) => [p.type, p.value])
  );

/* "2026-12-09" for a date in the time zone. */
export function dayKey(date, tz = TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date));
}

/* "9 Dec, 10:42" */
export function fmtDateTime(date, tz = TZ) {
  if (!date) return "";
  const p = parts(date, tz);
  return `${p.day} ${p.month}, ${p.hour}:${p.minute}`;
}

/* "9 Dec" */
export function fmtDay(date, tz = TZ) {
  if (!date) return "";
  const p = parts(date, tz);
  return `${p.day} ${p.month}`;
}

/* "Today, 02:00", "Yesterday, 02:00" or "8 Dec, 02:00" */
export function fmtRelative(date, tz = TZ, now = new Date()) {
  if (!date) return "Never";
  const p = parts(date, tz);
  const time = `${p.hour}:${p.minute}`;
  const key = dayKey(date, tz);
  if (key === dayKey(now, tz)) return `Today, ${time}`;
  if (key === dayKey(new Date(now.getTime() - 86_400_000), tz)) return `Yesterday, ${time}`;
  return `${p.day} ${p.month}, ${time}`;
}

/* "3 min 12 s" */
export function fmtDuration(ms) {
  if (ms == null || ms < 0) return "";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

/* "$1.84", or "$0.006" for small amounts. */
export function fmtUsd(usd) {
  const n = Number(usd) || 0;
  if (n > 0 && n < 0.1) return `$${n.toFixed(3)}`;
  return `$${n.toFixed(2)}`;
}

/* "4.1M", "820K", "950" */
export function fmtTokens(n) {
  const v = Number(n) || 0;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${Math.round(v / 1e3)}K`;
  return String(v);
}

export const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");

/* Labels for the last n days, like the design: "26 Nov", "27", ..., "1 Dec", "2". */
export function lastDays(n, tz = TZ, now = new Date()) {
  const days = [];
  for (let i = n - 1; i >= 0; i--) days.push(new Date(now.getTime() - i * 86_400_000));
  return days.map((d, i) => {
    const p = parts(d, tz);
    const showMonth = i === 0 || p.day === "1";
    return { key: dayKey(d, tz), label: showMonth ? `${p.day} ${p.month}` : p.day };
  });
}

/* "10–11am" */
export function fmtHourRange(hour) {
  const label = (h) => {
    const x = h % 24;
    return x === 0 ? "12am" : x < 12 ? `${x}am` : x === 12 ? "12pm" : `${x - 12}pm`;
  };
  const a = label(hour);
  const b = label(hour + 1);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -2)}–${b}` : `${a}–${b}`;
}

/* Time of day in the zone: { hour, minute, weekday: 0-6 (Sun=0) } */
export function zonedClock(date = new Date(), tz = TZ) {
  const p = parts(date, tz);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { hour: Number(p.hour), minute: Number(p.minute), weekday };
}
