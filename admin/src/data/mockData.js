/* All sample data from the admin design. In the real admin every list comes from the server API. */

export const session = {
  user: { initials: "RK", title: "Signed in as admin" },
  markets: [
    { name: "Australia", available: true },
    { name: "Germany (Phase 2)", available: false },
    { name: "New Zealand (Phase 2)", available: false },
  ],
  navBadges: { "/analytics": 3 },
};

/* ---------- Dashboard ---------- */
export const dashboardStats = [
  { label: "Conversations", value: "312", note: "Last 14 days" },
  { label: "Questions answered", value: "89%", note: "34 had no answer on the site" },
  { label: "Rated helpful", value: "92%", note: "184 of 200 ratings" },
  { label: "AI cost", value: "$1.84", note: "This month, via OpenRouter" },
];

const DAYS = ["26 Nov", "27", "28", "29", "30", "1 Dec", "2", "3", "4", "5", "6", "7", "8", "9"];

export const dailyConversations = { labels: DAYS, values: [18, 22, 15, 9, 7, 24, 27, 21, 26, 19, 11, 8, 29, 36] };

export const knowledgeSummary = {
  status: "Up to date",
  facts: [
    { label: "Pages indexed", value: "212" },
    { label: "Last crawl", value: "Today, 02:00" },
    { label: "Next crawl", value: "Tomorrow, 02:00" },
  ],
};

/* ---------- Conversations ---------- */
export const conversations = [
  { id: "c12", time: "9 Dec, 10:42", question: "I need a copywriter under $50 an hour", messages: 4, result: "Answered", rating: "Helpful", device: "Desktop" },
  { id: "c11", time: "9 Dec, 10:17", question: "What does it cost to use the site?", messages: 2, result: "Answered", rating: "Helpful", device: "Mobile" },
  { id: "c10", time: "9 Dec, 09:58", question: "Do you have plumbers in Brisbane?", messages: 2, result: "No answer", rating: "Not helpful", device: "Mobile" },
  { id: "c9", time: "9 Dec, 09:31", question: "How does an introduction work?", messages: 3, result: "Answered", rating: "No rating", device: "Desktop" },
  { id: "c8", time: "8 Dec, 17:05", question: "Find an IT programmer in Sydney", messages: 5, result: "Answered", rating: "Helpful", device: "Desktop" },
  { id: "c7", time: "8 Dec, 15:48", question: "Can I pay the freelancer by credit card?", messages: 2, result: "No answer", rating: "No rating", device: "Mobile" },
  { id: "c6", time: "8 Dec, 14:32", question: "Why do freelancers pay an introduction fee?", messages: 3, result: "Answered", rating: "Helpful", device: "Tablet" },
  { id: "c5", time: "8 Dec, 11:20", question: "Is there an escrow service?", messages: 2, result: "Answered", rating: "Helpful", device: "Desktop" },
  { id: "c4", time: "7 Dec, 16:44", question: "How do I register as a freelancer?", messages: 4, result: "Answered", rating: "Not helpful", device: "Mobile" },
  { id: "c3", time: "7 Dec, 13:09", question: "Graphic designer for a logo, Melbourne", messages: 6, result: "Answered", rating: "Helpful", device: "Desktop" },
  { id: "c2", time: "7 Dec, 09:15", question: "Do you offer a mobile app?", messages: 2, result: "No answer", rating: "No rating", device: "Mobile" },
  { id: "c1", time: "6 Dec, 18:30", question: "How does the star rating work?", messages: 2, result: "Answered", rating: "No rating", device: "Desktop" },
];

/* The design shows the same short sample transcript for every conversation. */
export function sampleTranscript(conversation) {
  const answered = conversation.result === "Answered";
  return [
    { role: "bot", text: "Hi, welcome! I'm your Freelance Market assistant. How can I help you today?" },
    { role: "user", text: conversation.question },
    answered
      ? { role: "bot", text: "Sample answer text. The real transcript shows the full answer, the freelancer cards and the source page here.", source: "/faq" }
      : { role: "bot", text: "I could not find that on this website, so I will not guess. Our team can help by email or phone." },
  ];
}

