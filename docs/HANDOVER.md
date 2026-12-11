# Handover

For the developer who takes this over. Read the [README](../README.md) first, then [DECISIONS.md](../DECISIONS.md) for the reasons behind the design.

## What runs where

Live since 10 December 2026 (all on Vercel; details in [DEPLOY.md](DEPLOY.md)):

| Part | URL | Vercel project |
|---|---|---|
| API, `widget.js`, fonts | https://freelance-market-api.vercel.app | `freelance-market-api` (folder `server/`, region Tokyo `hnd1`, next to the database) |
| Admin panel | https://freelance-market-admin-lac.vercel.app | `freelance-market-admin` (folder `admin/`) |
| Demo page | https://freelance-market-chat-widget.vercel.app | `freelance-market-chat-widget` (folder `client/`) |

```
 visitor's browser                                      admin's browser
 ┌───────────────────────────────┐                     ┌──────────────────────┐
 │ australiafreelancemarket…     │                     │ admin/ (React, Vercel)│
 │  <script src=…/widget.js>     │                     └──────────┬───────────┘
 │  Shadow DOM: icon, chat,      │                                │ /api/admin/* (JWT)
 │  search bar                   │                                │
 └──────────────┬────────────────┘                                │
                │ /api/chat, /api/feedback, /api/widget-config    │
                ▼                                                 ▼
          ┌──────────────────────── server/ (Node, Express) ─────────────────┐
          │ routes → rag/chat.js ──► OpenAI (gpt-4o-mini, embeddings)         │
          │ cron route → crawler/ ──► www.australiafreelancemarket.com.au     │
          └───────────────────────────────┬──────────────────────────────────┘
                                          ▼
                       Supabase Postgres (SHARED) – only fmrc_* objects
```

## Repository map

| Path | What |
|---|---|
| `server/src/index.js` | start-up when run as a normal Node server: marks interrupted crawls as failed, listens, starts the in-process scheduler if `ENABLE_SCHEDULER=true` |
| `server/api/index.js`, `server/vercel.json` | the Vercel entry (the same Express app as one serverless function), headers, the daily cron |
| `server/src/routes/cron.js` | `/api/cron/crawl`: the daily scheduled crawl and the hand-over between crawl slices (needs `CRON_SECRET`) |
| `server/src/scheduler.js` | crawl schedule rules (`isDueToday`, `isDueNow`) and the node-cron scheduler for a normal server |
| `server/src/app.js` | Express app: helmet, CORS, body limit, static files, routes, errors |
| `server/src/config.js` | reads and checks `server/.env` (zod); the only place env vars are read |
| `server/src/db.js` | pg pool (pooler URL), `query()` |
| `server/src/llm.js` | OpenAI clients for chat (`LLM_*`) and embeddings (`EMBEDDING_*`) |
| `server/src/settings.js` | default settings, `getSetting`/`saveSetting`, markets |
| `server/src/routes/public.js` | `/health`, `/api/widget-config`, `/api/chat`, `/api/chat/stream` (SSE), `/api/chat/history`, `/api/feedback` |
| `server/src/routes/admin/*` | sign-in, reports, knowledge and crawl, prompt, model and widget |
| `server/src/middleware/` | JWT auth, rate limits, error handling |
| `server/src/rag/chat.js` | **the answer pipeline** (see below) |
| `server/src/rag/tools.js` | the agent's tools: `search_knowledge` (hybrid search), `search_freelancers`, `list_categories`; sister-site evidence for other countries |
| `server/src/rag/intent.js` | everyday job words → site categories, cities, regions, countries abroad |
| `server/src/rag/prompt.js` | system prompt (how to handle each kind of message, fixed rules, examples) and the JSON reply format |
| `server/src/rag/privacy.js` | prompt-injection and private-data guards; scrubbing of answers |
| `server/src/crawler/` | `crawl.js` (run, slices, database lock, removal), `rules.js` (URL and page-type rules shared with the dataset import), `fetcher.js` (polite fetch), `parse.js` (HTML → text/profile), `store.js` (upsert, duplicates, chunk, embed) |
| `server/src/lib/` | chunker, content hash, robots.txt, URL rules, cost, date formats, SQL guard |
| `server/migrations/` | SQL files, applied by `npm run migrate` |
| `server/scripts/` | migrate, crawl, `import-dataset.js` (load a website-content export), chat evaluation, seed/cleanup of test data, table snapshot |
| `server/data/` | local only (git- and Vercel-ignored): the website-content export used by `import-dataset.js` |
| `server/public/` | built `widget.js`, its fonts, and `test-host.html` |
| `server/tests/` | vitest: `unit/`, `db/`, `api/` |
| `client/` | the chat UI (React). `npm run build:widget` builds `widget.js` with Preact from `src/embed.jsx` |
| `admin/` | the admin panel (React). All server calls are in `src/services/adminApi.js` |
| `tests/` | Playwright E2E, and all reports (`tests/reports/`) |
| `design/` | the original HTML designs |

