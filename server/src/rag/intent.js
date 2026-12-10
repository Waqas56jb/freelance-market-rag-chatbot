/* Everyday words → the site's freelancer categories, and place names → text found in profile locations.
   Used by the search_freelancers tool; category names come from the database. */

/* Each group: words a visitor may use, and which categories they mean. */
const GROUPS = [
  {
    words: ["developer", "dev", "coder", "programmer", "programming", "software", "software engineer", "it", "tech", "techie",
      "web developer", "website developer", "app developer", "frontend", "backend", "full stack", "fullstack", "computer"],
    match: (c) => /^IT($|-)/i.test(c) || /^Web Designer$/i.test(c),
  },
  { words: ["website", "web design", "web designer", "wordpress", "web"], match: (c) => /^Web Designer$/i.test(c) },
  { words: ["writer", "copywriter", "copywriting", "content writer", "content", "blog", "blogger", "copy", "editor", "proofreader"], match: (c) => /Copywriter/i.test(c) },
  { words: ["designer", "design"], match: (c) => /Designer/i.test(c) },
  { words: ["graphic", "graphic designer", "graphic design", "logo", "branding", "illustrator"], match: (c) => /Graphic Designer/i.test(c) },
  { words: ["translator", "translation", "interpreter", "language", "languages"], match: (c) => /^Language/i.test(c) },
  { words: ["accountant", "bookkeeper", "bookkeeping", "accounting", "tax", "payroll", "myob", "xero", "bas"], match: (c) => /Accountant/i.test(c) },
  { words: ["consultant", "consulting", "advisor", "adviser"], match: (c) => /^Consultant/i.test(c) },
  { words: ["coach", "coaching", "mentor"], match: (c) => /Coach/i.test(c) },
  { words: ["marketing", "marketer", "seo", "social media", "advertising"], match: (c) => /Marketing/i.test(c) },
  { words: ["photographer", "photography", "photo", "video", "videographer", "filming"], match: (c) => /Photo/i.test(c) },
  { words: ["project manager", "project management", "pm", "scrum master", "scrum"], match: (c) => /Project Manager/i.test(c) },
  { words: ["secretary", "assistant", "virtual assistant", "admin", "data entry", "receptionist"], match: (c) => /Secretary/i.test(c) },
  { words: ["trainer", "training", "teacher", "tutor", "instructor"], match: (c) => /Trainer/i.test(c) },
  { words: ["lawyer", "legal", "solicitor", "paralegal"], match: (c) => /^Legal$/i.test(c) },
  { words: ["hr", "human resources", "recruiter", "recruitment"], match: (c) => /Human Resources/i.test(c) },
  { words: ["tester", "testing", "qa", "quality assurance"], match: (c) => /IT-Tester/i.test(c) },
  { words: ["sysadmin", "system administrator", "network admin", "it support", "administrator"], match: (c) => /IT-Administrator/i.test(c) },
  { words: ["solution architect", "solutions architect", "enterprise architect"], match: (c) => /Solution Architect/i.test(c) },
  { words: ["engineer", "engineering", "cad"], match: (c) => /^Engineer$/i.test(c) },
  { words: ["architect", "architecture"], match: (c) => /^Architect$/i.test(c) },
  { words: ["analyst", "business analyst"], match: (c) => /Business Analyst/i.test(c) },
  { words: ["event", "events", "event manager", "event planner"], match: (c) => /Event Manager/i.test(c) },
];

const LANGUAGES = ["arabic", "chinese", "french", "german", "japanese", "spanish", "vietnamese"];

const norm = (s) => String(s ?? "").toLowerCase().replace(/^it-/, "it ").replace(/[-_/]+/g, " ").replace(/s\b/g, "").replace(/\s+/g, " ").trim();

