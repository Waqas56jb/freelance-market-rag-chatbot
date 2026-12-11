/* Every page gets its data here, from the server API. Each function returns a Promise.
   Server address: VITE_API_URL (see .env.example), default http://localhost:3001.
   Sign-in: a JWT kept in sessionStorage (gone when the browser tab closes). */

const API = (import.meta.env.VITE_API_URL || "http://localhost:3001").replace(/\/$/, "");
const MARKET = import.meta.env.VITE_MARKET || "au";
const TOKEN_KEY = "afm_admin_token";

/* ---------- Token ---------- */
let memoryToken = null;
function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? memoryToken;
  } catch {
    return memoryToken;
  }
}
function setToken(token) {
  memoryToken = token;
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: memory only */
  }
}
export const isSignedIn = () => Boolean(getToken());

/* ---------- Requests ---------- */
/* Pages listen for these: "afm:unauthorized" sends the user to the sign-in page, "afm:api-error" shows a toast. */
const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));

function url(path, params = {}) {
  const q = new URLSearchParams({ market: MARKET });
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, v);
  return `${API}${path}?${q}`;
}

async function request(method, path, { body, params, raw = false, quiet = false } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(url(path, params), {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error("The server cannot be reached. Check your connection and try again.");
    if (!quiet) emit("afm:api-error", err.message);
    throw err;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const fields = Array.isArray(data.fields) ? data.fields.map((f) => `${f.field}: ${f.message}`).join("; ") : "";
    const err = new Error(fields ? `${data.message} ${fields}` : data.message || `Request failed (${res.status})`);
    err.status = res.status;
    if (res.status === 401 && path !== "/api/admin/login") {
      setToken(null);
      clearCache();
      emit("afm:unauthorized");
    } else if (!quiet) emit("afm:api-error", err.message);
    throw err;
  }
  return raw ? res : res.json();
}

const get = (path, params) => request("GET", path, { params });
const send = (method, path, body) => request(method, path, { body: body ?? {} }).then((data) => (clearCache(), data));

/* Several pages read parts of one server answer (e.g. the dashboard); one request serves them all for a moment. */
const cache = new Map();
function cached(key, load, ms = 3000) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.promise;
  const promise = load().catch((err) => {
    cache.delete(key);
    throw err;
  });
  cache.set(key, { at: Date.now(), promise });
  return promise;
}
function clearCache() {
  cache.clear();
}

/* ---------- Sign in / out ---------- */
export async function login(email, password) {
  const data = await request("POST", "/api/admin/login", { body: { email, password }, quiet: true });
  setToken(data.token);
  clearCache();
  return data.user;
}

export async function logout() {
  try {
    await request("POST", "/api/admin/logout", { body: {}, quiet: true });
  } catch {
    /* signed out locally anyway */
  }
  setToken(null);
  clearCache();
}

/* ---------- Layout ---------- */
export const getSession = () => cached("me", () => get("/api/admin/me"));

/* ---------- Dashboard ---------- */
const dashboard = () => cached("dashboard", () => get("/api/admin/dashboard"));
export const getDashboardStats = () => dashboard().then((d) => d.stats);
export const getDailyConversations = () => dashboard().then((d) => d.daily);
export const getKnowledgeSummary = () => dashboard().then((d) => d.knowledge);

/* ---------- Conversations ---------- */
/* filters: { q, result, rating, range } — range is "Last 14 days", "Last 30 days", "This month" or "All time". */
export const getConversations = (filters = {}) =>
  cached(`conversations:${JSON.stringify(filters)}`, () => get("/api/admin/conversations", { ...filters, pageSize: 500 })).then((d) => d.items);

export const getConversationTranscript = (id) => get(`/api/admin/conversations/${encodeURIComponent(id)}`).then((d) => d.messages);

/* Downloads the CSV made by the server. Returns the number of rows. */
export async function exportConversations(filters = {}) {
  const res = await request("GET", "/api/admin/conversations/export.csv", { params: filters, raw: true });
  const blob = await res.blob();
  const name = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || "conversations.csv";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  const text = await blob.text();
  return Math.max(0, text.split(/\r\n/).filter(Boolean).length - 1);
}