## Database

All tables start with `fmrc_` and have RLS on with no policies.

| Table | Holds |
|---|---|
| `fmrc_markets` | `au` (and `test` while tests run) |
| `fmrc_documents` | one row per web page: url (without `?…`), type (profile, faq, category, terms, page, info, testimonial, news, document), title, cleaned text, hash, status, `is_test` |
| `fmrc_profiles` | freelancer data parsed from profile pages: name, category, place, rate, star rating, introduction fee, skills (no birth year, gender or contact details) |
| `fmrc_chunks` | text pieces with `vector(1536)` embeddings (HNSW index) and a generated full-text column `fts` (GIN index) |
| `fmrc_crawl_runs` | every crawl with counts and embedding tokens; while running, `state` (the saved queue between slices) and `heartbeat_at`. A unique index allows one running crawl per market |
| `fmrc_revoked_tokens` | admin tokens ended by logout, until they expire |
| `fmrc_conversations`, `fmrc_messages` | chats; bot messages store sources, people, model, tool calls, tokens, cost, latency, time to first token and outcome. A session's conversation ends after 24 hours without a message |
| `fmrc_feedback` | one rating per bot message, plus a reviewed flag |
| `fmrc_settings` | JSON settings per market: prompt, model, model_prices, widget, crawl |
| `fmrc_admin_users` | e-mail and bcrypt hash |
| `fmrc_migrations` | applied migration files |

Functions: `fmrc_hybrid_search(embedding, query_text, market_id, count, types)` (vector + full-text, merged by rank, weighted by page type) and the older `fmrc_match_chunks(embedding, market_id, count, min_similarity)`.

**Rules for changes:**
- add a new numbered file in `server/migrations/`, and only touch `fmrc_` names (the guard refuses anything else);
- run `npm run migrate`;
- never edit a file that has already been applied;
- never run `supabase db reset/push`, `DROP SCHEMA` or `TRUNCATE` on anything else: six other projects share this database.

## How an answer is made (`rag/chat.js`)

The assistant is a **tool-calling agent** (gpt-4o-mini) that streams its answer.

1. Clean the text. Refuse prompt injection and requests for private data (no model call). Stop if the monthly budget is used up.
2. Load the conversation: the last **20 messages** of the session's conversation (a new one after 24 hours without a message). Earlier bot messages carry a note of the cards they showed, so "cheaper one?" works.
3. If the message is about hiring or the marketplace and names a country abroad, look up what the website itself says about Freelance Market there (`sisterSiteEvidence`) and give it to the model.
4. Call the model with the system prompt (`prompt.js`), the history and three tools. Small talk is answered without tools. The model may call tools for up to 4 rounds (at most 2 searches per message is the rule):
   - `search_knowledge(query, types?)`: `fmrc_hybrid_search`, results grouped by page, ids `K1…`;
   - `search_freelancers(keywords, categories?, location?, max_rate?, min_rate?, limit?)`: everyday words become site categories (`intent.js`); if nobody matches a city, the rest of its state and then all of Australia are tried and marked as such; a place abroad returns no people; ids `F1…`, plus the category pages;
   - `list_categories()`.
