/* The agent's tools. Every fact the assistant gives comes from one of these results.
   Results carry short ids (K1… pages, F1… freelancers) that the model uses to pick the source link and the cards. */
import { query, toVector } from "../db.js";
import { embedTexts } from "../llm.js";
import { PAGE_TYPES } from "../crawler/rules.js";
import { REGIONS, categoriesInMessage, isAbroad, locationPatterns, resolveCategories } from "./intent.js";

const KNOWLEDGE_PAGES = 6;
const PAGE_TEXT = 1400;

export const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "search_knowledge",
      description:
        "Search the marketplace website (FAQ, fees, terms, how introductions and registration work, about the company, benefits, news, " +
        "documents, testimonials, category descriptions). Use for every factual question about the site or its service. " +
        "Returns the best matching pages with a relevance score; judge yourself whether they answer the question.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "A complete, self-contained question or search phrase in English (rewrite follow-ups using the conversation)." },
          types: {
            type: "array",
            items: { type: "string", enum: PAGE_TYPES.filter((t) => t !== "profile") },
            description: "Optional: only these page types.",
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_freelancers",
      description:
        "Find freelancers listed on the marketplace (Australia only). Returns the total number that match and the best matches " +
        "(name, category, hourly rate, location, star rating, skills, profile URL), plus the matching category pages.",
      parameters: {
        type: "object",
        properties: {
          keywords: { type: "string", description: "What the freelancer should do, in English (skills, task). May be empty." },
          categories: {
            type: "array",
            items: { type: "string" },
            description: "Site categories or everyday job words, e.g. [\"Copywriter\"], [\"developer\"] (= every IT and web category).",
          },
          location: { type: "string", description: "City, suburb or state, e.g. \"Sydney\", \"Queensland\". Omit for anywhere." },
          max_rate: { type: "number", description: "Highest hourly rate in AUD." },
          min_rate: { type: "number", description: "Lowest hourly rate in AUD." },
          limit: { type: "integer", description: "How many freelancers to return (1-10, default 5)." },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_categories",
      description: "All freelancer categories on the marketplace, with the number of freelancers, rate range and category page URL.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
];

const STOP = new Set(
  ("a an and are as at be been but by can could do does did for from has have how i if in into is it its me my of on or our " +
   "please show tell that the their them there these they this to us was we what when where which who why will with would you your " +
   "about any some get find need want give list all " +
   /* words on nearly every page of this site: they would match everything */
   "freelance freelancer freelancers market marketplace australia australian aus website site com www page").split(" ")
);

/* Words for the full-text part, any of which may match ("fees | client | pay"). Only letters and digits reach SQL. */
export function textQuery(text) {
  const words = String(text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
  return [...new Set(words)].slice(0, 12).join(" | ");
}

/* Categories with counts, cached for 10 minutes per market. */
const categoryCache = new Map();
export async function categoryList(marketId) {
  const hit = categoryCache.get(marketId);
  if (hit && Date.now() - hit.at < 600_000) return hit.rows;
  const { rows } = await query(
    `select p.category as name, count(*)::int as freelancers, min(p.hourly_rate)::float as min_rate, max(p.hourly_rate)::float as max_rate,
            (select d.url from fmrc_documents d where d.market_id = p.market_id and d.type = 'category' and d.status in ('synced', 'changed')
               and (d.title = p.category || ' freelancers' or d.url like '%/c/' || replace(replace(replace(p.category, ' ', '%20'), '[', '%5B'), ']', '%5D'))
             limit 1) as url
     from fmrc_profiles p join fmrc_documents d on d.id = p.document_id and d.status in ('synced', 'changed')
     where p.market_id = $1 and p.category is not null
     group by p.market_id, p.category order by count(*) desc, p.category`,
    [marketId]
  );
  categoryCache.set(marketId, { at: Date.now(), rows });
  return rows;
}

/* Runs one tool call. ctx: { marketId, registry, usage } — the registry maps K/F ids to records for the final reply. */
export async function runTool(name, args, ctx) {
  if (name === "search_knowledge") return searchKnowledge(args, ctx);
  if (name === "search_freelancers") return searchFreelancers(args, ctx);
  if (name === "list_categories") return listCategories(ctx);
  return { error: `unknown tool ${name}` };
}

async function embedOne(text, ctx) {
  const { vectors, tokens, cost } = await embedTexts([String(text).slice(0, 2000)]);
  ctx.usage.embedTokens += tokens;
  /* The provider's bill (OpenRouter) while every call has one; null switches to the price table. */
  ctx.usage.embedCost = typeof cost === "number" && ctx.usage.embedCost !== null ? (ctx.usage.embedCost ?? 0) + cost : null;
  return vectors[0];
}

async function searchKnowledge(args, ctx) {
  const q = String(args.query ?? "").trim().slice(0, 500);
  if (!q) return { error: "query is empty" };
  const types = Array.isArray(args.types) ? args.types.filter((t) => PAGE_TYPES.includes(t)) : [];
  const vec = await embedOne(q, ctx);
  const { rows } = await query("select * from fmrc_search_chunks($1, $2, $3, $4, $5)", [
    toVector(vec), textQuery(q), ctx.marketId, 16, types.length ? types : null,
  ]);
  /* One entry per page, best chunks first. */
  const pages = [];
  for (const r of rows) {
    const page = pages.find((p) => p.url === r.url);
    if (page) {
      if (page.text.length < PAGE_TEXT) page.text += `\n…\n${r.content}`;
    } else if (pages.length < KNOWLEDGE_PAGES) {
      pages.push({ url: r.url, title: r.title, type: r.type, similarity: r.similarity, matchedWords: r.text_rank > 0, text: r.content });
    }
  }
  const results = pages.map((p) => {
    const id = `K${++ctx.registry.k}`;
    ctx.registry.pages.set(id, { url: p.url, title: p.title, type: p.type });
    return {
      id,
      title: p.title,
      url: p.url,
      type: p.type,
      relevance: Number(p.similarity.toFixed(2)),
      matched_words: p.matchedWords,
      text: p.text.slice(0, PAGE_TEXT),
    };
  });
  return {
    results,
    note: results.length
      ? "relevance is vector similarity (about 0.5+ usually means the page is on the same topic). Use only what the text says."
      : "nothing found",
  };
}

/* Sentences of this website that name Freelance Market in another country ("…marketplaces in Austria, Germany…",
   "Freelance-Market.de our German parent site"), best pages first. Only what the site itself says. */
const COUNTRY_ADJECTIVE = { germany: "german", deutschland: "german", austria: "austrian", switzerland: "swiss", france: "french", "new zealand": "new zealand",
  "czech republic": "czech", "hong kong": "hong kong", "united kingdom": "british", uk: "british", usa: "american", "united states": "american" };
export async function sisterSiteEvidence(location, ctx) {
  const place = location.toLowerCase().replace(/^.*,\s*/, "").trim();
  const words = [place, COUNTRY_ADJECTIVE[place]].filter(Boolean);
  const found = await searchKnowledge({ query: `Freelance Market marketplace in ${location}`, types: ["faq", "page", "info", "terms", "news"] }, ctx);
  const evidence = [];
  for (const r of found.results ?? []) {
    const sentences = r.text
      .split(/(?<=[.!?])\s+|\n+/)
      .filter((s) => words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(s)) && /freelance.?market|marketplace/i.test(s));
    if (sentences.length) evidence.push({ id: r.id, title: r.title, text: sentences.slice(0, 3).join(" ").slice(0, 600) });
    if (evidence.length >= 2) break;
  }
  /* Only the quoted pages may be cited; their text is what web addresses in the reply are checked against. */
  for (const r of found.results ?? []) if (!evidence.some((e) => e.id === r.id)) ctx.registry.pages.delete(r.id);
  ctx.registry.evidenceText = (ctx.registry.evidenceText ?? "") + evidence.map((e) => e.text).join(" ");
  return evidence;
}

async function searchFreelancers(args, ctx) {
  const all = await categoryList(ctx.marketId);
  const names = all.map((c) => c.name);
  const askedCategories = Array.isArray(args.categories) ? args.categories : args.categories ? [args.categories] : [];
  let categories = askedCategories.length ? resolveCategories(askedCategories, names) : [];
  /* The model sometimes narrows "developers" to one category: when the visitor's own words mean more categories
     and the model's choice is among them, search all of them. */
  const implied = categoriesInMessage(ctx.question ?? "", names);
  if (implied.length && categories.length && categories.every((c) => implied.includes(c))) categories = implied;
  /* No category from the model, but the visitor named a job the site has categories for ("developers", "SEO"):
     search those categories, not a loose keyword match over everyone. */
  if (implied.length && !askedCategories.length) categories = implied;
  const places = locationPatterns(args.location);
  const limit = Math.min(10, Math.max(1, Number(args.limit) || 5));
  const keywords = String(args.keywords ?? "").trim().slice(0, 300);

  /* "someone", "a freelancer": no kind of work named, so there is nothing to search for yet. */
  const GENERIC = /^(?:(?:a|an|any|some|good|great|best|the|me|for|freelancers?|someone|somebody|anyone|anybody|person|people|help|helper|experts?|professionals?|workers?|contractors?)\s*)*$/i;
  if (!askedCategories.length && GENERIC.test(String(args.keywords ?? "").trim()) && !implied.length) {
    return {
      total: 0,
      freelancers: [],
      note: 'The visitor has not said what kind of work they need. Do not search; ask one short question about the kind of work (and where), with outcome "clarify".',
    };
  }

  if (askedCategories.length && !categories.length) {
    return {
      total: 0,
      freelancers: [],
      note: `No category on this marketplace matches ${JSON.stringify(askedCategories)}. Categories: ${names.join(", ")}.`,
    };
  }

  /* A place abroad: this marketplace has nobody there. Australian freelancers are offered, not shown. */
  if (isAbroad(args.location)) {
    ctx.registry.abroad = true;
    const evidence = await sisterSiteEvidence(String(args.location), ctx);
    return {
      total: 0,
      freelancers: [],
      outside_australia: true,
      website_says: evidence,
      note:
        `This marketplace only lists freelancers in Australia, not in ${args.location}. Say so kindly. ` +
        (evidence.length
          ? `"website_says" quotes what this website says about Freelance Market in ${args.location}: mention it in one sentence, with the web address exactly as written there, and put that result's id in "source". `
          : `This website does not mention a Freelance Market site in ${args.location}: do not suggest one. `) +
        "Offer to show Australian freelancers instead. Do not show cards in this reply. No further search is needed.",
    };
  }

  /* Rank by what the visitor asked for ("developer"), not by the category names. */
  const searchText = keywords || askedCategories.join(" ") || categories.join(" ");
  const vec = searchText ? await embedOne(searchText, ctx) : null;
  const filters = {
    categories,
    places,
    maxRate: Number(args.max_rate) > 0 ? Number(args.max_rate) : null,
    minRate: Number(args.min_rate) > 0 ? Number(args.min_rate) : null,
  };
  let rows = await findFreelancers(ctx.marketId, vec, keywords, filters);
  /* Nobody matches the place or rate: offer the closest matches without those filters, clearly marked. */
  let widened = false;
  /* A city with nobody: first the rest of its state (Melbourne → Victoria). */
  const state = places.length ? REGIONS.find((r) => r.match !== places && places.some((p) => r.match.includes(p))) : null;
  if (!rows.length && state) {
    rows = await findFreelancers(ctx.marketId, vec, keywords, { ...filters, places: state.match });
    widened = rows.length > 0 && `elsewhere in ${state.name}`;
  }
  if (!rows.length && (places.length || filters.maxRate || filters.minRate)) {
    rows = await findFreelancers(ctx.marketId, vec, keywords, { ...filters, places: [], maxRate: null, minRate: null });
    widened = rows.length > 0 && "without the location and rate filters";
  }

  /* Several categories ("all developers"): the best of each category first, then the rest. */
  const ordered = [];
  if (categories.length > 1) {
    const seen = new Set();
    for (const r of rows) {
      if (!seen.has(r.category)) {
        seen.add(r.category);
        ordered.push(r);
      }
    }
  }
  for (const r of rows) if (!ordered.includes(r)) ordered.push(r);

  const byCategory = {};
  rows.forEach((r) => (byCategory[r.category] = (byCategory[r.category] ?? 0) + 1));
  const freelancers = ordered.slice(0, limit).map((r) => {
    const id = `F${++ctx.registry.f}`;
    ctx.registry.people.set(id, r);
    return {
      id,
      name: r.name,
      category: r.category,
      hourly_rate: r.rate_text || "on request",
      location: r.location,
      stars: r.star_rating ?? undefined,
      skills: (r.skills ?? []).slice(0, 5),
    };
  });
  const categoryPages = all
    .filter((c) => byCategory[c.name] && c.url)
    .map((c) => {
      ctx.registry.links.add(c.url);
      const known = ctx.registry.categoryPages?.get(c.url);
      ctx.registry.categoryPages ??= new Map();
      ctx.registry.categoryPages.set(c.url, { category: c.name, found: Math.max(known?.found ?? 0, byCategory[c.name]) });
      return { category: c.name, found_here: byCategory[c.name], url: c.url };
    });

  const result = {
    total: rows.length,
    freelancers,
    categories_searched: categories.length ? categories : "all",
    category_pages: categoryPages,
    display_note:
      'Put the ids of the best 1-3 freelancers in "people": the widget then shows their cards with name, rate, location and profile link. ' +
      "Do not write names, rates, locations or links of freelancers in your text; give the total and a one-sentence intro.",
  };
  if (widened) {
    result.exact_matches = 0;
    result.note =
      `Nobody matches the location or rate asked for. These ${rows.length} freelancers match ${widened}: ` +
      "say in one sentence that nobody matches exactly, then show the best ones as cards.";
  } else if (!rows.length) {
    result.note =
      `No freelancer on this marketplace offers this kind of work${keywords ? ` ("${keywords}")` : ""}. ` +
      'Say so kindly, do not present other freelancers as a match, and use the outcome "fallback".';
  }
  return result;
}

/* Freelancers matching the filters, best first. Without a category, only profiles that really match the keywords. */
async function findFreelancers(marketId, vec, keywords, { categories, places, maxRate, minRate }) {
  const where = ["p.market_id = $1"];
  const params = [marketId];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (categories.length) add("p.category = any(?)", categories);
  if (places.length) add("p.location ilike any(?)", places.map((p) => `%${p}%`));
  if (maxRate) add("p.hourly_rate <= ?", maxRate);
  if (minRate) add("p.hourly_rate >= ?", minRate);
  params.push(vec ? toVector(vec) : null, textQuery(keywords));
  const vecParam = `$${params.length - 1}`;
  const tsParam = `$${params.length}`;
  const { rows } = await query(
    `with sims as (select * from fmrc_profile_similarity(${vecParam}, $1)),
     matches as (
       select p.*, d.url,
              coalesce(max(s.similarity), 0) as similarity,
              coalesce(max(ts_rank_cd(c.fts, case when ${tsParam} = '' then null else to_tsquery('english', ${tsParam}) end)), 0) as text_rank
       from fmrc_profiles p
       join fmrc_documents d on d.id = p.document_id and d.status in ('synced', 'changed')
       left join fmrc_chunks c on c.document_id = d.id
       left join sims s on s.document_id = p.document_id
       where ${where.join(" and ")}
       group by p.document_id, d.url
     )
     select * from matches
     where ${categories.length || !keywords ? "true" : "(similarity >= 0.45 or text_rank > 0.05)"}
     order by similarity + least(text_rank, 1) * 0.2 + coalesce(star_rating, 0) * 0.02 desc, hourly_rate asc nulls last`,
    params
  );
  return rows;
}

async function listCategories(ctx) {
  const all = await categoryList(ctx.marketId);
  all.forEach((c) => c.url && ctx.registry.links.add(c.url));
  return {
    total_freelancers: all.reduce((n, c) => n + c.freelancers, 0),
    categories: all.map((c) => ({ name: c.name, freelancers: c.freelancers, rates: `$${c.min_rate}–$${c.max_rate}/hr`, url: c.url })),
  };
}
