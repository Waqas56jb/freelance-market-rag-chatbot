# Decisions

Choices made while building Milestone 1, and why. Newest last within each section.

## Database (shared Supabase)

1. **Everything is prefixed `fmrc_`.** The database is shared with six other live projects. Tables, indexes, functions, triggers and policies all start with `fmrc_`. The only object outside the prefix is the `vector` extension (`create extension if not exists vector`), which already lives in the `extensions` schema.
2. **Our own migration runner.** `npm run migrate` applies `server/migrations/*.sql` in order and records each file in `fmrc_migrations`. Supabase's migration history and the Supabase CLI are not used. Before anything runs, every SQL file passes a guard (`src/lib/sqlGuard.js`). It refuses DROP SCHEMA, TRUNCATE, `db reset`, and any CREATE/ALTER/DROP of a name without the `fmrc_` prefix.
3. **RLS is on for every table, with no policies,** and `anon` / `authenticated` have no grants. Only the server reaches the data, through the pooler connection string. The service-role key is never sent to a browser.
4. **Before and after snapshots of the table list** (`tests/reports/db/`) prove that only `fmrc_` tables were added.
5. **Vectors are `vector(1536)` with an HNSW index (cosine).** Search goes through one SQL function, `fmrc_match_chunks(embedding, market, count, min_similarity)`.
6. **Markets are rows, not code.** `fmrc_markets` holds `au`. Germany and New Zealand show in the admin as "Phase 2" but are not created.
7. **Test data uses its own market `test`** and an `is_test` flag on documents and conversations. Tests seed into it and remove it afterwards. Admin reports hide `is_test` rows.

## Crawler

8. **Only the market's own host is crawled.** robots.txt is read at the start of every crawl. Requests are at least 1 second apart (`CRAWL_DELAY_MS`, never below 1000). The User-Agent names the bot and the site.
9. **Personal data is removed before anything is stored.** Birth year, gender symbols, e-mails and phone numbers of freelancers are never saved. The `leaveOutPersonalData` setting is shown in the admin but is always forced on: switching it off is not allowed.
10. **Skills come from the profile's "Main focus" line.** It is the only skills field the site has.
11. **Notice listings are pages, not freelancers.** The site uses fake profiles such as "No suitable … found" at $9999/hr as notices. Such a page is treated as a page, so it can never show as a freelancer card. It is recognised by a numeric name, a rate of $5000 or more, or a location starting "No suitable".
12. **Changes are detected by content hash.** A page is embedded again only when its cleaned text changes. Status `changed` means "the text changed in the last crawl and was re-embedded". Pages that disappear or become blocked by robots/skip rules are marked `removed` and lose their chunks.
13. **Schedule.** Daily, Weekly (Mondays) or Manual only, at the chosen time in Australia/Sydney (node-cron). A crawl that is already running is never started twice in the same process.

## Answers (RAG)