/* ---------- Analytics ---------- */
const analytics = () => cached("analytics", () => get("/api/admin/analytics", { range: "Last 14 days" }));
export const getAnalyticsStats = () => analytics().then((d) => d.stats);
export const getTopQuestions = () => analytics().then((d) => d.topQuestions);
export const getUnansweredQuestions = () => analytics().then((d) => d.unansweredQuestions);

/* ---------- Feedback ---------- */
const feedback = () => cached("feedback", () => get("/api/admin/feedback"));
export const getRatingSummary = () => feedback().then((d) => d.summary);
export const getUnhelpfulAnswers = () => feedback().then((d) => d.unhelpful);

export const markFeedbackReviewed = (id) => send("PATCH", `/api/admin/feedback/${encodeURIComponent(id)}`, { reviewed: true }).then((d) => d.unhelpful);

/* ---------- Knowledge base ---------- */
const knowledge = () => cached("knowledge", () => get("/api/admin/knowledge", { pageSize: 2000 }));
export const getKnowledgeStats = () => knowledge().then((d) => d.stats);
export const getPageTypes = () => knowledge().then((d) => d.pageTypes);
export const getKnowledgePages = () => knowledge().then((d) => d.pages);

export const addKnowledgePage = (pageUrl) => send("POST", "/api/admin/knowledge", { url: pageUrl }).then(getKnowledgePages);
export const resyncKnowledgePage = (id) => send("POST", `/api/admin/knowledge/${encodeURIComponent(id)}/resync`).then(getKnowledgePages);
export const setKnowledgePageExcluded = (id, excluded) => send("PATCH", `/api/admin/knowledge/${encodeURIComponent(id)}`, { excluded }).then(getKnowledgePages);
/* Starts a full crawl in the background; the list updates as pages are read. */
export const resyncAllKnowledgePages = () => send("POST", "/api/admin/knowledge/resync-all").then(getKnowledgePages);

/* ---------- Crawl settings ---------- */
export const getCrawlSettings = () => get("/api/admin/crawl-settings");
export const getCrawlHistory = () => get("/api/admin/crawl/history").then((d) => d.items);
export const saveCrawlSettings = (settings) => send("PUT", "/api/admin/crawl-settings", pick(settings, ["frequency", "startTime", "startUrl", "includePaths", "skipPaths", "leaveOutPersonalData"]));
export const startCrawl = () => send("POST", "/api/admin/crawl/run");

/* ---------- Prompt and tone ---------- */
const PROMPT_FIELDS = ["systemPrompt", "tone", "answerLength", "notFoundMessage", "showSources", "suggestFreelancers"];
export const getPromptSettings = () => get("/api/admin/prompt");
export const savePromptSettings = (settings) => send("PUT", "/api/admin/prompt", pick(settings, PROMPT_FIELDS));

/* Asks the model with the settings on screen (saved or not). Nothing is stored. */
export const testPrompt = (question, settings) =>
  request("POST", "/api/admin/prompt/test", { body: { question, ...(settings ? { settings: pick(settings, PROMPT_FIELDS) } : {}) } });

/* ---------- Model and cost ---------- */
const usage = () => cached("usage", () => get("/api/admin/model/usage"));
export const getCostStats = () => usage().then((d) => d.stats);
export const getDailyCost = () => usage().then((d) => d.daily);
export const getModelUsage = () => usage().then((d) => d.usage);
export const getModelSettings = () => get("/api/admin/model");
export const saveModelSettings = (settings) =>
  send("PUT", "/api/admin/model", {
    ...pick(settings, ["model"]),
    temperature: Number(settings.temperature),
    maxTokens: Number(settings.maxTokens),
    monthlyBudget: Number(settings.monthlyBudget),
  });

/* ---------- Widget settings ---------- */
const WIDGET_FIELDS = ["assistantName", "coverHeading", "coverText", "greeting", "popularQuestions", "headerColor", "buttonColor", "position", "floatingIcon", "homepageSearch", "searchPlaceholder", "searchPlaceholderShort"];
export const getWidgetSettings = () => get("/api/admin/widget");
export const saveWidgetSettings = (settings) => send("PUT", "/api/admin/widget", pick(settings, WIDGET_FIELDS));

function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
}
