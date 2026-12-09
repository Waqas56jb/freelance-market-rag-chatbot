/* Admin pages: sidebar links and the title and subtitle in the top bar. */
export const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { path: "/dashboard", label: "Dashboard", icon: "dashboard", subtitle: "How the assistant is doing on australiafreelancemarket.com.au" },
      { path: "/conversations", label: "Conversations", icon: "conversations", subtitle: "Every chat with visitors. Open one to read it." },
      { path: "/analytics", label: "Analytics", icon: "analytics", subtitle: "What visitors ask and where the site has no answer" },
      { path: "/feedback", label: "Feedback", icon: "feedback", subtitle: "Thumbs up and thumbs down from visitors" },
    ],
  },
  {
    label: "Content",
    items: [
      { path: "/knowledge", label: "Knowledge base", icon: "knowledge", subtitle: "The website pages the assistant answers from" },
      { path: "/crawl", label: "Crawl settings", icon: "sync", subtitle: "When and what the assistant reads from the website" },
    ],
  },
  {
    label: "Assistant",
    items: [
      { path: "/prompt", label: "Prompt and tone", icon: "prompt", subtitle: "How the assistant speaks and what it may answer" },
      { path: "/model", label: "Model and cost", icon: "model", subtitle: "The AI model, your OpenRouter account and spending" },
      { path: "/widget", label: "Widget settings", icon: "widget", subtitle: "Text, colors and the embed code for the chat widget" },
    ],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