/* "developer" → every IT category and Web Designer; "IT-Programmer" → itself; "German translator" → Language-German. */
export function resolveCategories(input, categories) {
  const asked = (Array.isArray(input) ? input : [input]).map((s) => String(s ?? "").trim()).filter(Boolean);
  const found = new Set();
  for (const raw of asked) {
    const text = norm(raw);
    const exact = categories.filter((c) => norm(c) === text || c.toLowerCase() === raw.toLowerCase());
    if (exact.length) {
      exact.forEach((c) => found.add(c));
      continue;
    }
    const lang = LANGUAGES.find((l) => text.includes(l));
    if (lang) {
      categories.filter((c) => c.toLowerCase() === `language-${lang}`).forEach((c) => found.add(c));
      continue;
    }
    let hit = false;
    for (const group of GROUPS) {
      if (group.words.some((w) => text === norm(w) || new RegExp(`(^| )${norm(w)}( |$)`).test(text))) {
        categories.filter(group.match).forEach((c) => found.add(c));
        hit = true;
      }
    }
    if (!hit) categories.filter((c) => norm(c).includes(text) || (text.length > 3 && text.includes(norm(c)))).forEach((c) => found.add(c));
  }
  return [...found];
}

/* Categories meant by everyday job words in a visitor's own message ("all developers" → every IT and web category).
   Empty when the message names a site category outright ("IT programmer"), so that exact choice is kept. */
export function categoriesInMessage(message, categories) {
  const text = norm(message);
  if (categories.some((c) => new RegExp(`(^| )${norm(c).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(text))) return [];
  const found = new Set();
  for (const group of GROUPS) {
    if (group.words.some((w) => new RegExp(`(^| )${norm(w)}( |$)`).test(text))) categories.filter(group.match).forEach((c) => found.add(c));
  }
  return [...found];
}

/* States and regions: words a visitor may type, and text found in profile locations ("Bellbowrie Qld", "Albury/VIC"). */
export const REGIONS = [
  { name: "Queensland", says: /\b(queensland|qld)\b/i, match: ["qld", "queensland", "brisbane", "gold coast", "cairns"] },
  { name: "New South Wales", says: /\b(new south wales|nsw)\b/i, match: ["nsw", "new south wales", "sydney", "newcastle", "wollongong", "parramatta", "paramatta"] },
  { name: "Victoria", says: /\b(victoria|vic)\b/i, match: ["vic", "victoria", "melbourne", "melborne", "geelong"] },
  { name: "Western Australia", says: /\b(western australia|WA)\b/, match: ["/wa", "western australia", "perth"] },
  { name: "South Australia", says: /\bsouth australia\b/i, match: ["south australia", "adelaide"] },
  { name: "Tasmania", says: /\btasmania\b/i, match: ["tasmania", "hobart"] },
  { name: "Northern Territory", says: /\bnorthern territory\b/i, match: ["northern territory", "darwin"] },
  { name: "Australian Capital Territory", says: /\b(act|canberra|australian capital territory)\b/i, match: ["canberra", "act"] },
];
/* Misspellings found in the profile data. */
const CITY_ALIASES = { melbourne: ["melborne"], parramatta: ["paramatta"], narrabeen: ["narabeen"] };

/* Countries and big cities outside Australia that visitors name. */
const ABROAD = /\b(germany|deutschland|austria|switzerland|france|uk|united kingdom|england|london|usa|united states|america|new york|canada|india|pakistan|lahore|karachi|bangladesh|china|hong kong|japan|singapore|philippines|indonesia|new zealand|auckland|czech|europe|dubai|uae|saudi|nigeria|south africa|brazil|mexico|spain|italy|netherlands|poland|ireland|vietnam|malaysia|sri lanka|nepal|egypt|turkey|russia|ukraine)\b/i;
/* The place abroad a message names ("developer from germany" → "germany"), or null. */
export function abroadPlace(text) {
  const s = String(text ?? "");
  if (/\b(australia|nsw|vic|qld)\b/i.test(s)) return null;
  return s.match(ABROAD)?.[0]?.toLowerCase() ?? null;
}
export const isAbroad = (location) => ABROAD.test(String(location ?? "")) && !/\b(australia|nsw|vic|qld)\b/i.test(String(location ?? ""));

/* Text patterns to look for in profile locations; [] means anywhere ("Australia", "anywhere", "remote"). */
export function locationPatterns(location) {
  const text = String(location ?? "").trim();
  if (!text || /^(australia|anywhere|all|any|remote|online|aus|au)$/i.test(text)) return [];
  const region = REGIONS.find((r) => r.says.test(text));
  if (region) return region.match;
  const city = text.toLowerCase().replace(/,.*$/, "").trim();
  return [city, ...(CITY_ALIASES[city] ?? [])];
}