/* ---------- Analytics ---------- */
export const analyticsStats = [
  { label: "Messages per conversation", value: "3.4", note: "Average" },
  { label: "Busiest time", value: "10–11am", note: "Sydney time, weekdays" },
  { label: "Profile links opened", value: "147", note: "From freelancer suggestions" },
];

export const topQuestions = [
  { topic: "Finding a freelancer by skill", count: 96 },
  { topic: "Fees and what it costs", count: 61 },
  { topic: "How introductions work", count: 48 },
  { topic: "Registering as a freelancer", count: 37 },
  { topic: "Hourly rates", count: 29 },
  { topic: "Ratings and reviews", count: 18 },
  { topic: "Escrow and payment", count: 14 },
];

export const unansweredQuestions = [
  { question: "Do you have plumbers in Brisbane?", count: 9 },
  { question: "Can I pay the freelancer by credit card?", count: 7 },
  { question: "Do you offer a mobile app?", count: 5 },
  { question: "Can I hire a team, not one person?", count: 4 },
];

/* ---------- Feedback ---------- */
export const ratingSummary = { helpful: 184, notHelpful: 16 };

export const unhelpfulAnswers = [
  { id: "f1", question: "How do I register as a freelancer?", answer: "You can register on the registration page. A registration fee applies…", date: "7 Dec" },
  { id: "f2", question: "Do you have plumbers in Brisbane?", answer: "I could not find that on this website, so I will not guess…", date: "9 Dec" },
  { id: "f3", question: "What is the introduction fee exactly?", answer: "The freelancer pays a one-off introduction fee…", date: "5 Dec" },
  { id: "f4", question: "Can I see reviews for Gill?", answer: "Profiles show a star rating based on client feedback…", date: "4 Dec" },
  { id: "f5", question: "Who owns the site?", answer: "Australia Freelance Market is part of the Freelance-Market group…", date: "2 Dec" },
];

/* ---------- Knowledge base ---------- */
export const knowledgeStats = [
  { label: "Pages indexed", value: "212", note: "1,486 text chunks" },
  { label: "Freelancer profiles", value: "148", note: "3 new this week" },
  { label: "FAQ answers", value: "36", note: "All synced" },
  { label: "Changed on site", value: "2", note: "Will update at next crawl" },
];

export const pageTypes = ["Profile", "FAQ", "Category", "Terms", "Page"];

export const knowledgePages = [
  { id: "k1", title: "Frequently asked questions", path: "/faq", type: "FAQ", chunks: 74, lastSynced: "Today, 02:00", status: "Synced" },
  { id: "k2", title: "Terms and conditions", path: "/tac", type: "Terms", chunks: 58, lastSynced: "Today, 02:00", status: "Synced" },
  { id: "k3", title: "Free freelancer search", path: "/free-freelancer-search", type: "Page", chunks: 6, lastSynced: "Today, 02:00", status: "Synced" },
  { id: "k4", title: "IT-Programmer", path: "/c/IT-Programmer", type: "Category", chunks: 3, lastSynced: "Today, 02:00", status: "Synced" },
  { id: "k5", title: "Pankaj, IT-Programmer", path: "/fl/3083", type: "Profile", chunks: 5, lastSynced: "Today, 02:00", status: "Synced" },
  { id: "k6", title: "Gill, IT-Programmer", path: "/fl/2523", type: "Profile", chunks: 4, lastSynced: "Yesterday, 02:00", status: "Changed" },
  { id: "k7", title: "Reece, Copywriter", path: "/fl/3101", type: "Profile", chunks: 4, lastSynced: "Today, 02:00", status: "Synced" },
  { id: "k8", title: "Registration for freelancers", path: "/registration", type: "Page", chunks: 11, lastSynced: "Yesterday, 02:00", status: "Changed" },
  { id: "k9", title: "Copywriter", path: "/c/Copywriter", type: "Category", chunks: 4, lastSynced: "Today, 02:00", status: "Synced" },
  { id: "k10", title: "About us", path: "/imprint", type: "Page", chunks: 5, lastSynced: "Today, 02:00", status: "Excluded" },
];