5. The final reply is strict JSON `{outcome, people, source, answer, more_label}` (`outcome` is `answer`, `clarify`, `fallback`, `off_topic` or `refuse`; it is stored as answered / clarifying / no_answer / refused; `more_label` is "See all on the website:" in the answer's language). The `answer` string is decoded while it streams, so the widget gets it token by token (SSE events `token`, `reset`, `status`, then `done`). The visible text is built by one function, `renderAnswer` in `rag/answerText.js`, both while streaming and at the end; while streaming it only sends the part of the current line that cannot change any more (whole words, closed links, complete numbers), so the final `done.text` is exactly the streamed text. After a tool round a short reminder keeps the reply in the visitor's language (named explicitly for English and Roman Urdu).
6. Clean the text: only links the tools returned; e-mails and phone numbers other than the support contact removed; web sites the website's own text did not mention removed in answers about other countries; list lines that repeat a card removed; bold markers balanced. An English fallback uses the admin's "not found" text word for word plus one line on what the assistant can do.
7. Cards (at most 3, never for a place abroad) and the source link come from the database records behind the ids; category pages are linked under the cards, after the model's translated `more_label` (a fixed dictionary for Roman Urdu, Urdu, Chinese, German, French and Spanish is the backup). Everything is saved with tool calls, tokens, cost, total time and time to first token.

To debug, set `RAG_DEBUG=1`: the raw model output and the tool calls are printed to stderr. `node scripts/chat-eval.js` checks about 100 questions.

## Loading a website-content export

`cd server && node scripts/import-dataset.js data/<export>.json [--dry-run]` (default: the newest `data/dataset_*.json`). It uses the crawler's rules (`crawler/rules.js`): skips non-200 items, search and sign-in pages, URLs robots.txt forbids, duplicates (`?gmp…` variants and identical texts) and repeated boilerplate lines; stores the address without the query string; sets the page type by path; fills freelancer profiles (never birth year or gender); upserts by URL with a content hash and embeds only new or changed pages. A second run changes nothing. It prints a summary by type.

## Crawler

- `runCrawl()`: reads robots.txt, then works through a queue of links starting from the home page and the start URL, staying on the host, following the include/skip rules, waiting `CRAWL_DELAY_MS` (≥1 s) between requests.
- Pages with an unchanged hash are skipped; changed ones are re-chunked and re-embedded. Pages no longer found, or no longer allowed, become `removed` and lose their chunks.
- One crawl at a time per market, enforced by the database (a unique index on running runs), so it holds across server instances. A run with no heartbeat for 10 minutes is marked failed.
- **Slices.** On Vercel a function may run 300 s at most. `crawlStep()` crawls for about 220 s (`SLICE_MS`), saves the queue in `fmrc_crawl_runs.state`, and calls `/api/cron/crawl?continue=<run id>` with `CRON_SECRET`, which continues in a fresh function. On a normal server `SLICE_MS` is unlimited and a crawl runs in one go.
- **Schedule.** Vercel Cron calls `/api/cron/crawl?mode=daily` at 15:00 UTC; the route checks the admin's Daily / Weekly / Manual only setting. On a normal server with `ENABLE_SCHEDULER=true`, node-cron checks every hour and uses the start time too.
- The crawl now also reads news, testimonial, document and info pages, so a full crawl reads about 820 pages: about 16 minutes in 5 slices on Vercel (measured on production, December 2026), and costs about $0.004 when everything changes and nothing when nothing changed. Duplicate texts under another URL are skipped.
- **One address per page.** `normalizeUrl` gives the same result when applied again (`&` is always `%26`; `%2C` becomes `,`; no `%2526`). Newsletter articles are linked by the site in two forms, `/nl/166→Title` and `/nl/166&Title:`; both are stored as the `→` form. At the end of a crawl, an older copy under another spelling of a page it read (also a newsletter title cut at `&`) is removed, and so are pages with no text of their own.
- **Newsletter footer lines** ("If you have suggestions or want to subscribe…", "This article was published in … News NN") are not stored. Sub-pages that contain only the footer are therefore empty and are not stored; the "About Australia Freelance Market" footer page is stored once.
- `tests/db/crawl.test.js` runs the crawler in slices against a small local site with these cases, then a second time (which must change nothing).

## Common tasks

| Task | How |
|---|---|
| Run locally | see README "Start" |
| Change the answer rules | `server/src/rag/prompt.js` (fixed rules); the admin's prompt text is added in front |
| Add a city alias or region | `server/src/rag/intent.js` (`CITY_ALIASES`, `REGIONS`) |
| Add a model with a price | the `model_prices` setting in `server/src/settings.js` (defaults), or update the row in `fmrc_settings` |
| Change the widget's look | `client/src/styles/*.css`, then `cd client && npm run build:widget` |
| New admin page | `admin/src/pages`, `admin/src/layout/navigation.js`, a route in `App.jsx`, functions in `adminApi.js` |
| Add a market (Phase 2) | insert a row in `fmrc_markets` with its code and base URL (settings fall back to the defaults until saved in the admin). `runCrawl` and `startScheduler` take a market code, but `index.js` and `scripts/crawl.js` call them for `au` only: add calls for the new code. Then embed the widget with `data-market="xx"` |
| Check answer quality after changes | `cd server && npm run eval` → `tests/reports/chat-eval.md` |

## Switching the AI to OpenRouter (pay per use on the client's own account)

The chat connects to any OpenAI-compatible provider. The switch is **three settings, no code change**: `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. An automated test (`server/tests/api/openrouter.test.js`) runs the chat against a mock server in OpenRouter's format (`…/api/v1`, an `sk-or-v1-…` key, the model `openai/gpt-4o-mini`) and checks that the model id and key reach the provider, the search tool runs, and tokens and cost are saved.

1. **OpenRouter account.** Sign up at https://openrouter.ai, add credits (pay as you go, no subscription), then **Keys → Create key**. Optional: give the key a credit limit.
2. **Set the three values** in Vercel: project **freelance-market-api → Settings → Environment Variables** (Production). Replace:

   | Name | Value |
   |---|---|
   | `LLM_BASE_URL` | `https://openrouter.ai/api/v1` |
   | `LLM_API_KEY` | the OpenRouter key (`sk-or-v1-…`), marked *Sensitive* |
   | `LLM_MODEL` | `openai/gpt-4o-mini` |

   For local runs, the same three lines in `server/.env`.
3. **Keep `OPENAI_API_KEY`.** It is still used for the search vectors (`text-embedding-3-small`): every stored page was turned into vectors with that model, and questions must use the same one. This costs a few cents a month. (Moving the vectors to OpenRouter too would mean `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY` and `EMBEDDING_MODEL=openai/text-embedding-3-small`; this was **not tested**.)
4. **Redeploy** so the new values are used: `cd server && npx vercel deploy --prod --yes` (or *Redeploy* in the Vercel dashboard).
5. **Check.** Admin → **Model & cost**: the card says *OpenRouter* and *Connected*, the key shows as `sk-…` with its last 4 characters. Ask a question in the widget; in **Conversations** the reply shows the model `openai/gpt-4o-mini`. In OpenRouter's **Activity** page the same call appears. Optionally run `EVAL_API=https://freelance-market-api.vercel.app node scripts/chat-eval.js` (about 100 questions, a few cents).
6. **Back to OpenAI:** `LLM_BASE_URL=https://api.openai.com/v1`, `LLM_API_KEY=` the OpenAI key, `LLM_MODEL=gpt-4o-mini`, redeploy.

How it behaves on OpenRouter:
- **Model choice.** The model picked in the admin (**Model & cost → Answer model**, e.g. `gpt-4.1-mini`) is sent as `openai/gpt-4.1-mini`; the page shows "Sent to OpenRouter as …". If `LLM_MODEL` names a model that is not in the admin's price list (e.g. `anthropic/claude-3.5-haiku`), that model is used as written and the admin choice is ignored. The chat needs **tool calls and JSON-schema replies**: OpenAI models support both; test any other model with the evaluation before using it live.
- **Cost.** OpenRouter returns what it billed for each call (`usage.cost`); that amount is saved per message and counts against the monthly budget in the admin. Providers that do not send it (OpenAI) are priced from the `model_prices` table.
- **Tokens** are saved per message as before (prompt and completion, all rounds of a reply added up).

## Tests

| What | Command | Notes |
|---|---|---|
| Unit, DB and API | `cd server && npm test` | uses the real database; API tests seed the `test` market and remove it |
| Chat evaluation | `cd server && npm run eval` | about 100 questions, about 40 minutes in-process (the conversation cases wait between messages), well under $0.10. `EVAL_API=https://…` sends every question through the deployed streaming API and measures time to first token; `EVAL_NAME=…` sets the report name |
| E2E with video | `cd tests && npx playwright test` | starts the server and the admin preview if they are not running; needs `cd admin && npm run build` first. Against production: set `E2E_API` and `E2E_ADMIN` (videos go to `tests/reports/videos-production/`) |
| Performance | `cd tests && npm run perf` | `API_URL=…` to measure another server |
| Leftover test data | `cd server && npm run cleanup:test` | removes the `test` market and every `is_test` row |

## Secrets

- All secrets are only in `server/.env` (git-ignored) or in the host's settings. The frontends contain none.
- Vercel holds the server's variables (marked sensitive). The admin e-mail and password and the service-role key are **not** on Vercel; they are used only by `npm run migrate` on your machine.
- The keys first given during development were pasted into a chat. **Rotate them**: the OpenAI key, the Supabase service-role key, the database password, the JWT secret and the admin password. Then update `server/.env`, the Vercel variables (DEPLOY.md), redeploy, and run `npm run migrate` for the new admin password.

## Known issues and ideas

See the "Known problems" section of [TEST_REPORT.md](../TEST_REPORT.md) for the current list.
