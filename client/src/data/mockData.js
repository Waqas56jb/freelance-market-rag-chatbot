/* Sample questions and answers from the design. In the real widget answers come from the RAG API.
   Answer shape (the server returns the same):
   { text: "markdown", people?: [{ name, rate, meta, tags, url, photo }], source?: ["label", "url"] } */

const SITE = "https://www.australiafreelancemarket.com.au";

/* Placeholder avatar. Replace with the freelancer's profile photo URL when it is available. */
function photo(bg) {
  return "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><rect width="56" height="56" fill="' + bg + '"/>' +
    '<circle cx="28" cy="22" r="10" fill="#fff" opacity=".92"/><path d="M8 56c0-13 9-21 20-21s20 8 20 21Z" fill="#fff" opacity=".92"/></svg>');
}

export const mockAnswers = [
  {
    question: "Find an IT programmer in Sydney",
    answer: {
      text: "I found **2 IT programmers** near Sydney.\n\nBoth accept a **free introduction**.",
      people: [
        { name: "Pankaj", rate: "$90/hr", meta: "IT-Programmer, Parramatta/Sydney", tags: ["Oracle E-Business Suite", "Financials", "HRMS"], url: SITE + "/fl/3083", photo: photo("#F2B544") },
        { name: "Gill", rate: "$200/hr", meta: "IT-Programmer, Hornsby/Sydney", tags: ["Dynamics 365", "Power Platform", "Microsoft CRM"], url: SITE + "/fl/2523", photo: photo("#6FB7A8") },
      ],
      source: ["IT-Programmer category", SITE + "/c/IT-Programmer"],
    },
  },
  {
    question: "What does it cost?",
    answer: {
      text: "**Free for clients.** Searching and choosing a freelancer costs nothing.\n\n- You pay the freelancer **directly** for the work\n- The freelancer pays a **one-off introduction fee**",
      source: ["Free freelancer search", SITE + "/free-freelancer-search"],
    },
  },
  {
    question: "How does an introduction work?",
    answer: {
      text: "It takes **3 short steps**:\n\n1. Pick a profile that fits your **skills and hourly rate**\n2. Send the **free introduction** form on that profile\n3. Agree the details with the freelancer **directly**, no middleman",
      source: ["FAQ", SITE + "/faq"],
    },
  },
];