14. **Model: OpenAI `gpt-4o-mini`** in JSON mode, temperature 0.2, at most 400 answer tokens. It is cheap (about $0.0004 per conversation in the first evaluation; $0.0011 with the tool-calling agent), fast, and good at "answer only from these sources". The admin can choose another priced model. The code uses the OpenAI SDK with a configurable base URL, so OpenRouter works by setting `LLM_BASE_URL` and `LLM_API_KEY`.
15. **Embeddings stay on OpenAI `text-embedding-3-small`.** Changing the embedding model would make every stored vector useless. It is therefore set separately (`EMBEDDING_*`) and is not changeable in the admin.
16. **The answer shape is fixed:** `{text, people, source, outcome}`. The model returns JSON with `kind`, `answer`, one source id (`S1`, `S2`, …) and up to three freelancer ids (`P1`, …). The server builds the cards and the source link from the database, never from the model's text. A card or link that is not in the database therefore cannot appear.
17. **The relevance gate is 0.25 with prefix retrieval.** Short questions ("What does it cost?") are also embedded as "<brand> website question: …". Retrieval uses that version, while the gate uses the raw question: it must reach 0.25 cosine similarity, or the fallback is shown without a model call. 0.35 turned away real short questions; off-topic questions still score far below 0.25. The value can be changed in Model & Cost.
18. **Freelancer search is rule-based first.** Category names, synonyms, cities, suburbs, regions (e.g. Queensland → its cities, misspellings such as "Melborne") and "under $X" are read from the question. Freelancers are then ranked by vector similarity within those filters. If nobody matches the city or the price, others from the same category are shown, and the answer says clearly that none match exactly.
19. **Follow-ups.** A short follow-up ("and in Melbourne?") is also searched together with the previous question. Filters carry over per field only when the new question names one or starts like a follow-up.
20. **Questions in other scripts are translated for the search only.** The site is English. A question in Urdu, Chinese and so on is translated to English for retrieval with one small extra call (about $0.00002). The model still sees the original question and answers in that language. Latin-script questions make no extra call.
21. **Safety checks run before any model call:** prompt-injection patterns, and requests for a freelancer's private data (phone, e-mail, age, gender). Both are refused with a fixed text.
22. **Token counting.** Cost always uses the real token numbers the API returns. A characters/4 estimate is used only for sizing chunks (about 650 tokens each, at most 800, with 80 tokens overlap) and for the token count stored with each chunk, where an exact count adds nothing.
23. **Budget.** When the month's spend reaches the monthly budget in Model & Cost, the chat answers with a fixed "limited" text and makes no model calls.

## Answers: conversational agent (10 December 2026)

This replaces decisions 16–20 above and 30 below (fixed retrieval, the 0.25 gate, rule-based search, follow-up merging, translation for search). They stay listed for history.

A. **Tool calling instead of a fixed pipeline.** The production tests showed a pipeline that answered "hi" or "what is freelance market?" with the fallback. The model now decides: small talk is answered directly; company questions call `search_knowledge`; freelancer requests call `search_freelancers`; vague messages get one clarifying question. Facts, links and cards still come only from tool results (ids `K#`/`F#`, checked against the database records).
B. **Strict JSON reply, streamed.** The final reply is a json_schema object `{outcome, people, source, answer}` with `answer` last; the server decodes `answer` while it streams and sends it over SSE. Free-text markers for the outcome were tried first and were unreliable.
C. **Hybrid search, no hard cut-off.** `fmrc_hybrid_search` merges vector and full-text ranks (reciprocal rank fusion) and weights page types: FAQ, terms and main pages above news and document templates. The model judges relevance; the prompt says that low relevance means "not about this".
D. **Server-side safety nets where the model was unreliable in tests:** everyday job words map to site categories on the server ("all developers" → every IT category and Web Designer) when the model gives none; a city with nobody widens to its state, then Australia, clearly labelled; card details repeated in the text are removed; category pages are linked under the cards; an English fallback uses the admin's text word for word; the reply language is named explicitly for English and Roman Urdu after tool results; for questions about other countries, what the website says about Freelance Market there is looked up first, and web sites it does not mention are removed.
E. **Memory.** The last 20 messages go to the model. A conversation belongs to the widget's session id (kept in `localStorage`) and ends after 24 hours without a message; "New chat" starts a new session id.
F. **Dataset import uses the crawler's rules** (`crawler/rules.js`), so a crawl after an import does not create duplicates. The export file stays in `server/data/`, outside git and the deployment.
G. **One text function for streaming and the final answer (11 December 2026).** Cleaning the text only at the end could drop or change lines that had already been streamed (for example list lines disappeared when the final text replaced the streamed one). Now each line is cleaned by the same rules while streaming and at the end, and only the settled part of a line is sent. The final text is the streamed text; a browser test checks this for an answer with a numbered and a bullet list.
H. **Clarifying questions are their own result (11 December 2026).** A question back to the visitor is neither answered nor "No answer"; it is stored as `clarifying`, shown as its own filter and left out of the "questions answered" percentage.
I. **No budget e-mail (11 December 2026).** The "Email me at 80%" switch did nothing and was removed. The admin shows a warning banner from 80% of the monthly budget; at 100% the chat stops making AI calls, as before.

