import * as mock from "../data/mockData";

/* Every page gets its data here. For now it answers from data/mockData.js;
   later only this file changes, to call the server. Each function returns a Promise. */

/* In-memory copy, so changes (mark reviewed, exclude a page, save settings) last until reload. */
const store = structuredClone({
  unhelpfulAnswers: mock.unhelpfulAnswers,
  knowledgePages: mock.knowledgePages,
  crawlSettings: mock.crawlSettings,
  promptSettings: mock.promptSettings,
  modelSettings: mock.modelSettings,
  widgetSettings: mock.widgetSettings,
});

/* Returns a copy, so callers can never change the store by accident. */
const reply = (data) => Promise.resolve(structuredClone(data));

function findPage(id) {
  return store.knowledgePages.find((page) => page.id === id);
}

/* ---------- Layout ---------- */
export const getSession = () => reply(mock.session);

/* ---------- Dashboard ---------- */
export const getDashboardStats = () => reply(mock.dashboardStats);
export const getDailyConversations = () => reply(mock.dailyConversations);
export const getKnowledgeSummary = () => reply(mock.knowledgeSummary);

/* ---------- Conversations ---------- */
export const getConversations = () => reply(mock.conversations);

export function getConversationTranscript(id) {
  const conversation = mock.conversations.find((c) => c.id === id);
  return reply(mock.sampleTranscript(conversation));
}

/* ---------- Analytics ---------- */
export const getAnalyticsStats = () => reply(mock.analyticsStats);
export const getTopQuestions = () => reply(mock.topQuestions);
export const getUnansweredQuestions = () => reply(mock.unansweredQuestions);

/* ---------- Feedback ---------- */
export const getRatingSummary = () => reply(mock.ratingSummary);
export const getUnhelpfulAnswers = () => reply(store.unhelpfulAnswers);

export function markFeedbackReviewed(id) {
  store.unhelpfulAnswers = store.unhelpfulAnswers.filter((item) => item.id !== id);
  return reply(store.unhelpfulAnswers);
}

/* ---------- Knowledge base ---------- */
export const getKnowledgeStats = () => reply(mock.knowledgeStats);
export const getPageTypes = () => reply(mock.pageTypes);
export const getKnowledgePages = () => reply(store.knowledgePages);

export function addKnowledgePage(url) {
  const path = url.replace(/^https?:\/\/[^/]+/, "") || "/";
  const page = { id: "k" + Date.now(), title: "New page", path, type: "Page", chunks: 1, lastSynced: "Just now", status: "Synced" };
  store.knowledgePages = [page, ...store.knowledgePages];
  return reply(store.knowledgePages);
}

export function resyncKnowledgePage(id) {
  Object.assign(findPage(id), { status: "Synced", lastSynced: "Just now" });
  return reply(store.knowledgePages);
}

export function resyncAllKnowledgePages() {
  store.knowledgePages.forEach((page) => {
    if (page.status !== "Excluded") Object.assign(page, { status: "Synced", lastSynced: "Just now" });
  });
  return reply(store.knowledgePages);
}

export function setKnowledgePageExcluded(id, excluded) {
  findPage(id).status = excluded ? "Excluded" : "Synced";
  return reply(store.knowledgePages);
}

/* ---------- Crawl settings ---------- */
export const getCrawlSettings = () => reply(store.crawlSettings);
export const getCrawlHistory = () => reply(mock.crawlHistory);

export function saveCrawlSettings(settings) {
  store.crawlSettings = structuredClone(settings);
  return reply(store.crawlSettings);
}

export const startCrawl = () => Promise.resolve();

/* ---------- Prompt and tone ---------- */
export const getPromptSettings = () => reply(store.promptSettings);

export function savePromptSettings(settings) {
  store.promptSettings = structuredClone(settings);
  return reply(store.promptSettings);
}

/* Sample reply only. The server version will also take the unsaved settings and ask the model. */
export function testPrompt(question) {
  return reply({
    title: "Sample reply.",
    text: `The real admin sends “${question}” to the model with the instructions on the left and shows the answer here.`,
  });
}

/* ---------- Model and cost ---------- */
export const getCostStats = () => reply(mock.costStats);
export const getModelSettings = () => reply(store.modelSettings);
export const getDailyCost = () => reply(mock.dailyCost);
export const getModelUsage = () => reply(mock.modelUsage);

export function saveModelSettings(settings) {
  store.modelSettings = structuredClone(settings);
  return reply(store.modelSettings);
}

/* ---------- Widget settings ---------- */
export const getWidgetSettings = () => reply(store.widgetSettings);

export function saveWidgetSettings(settings) {
  store.widgetSettings = structuredClone(settings);
  return reply(store.widgetSettings);
}
