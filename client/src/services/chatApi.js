import config from "../config";

/* Talks to the server. Resolves to { messageId?, text, people?, source? }, or null when the server cannot be reached.
   API address: set by the embed script (window.AFM_WIDGET.apiUrl), else VITE_API_URL, else the local server. */

const settings = () => (typeof window !== "undefined" && window.AFM_WIDGET) || {};
const apiBase = () => (settings().apiUrl || import.meta.env.VITE_API_URL || "http://localhost:3001").replace(/\/$/, "");
const market = () => settings().market || import.meta.env.VITE_MARKET || "au";

/* One id per visitor and market, kept in localStorage so a page reload continues the same chat.
   Private browsing or blocked storage: kept in memory only. The server starts a new conversation after 24 h without activity. */
function newSessionId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}
const storageKey = () => `afm-chat-session-${market()}`;
let memorySession = null;
const VALID = /^[A-Za-z0-9_-]{8,80}$/;

export function sessionId() {
  if (memorySession) return memorySession;
  try {
    const saved = window.localStorage.getItem(storageKey());
    if (saved && VALID.test(saved)) return (memorySession = saved);
  } catch {
    /* storage blocked */
  }
  memorySession = newSessionId();
  try {
    window.localStorage.setItem(storageKey(), memorySession);
  } catch {
    /* storage blocked: memory only */
  }
  return memorySession;
}

/* "New chat": a fresh session id; the old conversation stays on the server. */
export function startNewSession() {
  memorySession = newSessionId();
  try {
    window.localStorage.setItem(storageKey(), memorySession);
  } catch {
    /* storage blocked: memory only */
  }
  return memorySession;
}

const BUSY_TEXT = "Too many questions in a short time. Please wait a moment and try again.";
const OFFLINE_TEXT = "Sorry, I can't reach the assistant right now. Please try again in a moment.";

async function post(path, body) {
  const res = await fetch(`${apiBase()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/* Messages of the visitor's current conversation (empty when there is none). */
export async function loadHistory() {
  try {
    const res = await fetch(`${apiBase()}/api/chat/history?market=${encodeURIComponent(market())}&sessionId=${encodeURIComponent(sessionId())}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.messages) ? data.messages : [];
  } catch {
    return [];
  }
}

/* Sends a question and streams the answer (Server-Sent Events over fetch).
   handlers: onToken(text), onReset(), onStatus(state). Resolves to { messageId?, text, people?, source? },
   or { failed: true, text } when the answer could not be fetched (the widget then offers "Try again"). */
export async function streamMessage(text, handlers = {}, signal) {
  let res;
  try {
    res = await fetch(`${apiBase()}/api/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ market: market(), sessionId: sessionId(), message: text.slice(0, 1000) }),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") return { aborted: true };
    return { failed: true, text: OFFLINE_TEXT };
  }
  if (!res.ok || !res.body || !/event-stream/.test(res.headers.get("content-type") || "")) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 429) return { text: data.message || BUSY_TEXT };
    if (res.status === 400) return { text: config.notFoundText };
    return { failed: true, text: OFFLINE_TEXT };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let final = null;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const event = (block.match(/^event: (.*)$/m) || [])[1];
        const raw = (block.match(/^data: (.*)$/m) || [])[1];
        let data = {};
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          continue;
        }
        if (event === "token") handlers.onToken?.(data.t ?? "");
        else if (event === "reset") handlers.onReset?.();
        else if (event === "status") handlers.onStatus?.(data.state);
        else if (event === "done") final = data;
        else if (event === "error") return { failed: true, text: data.message || OFFLINE_TEXT };
      }
    }
  } catch (err) {
    if (err?.name === "AbortError") return { aborted: true };
    return { failed: true, text: OFFLINE_TEXT };
  }
  if (!final?.text) return { failed: true, text: OFFLINE_TEXT };
  return { messageId: final.messageId, text: final.text, people: final.people, source: final.source };
}

export async function sendMessage(text) {
  try {
    const { ok, status, data } = await post("/api/chat", { market: market(), sessionId: sessionId(), message: text.slice(0, 1000) });
    if (ok) return { messageId: data.messageId, text: data.text, people: data.people, source: data.source };
    if (status === 429) return { text: data.message || BUSY_TEXT };
    if (status === 400) return { text: config.notFoundText };
    return { text: OFFLINE_TEXT };
  } catch {
    return { text: OFFLINE_TEXT };
  }
}

/* rating: "up" or "down". Failures are ignored: a lost rating must never disturb the visitor. */
export async function sendFeedback(messageId, rating) {
  if (!messageId) return false;
  try {
    return (await post("/api/feedback", { messageId, rating })).ok;
  } catch {
    return false;
  }
}

/* Lighter (amount > 0, towards white) or darker (amount < 0) version of a #rrggbb colour. */
function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, "0")).join("");
}

/* Icons for the cover page questions, in order. */
const QUESTION_ICONS = ["search", "cost", "people"];

/* Loads the admin's widget settings into config before the widget is drawn. Keeps the built-in values on any error. */
export async function loadWidgetConfig() {
  try {
    const res = await fetch(`${apiBase()}/api/widget-config?market=${encodeURIComponent(market())}`);
    if (!res.ok) return config;
    const w = await res.json();
    const text = (key) => (typeof w[key] === "string" && w[key].trim() ? w[key] : config[key]);
    Object.assign(config, {
      brandName: text("brandName"),
      logo: typeof w.logo === "string" ? w.logo : config.logo,
      assistantName: text("assistantName"),
      coverHeading: text("coverHeading"),
      coverText: text("coverText"),
      greeting: text("greeting"),
      searchPlaceholder: text("searchPlaceholder"),
      searchPlaceholderShort: text("searchPlaceholderShort"),
      position: w.position || config.position,
      floatingIcon: w.floatingIcon !== false,
      homepageSearch: w.homepageSearch !== false,
    });
    if (Array.isArray(w.popularQuestions) && w.popularQuestions.length) {
      config.popularQuestions = w.popularQuestions.map((q, i) => ({ icon: QUESTION_ICONS[i % QUESTION_ICONS.length], text: q }));
    }
    if (Array.isArray(w.starterQuestions) && w.starterQuestions.length) config.starterQuestions = w.starterQuestions;
    if (/^#[0-9a-f]{6}$/i.test(w.headerColor ?? "") && w.headerColor.toLowerCase() !== config.colors.sky.toLowerCase()) {
      Object.assign(config.colors, { sky: w.headerColor, skyDeep: shade(w.headerColor, -0.12), skySoft: shade(w.headerColor, 0.82) });
    }
    if (/^#[0-9a-f]{6}$/i.test(w.buttonColor ?? "") && w.buttonColor.toLowerCase() !== config.colors.blue.toLowerCase()) {
      Object.assign(config.colors, { blue: w.buttonColor, blueDark: shade(w.buttonColor, -0.28) });
    }
    if (w.supportEmail || w.supportPhone) {
      const email = w.supportEmail || config.supportEmail;
      const phone = w.supportPhone || config.supportPhone;
      const hours = w.supportHours || config.supportHours;
      Object.assign(config, { supportEmail: email, supportPhone: phone, supportHours: hours });
      config.notFoundText =
        "I could **not find that** on this website, so I will not guess.\n\n" +
        "Our team can help:\n" +
        `- [Email support](mailto:${email})\n` +
        `- Call **${phone}**, ${hours}`;
    }
  } catch {
    /* Server not reachable: the built-in texts are used. */
  }
  return config;
}