## API

24. **Express 5, zod for every input, JSON errors without stack traces.** Bodies are limited to 16 kB, and messages to 1–1000 characters.
25. **Admin sign-in uses a JWT (12 h) kept in `sessionStorage`,** so it is gone when the tab closes. Logout revokes the token on the server (in-memory list, emptied on restart; tokens expire anyway). Passwords are bcrypt hashes, cost 12. An unknown e-mail takes as long as a wrong password.
26. **Rate limits.** Chat is limited per IP (30/min) and per session (10/min). The same question within 5 s is refused. Login allows 10 failed attempts per 15 min. Empty messages skip the duplicate check, so they get the proper 400.
27. **Adding a URL in the admin is limited to the market's own host,** and robots.txt is checked. The crawl skip list is not applied, so an admin can deliberately add one page the crawl leaves out.

## Frontends

28. **`widget.js` is built with Preact** (through the React compatibility alias). The same React components as the client app become one file: 53 kB, 19 kB gzipped. It loads `async`, starts after the page is parsed, and renders inside Shadow DOM so the site's CSS cannot break it and its CSS cannot leak out. Fonts are added with `@font-face` in the page head, because Shadow DOM ignores `@font-face`.
29. **The floating icon moves above a cookie bar.** It looks for a fixed element at the bottom of the screen (on load, on resize, on DOM changes, and for 20 s after load). On phones the chat opens full screen.
30. *(Replaced by E above: the id is now kept in `localStorage`, so a reload keeps the chat. It is a random id with no personal data and no cookie.)* **The session id lived in memory only.** A new id is made on every page load. Nothing is put in cookies or localStorage, so no cookie banner is needed for the widget.
31. **No gendered placeholder photos.** A freelancer without a photo shows their initial.
32. **The admin pages were changed slightly beyond `adminApi.js`:** a real login form, route protection, the "Sample data" pill removed, server-side CSV export, error toasts, and "Asking…" in Prompt & Tone.
33. **Reports that changed meaning:**
    - The dashboard tile "Profile links opened" became "Freelancers suggested". Clicks on profile links happen on the market's site and cannot be counted without tracking visitors.
    - "Top questions" are grouped by the page that answered them, because similar questions are worded differently.
    - Each bot message stores an `outcome` (answered / clarifying / no_answer / refused / limited), which the reports use.

## Tests

34. **Chat evaluation runs against both seed data and real crawled data.** Every answer is checked automatically: cards and links exist in the database, no private data, no HTML, no prompt leak. Selected questions also get content checks.
35. **E2E tests run against a local imitation page** (`/test-host.html`) with hostile CSS and a cookie bar, at 1440×900 and 390×844, with video. Chat messages they create are marked `is_test` afterwards, and settings they change are restored.

## Behaviour settled while testing

36. **A question typed while an answer is still appearing is queued,** not dropped: one question waits and is sent as soon as the current answer finishes. Before, it was silently ignored. Found by the phone E2E test.
37. **"Include" is all or nothing.** If re-embedding fails (for example, on a network error), the page goes back to "Excluded" instead of showing as included with no chunks. The scheduled crawl also re-embeds any live page that has no chunks.
38. **Raw Playwright output is not kept in git.** Failure traces record typed form values, including the admin password. Only the videos (`tests/reports/videos/`) and the JSON/Markdown reports are kept.

## Hosting (10 December 2026)