/* ---------- Crawl settings ---------- */
export const crawlSettings = {
  frequency: "Daily",
  frequencies: ["Daily", "Weekly", "Manual only"],
  startTime: "02:00",
  startTimes: ["02:00", "03:00", "04:00", "23:00"],
  startUrl: "https://www.australiafreelancemarket.com.au",
  includePaths: ["/faq", "/tac", "/c/", "/fl/", "/registration", "/free-freelancer-search"],
  skipPaths: ["/portrait/", "/worksample/", "/gmp/"],
  leaveOutPersonalData: true,
};

export const crawlHistory = [
  { id: "r5", started: "Today, 02:00", duration: "3 min 12 s", pagesRead: 212, added: 1, updated: 2, removed: 0, result: "Done" },
  { id: "r4", started: "8 Dec, 02:00", duration: "3 min 04 s", pagesRead: 211, added: 2, updated: 5, removed: 0, result: "Done" },
  { id: "r3", started: "7 Dec, 02:00", duration: "2 min 58 s", pagesRead: 209, added: 0, updated: 1, removed: 1, result: "Done" },
  { id: "r2", started: "6 Dec, 02:00", duration: "0 min 41 s", pagesRead: 57, added: 0, updated: 0, removed: 0, result: "Stopped" },
  { id: "r1", started: "5 Dec, 02:00", duration: "3 min 09 s", pagesRead: 210, added: 1, updated: 3, removed: 0, result: "Done" },
];

/* ---------- Prompt and tone ---------- */
export const promptSettings = {
  systemPrompt:
    "You are the assistant for Australia Freelance Market.\n\n" +
    "Answer only from the website content you are given. If the answer is not in that content, say you could not find it and offer the support contact. Never guess.\n\n" +
    "Keep answers short: 2 to 4 sentences, or a short list. Use bold for the key fact.\n" +
    "When the visitor describes a job, suggest up to 3 matching freelancers with their hourly rate and location.\n" +
    "Always link the page the answer came from.",
  tone: "Friendly and plain",
  tones: ["Friendly and plain", "Professional", "Short and direct"],
  answerLength: "Short",
  answerLengths: ["Short", "Medium"],
  notFoundMessage:
    "I could not find that on this website, so I will not guess. Our team can help: info@australiafreelancemarket.com.au or +61-2-5592 7526, Mon to Fri 8am to 6pm.",
  showSources: true,
  suggestFreelancers: true,
};

/* ---------- Model and cost ---------- */
export const costStats = [
  { label: "Cost this month", value: "$1.84", note: "Budget limit $20.00" },
  { label: "Cost per conversation", value: "$0.006", note: "Average" },
  { label: "Tokens used", value: "4.1M", note: "This month" },
];

export const modelSettings = {
  connected: true,
  apiKeyMasked: "sk-or-••••••••••••4f2a",
  model: "openai/gpt-4o-mini",
  models: ["openai/gpt-4o-mini", "anthropic/claude-haiku", "google/gemini-flash"],
  temperature: 0.2,
  maxTokens: 400,
  monthlyBudget: 20,
  budgetAlert: true,
};

export const dailyCost = { labels: DAYS, values: [0.11, 0.13, 0.09, 0.05, 0.04, 0.14, 0.16, 0.12, 0.15, 0.11, 0.06, 0.05, 0.17, 0.21] };

export const modelUsage = [
  { model: "openai/gpt-4o-mini", conversations: 298, tokens: "3.9M", cost: "$1.71" },
  { model: "anthropic/claude-haiku", conversations: 14, tokens: "0.2M", cost: "$0.13" },
];

/* ---------- Widget settings ---------- */
export const widgetSettings = {
  assistantName: "Freelance Market assistant",
  coverHeading: "Hi, I'm your Freelance Market assistant",
  coverText: "Ask me about freelancers, fees or how introductions work.",
  greeting: "Hi, welcome! I'm your Freelance Market assistant. How can I help you today?",
  popularQuestions: ["Find an IT programmer in Sydney", "What does it cost?", "How does an introduction work?"],
  headerColor: "#8ECFF5",
  buttonColor: "#1B6A96",
  position: "Bottom right",
  positions: ["Bottom right", "Bottom left"],
  floatingIcon: true,
  homepageSearch: true,
  embedCode: '<script src="https://YOUR-WIDGET-DOMAIN/widget.js"\n        data-market="au" async></script>',
};
