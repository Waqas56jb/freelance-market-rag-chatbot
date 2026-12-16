/* Everything the admin panel will control later. Components read from here only. */

const supportEmail = "info@australiafreelancemarket.com.au";
const supportPhone = "+61-2-5592 7526";
const supportHours = "Mon to Fri 8am to 6pm";

const config = {
  /* Each key becomes a CSS variable on the widget: skyDeep -> --afm-sky-deep */
  colors: {
    sky: "#8ECFF5",
    skyDeep: "#6FBDEB",
    skySoft: "#EAF6FD",
    room: "#F4FAFE",
    blue: "#1B6A96",
    blueDark: "#134E70",
    ink: "#0F1C24",
    muted: "#55656F",
    line: "#D3E3EC",
    paper: "#FFFFFF",
    gold: "#F2B544",
    ok: "#1E9E5A",
  },

  /* Logo image URL shown before the brand name. Empty means brand name only. */
  logo: "",
  brandName: "Australia Freelance Market",
  assistantName: "AI assistant",
  coverHeading: "Hi, I'm your AI assistant",
  coverText: "Ask me about freelancers, fees or how introductions work.",
  greeting: "Hi, I'm your AI assistant from Australia Freelance Market! How can I help you today?",

  /* icon: "search", "cost" or "people" (see components/Icon.jsx) */
  popularQuestions: [
    { icon: "search", text: "Find an IT programmer in Sydney" },
    { icon: "cost", text: "What does it cost?" },
    { icon: "people", text: "How does an introduction work?" },
  ],
  starterQuestions: [
    "Find an IT programmer in Sydney",
    "What does it cost?",
    "How does an introduction work?",
  ],

  /* Embedded widget (widget.js) */
  position: "Bottom right",
  floatingIcon: true,
  homepageSearch: true,
  searchPlaceholder: "Ask our AI assistant or search for a freelancer",
  /* Used when the search field is narrower than 260 px. */
  searchPlaceholderShort: "Ask our AI assistant",

  supportEmail,
  supportPhone,
  supportHours,
  /* Shown when there is no answer. Markdown. */
  notFoundText:
    "I could **not find that** on this website, so I will not guess.\n\n" +
    "Our team can help:\n" +
    `- [Email support](mailto:${supportEmail})\n` +
    `- Call **${supportPhone}**, ${supportHours}`,

  labels: {
    widget: "Australia Freelance Market AI assistant",
    popularQuestions: "Popular questions",
    startChatting: "Start chatting",
    coverFoot: "Free to use. No registration needed.",
    statusTyping: "Typing",
    inputPlaceholder: "Write your question",
    send: "Send",
    legal: "Your questions are used to improve our agent. AI answers can be wrong. Check the linked pages.",
    source: "Source:",
    viewProfile: "View profile",
    helpful: "Helpful",
    notHelpful: "Not helpful",
    close: "Close chat",
    open: "Open the AI assistant",
    /* The floating button */
    launcherTitle: "AI Assistant",
    launcherText: "How can I help you?",
    ask: "Ask",
    thanks: "Thanks for your feedback",
    newChat: "New chat",
    newChatHint: "Start a new conversation",
    retry: "Try again",
  },
};

export default config;