39. **The API runs on Vercel (Hobby plan), region Tokyo (`hnd1`).** Vercel already hosts the admin and the demo page in the same team. Railway, the first choice for a long-running server, needed a paid plan, which is the owner's decision. Tokyo is where the Supabase pooler is: each database query takes a few ms instead of about 180 ms.
40. **Crawls run in resumable slices.** Hobby stops a request after 300 s, and a full crawl takes 7–11 minutes. So the crawl stops taking pages after 220 s, saves its queue and counts in `fmrc_crawl_runs.state`, and starts the next slice through `/api/cron/crawl?continue=<id>`. That request is protected by `CRON_SECRET` and answers at once; the slice runs on through `waitUntil`. The politeness rules are unchanged: 1 s between requests, including between slices, and robots.txt read again in each slice.
41. **The scheduled crawl is a daily Vercel Cron at 15:00 UTC** (02:00 Sydney summer time). The admin's Daily/Weekly/Manual setting still applies; the start time does not, because Hobby allows one fixed daily cron. On a long-running host or a Vercel Pro plan the start time is used (see DEPLOY.md).
42. **State shared by instances lives in the database.** Signed-out tokens are in `fmrc_revoked_tokens`. The crawl lock is a unique index allowing one `running` row per market, and a run whose heartbeat is older than 10 minutes counts as stale. Rate limits and the 5-second duplicate check stay in memory: per instance on serverless, which is weaker but still limits bursts.
43. **Least privilege on the host.** The running server needs only `SUPABASE_DB_URL`. The Supabase service-role key and the admin password are not stored on Vercel; `npm run migrate` reads the admin password from the local `server/.env`.

## AI search field and OpenRouter (client requests, 11–12 December 2026)

44. **The AI field copies the site's own search field.** Measured on the live site ("Find a freelancer" box, Cassiopeia `template.min.css`): 26 px high, 1 px `#ccc` border, 3 px corners, Work Sans 14 px, white; the "»" button 30 px wide, `#efefef`, bold 16 px, joined on the right; the sidebar box gives 200 px inside a 230 px column; a second copy of the box is shown only on phones (≤ 652 px). Our field uses the same values, fills 100% of its container, and keeps the site's 13 px gap to the category list.
45. **Line 2 is `<div class="afm-search"></div>`, a class, not an id.** The site has two "Find a freelancer" boxes on the same page, and an id may appear only once. `<div id="afm-search"></div>` (the older code) still works too, and so does `data-afm-search`.
46. **The short text is shown whenever the long one does not fit whole,** not only below 260 px. The long text needs about 317 px at 14 px (about 360 px at 16 px), so a 320 px field and every phone show "Ask our AI assistant" rather than a cut-off long text. Below 260 px the field always shows the short text, with 13 px type and slightly less padding, so the short text fits whole down to 180 px.
47. **16 px type on touch screens from 260 px,** so iPhones do not zoom into the page when the field is tapped. Narrower fields keep 13 px to fit; there iOS may zoom slightly.
48. **The field's host element gets its size inline with `!important`,** and the floating icon's host too, because the page's CSS can still style the light-DOM host (e.g. `div:empty { display: none }` hid the icon on the hostile test page). Everything inside is Shadow DOM with `all: initial`.
49. **The old field: replace it (recommended), or hide it with one CSS rule** (`#nav-search, #nav-search-2 { display: none !important; }`). Both are in EMBED.md; replacing is cleaner because no hidden form stays in the page.
50. **Tablet is tested as its own project** (820×1180, touch) for the search field: the client's layout keeps the left column there, so the field is 200 px wide.
51. **OpenRouter: three settings, no code change.** `LLM_MODEL` decides how model names are written: with its prefix (`openai/…`), the model picked in the admin is sent as `openai/<model>`; on OpenRouter a prefix is added even if `LLM_MODEL` has none. A model outside the admin's price list in `LLM_MODEL` is used as written. Before this change the admin's model name (`gpt-4o-mini`) was sent without the prefix, which OpenRouter does not accept.
52. **Cost on OpenRouter is OpenRouter's own bill** (`usage.cost` in each streamed reply), so any model is priced correctly and the monthly budget counts what is really paid. Providers that send no cost (OpenAI) use the price table, as before.
53. **Search vectors stay on OpenAI** after a switch (`OPENAI_API_KEY`, `text-embedding-3-small`): all stored vectors were made with it. Moving them would need a full re-embedding; not needed for "pay per use", since OpenAI also bills per use (a few cents a month).
54. **No OpenRouter key exists yet,** so no real OpenRouter call was made. The switch is tested against a mock OpenAI-compatible server in OpenRouter's URL, key and model format (`server/tests/api/openrouter.test.js`).
