# Test report: Milestone 1 (pre-delivery fixes, the client's change requests of 11 December, the move to Google Cloud Run, and the move to OpenRouter)

**Latest: 17 December 2026, the client's second feedback (no cover page, more transparent button, smaller card on phones, links to other websites), see section L. On 16 December: the first feedback (AI sign instead of a person, texts, closing, links), section K.** On 12 December the AI (chat and search vectors) moved to the client's OpenRouter account (section J). Before that, the server moved from Vercel to Google Cloud Run (section I). Every test was run again on the new address `https://fmrc-api-821979363350.asia-northeast1.run.app`, and the server now logs in to the database with its own limited role `fmrc_app`. Sections A–H describe the earlier rounds on Vercel.

Date of the earlier rounds: 12 December 2026. The client's change requests (AI search field, embed code, OpenRouter) are in sections G and H; their last full runs were on 11 December, 19:40–20:45 UTC. The earlier fixes ran on 10 December, UTC. Everything below was run against the **real shared Supabase database**, the **real website** and the **real OpenAI API**, on the **live Vercel deployment** unless it says "local". Test data lives in its own markets (`test`, `test-crawl`) or is flagged `is_test`, and was removed after the runs. The database rule held: only `fmrc_` objects were created or changed (migration 007 changes two `fmrc_` check constraints).

## What was fixed in this round

| # | Problem | Fix | Proof |
|---|---|---|---|
| 1 | **List lines could disappear at the end of streaming**: the final text replaced the streamed text, and the clean-up (links, private data, card lines, bold) only ran at the end | One function, `renderAnswer` (`server/src/rag/answerText.js`), builds the visible text while streaming and at the end; each line is cleaned by the same rules, and only the part of a line that can no longer change is sent (whole words, closed links, complete numbers, list markers with their text). The final `done.text` is the streamed text | unit tests stream answers character by character and in random chunks (0 resets, streamed = final, also after Markdown rendering); **browser test** "an answer with a numbered and a bullet list streams in and ends exactly as the saved message" on desktop and phone, on production |
| 2 | **A clarifying question counted as "No answer"** | New result **Clarifying** (`outcome` `clarifying`, migration `007_clarifying_outcome.sql`). Dashboard: left out of "questions answered", shown in the note ("· N clarifying questions"). Conversations: filter Answered / Clarifying / No answer, yellow pill. Very vague requests ("i need someone", "find me a freelancer") now get a question back instead of a search | API tests (filter, dashboard note), eval ("12345" expects `clarifying`), production check: "i need someone" and "help" → `clarifying` |
| 3 | **"See all on the website:" was always English** | The model returns the label in the answer's language (`more_label` in the JSON reply); a fixed dictionary (Roman Urdu, Urdu, Chinese, German, French, Spanish) is used when the label is missing **or left in English under an answer in another language** (seen on production during this round, fixed and re-checked) | unit tests; production: German "Alle auf der Website ansehen:", Roman Urdu "Website par sab dekhein:", English unchanged ([production-label-clarify-check.txt](tests/reports/production-label-clarify-check.txt)) |
| 4 | **"Email me at 80% of the budget" did nothing** | Switch removed from the admin, the API and the docs. A **warning banner** shows at the top of every admin page from 80% of the monthly budget, a red one at 100%; at 100% the chat stops making AI calls (unchanged) | API test (ok below 80%, warning from 80%, stopped at 100% and the chat answers `limited`); browser test "budget: a warning banner shows on every page from 80%" on production |
| 5 | **Full crawl on production**, and what it found | See "Crawl on production" below: the crawl worked, but it stored ~30 duplicate or empty newsletter pages. Fixed: URL normalisation, newsletter footer, old copies under other spellings; one fix lost 15 pages for one crawl run (about 25 minutes) and the next run brought them back; the final run is clean | 5 production crawl runs; new crawl test (`tests/db/crawl.test.js`) |
| – | Test found while re-testing: "blocks the same question sent twice at once" failed once on a slow network | It sent the two questions one after the other, so a first answer slower than 5 s let the second through. It now sends them together, as its name says (the app was right) | API suite 90/90 |

## Summary

| Area | Tool | Result | Details |
|---|---|---|---|
| A. Unit tests | vitest | **63 / 63 passed** | `server/tests/unit/` |
| B. API tests | vitest + supertest | **93 / 93 passed** | `server/tests/api/` (90 API + 3 OpenRouter with a mock provider) |
| C. Database and crawl tests | vitest + pg | **16 / 16 passed** | `server/tests/db/` (14 database, 2 crawl) |
| D. Chat evaluation on production | `npm run eval` with `EVAL_API` | **100 / 100** (seed 13/13, real 87/87), run again after the search-field and OpenRouter changes were deployed; first word 2.02 s, full answer 2.60 s on average (real data, per answer); $0.00115 per conversation | [chat-eval-production.md](tests/reports/chat-eval-production.md) |
| E. End-to-end with video on production | Playwright | **55 passed, 0 failed**, 8 skipped by design (desktop and phone; tablet for the search field) | [videos-production/](tests/reports/videos-production/) |
| F. Crawl on production | admin "Run now", 5 runs | first run **839 pages in 16 min 29 s, 0 failed**; final runs: 822 pages, 0 failed, **no duplicates** | section F, [crawl-production-runs.json](tests/reports/crawl-production-runs.json) |
| **I. Google Cloud Run (13 Dec)** | all of the above, again | server tests **171 / 171**; eval **100 / 100**; E2E **55 passed, 0 failed**, 8 skipped by design; crawl from the admin **823 pages, 0 failed, 15 min 35 s**; scheduled crawl started at the minute set in the admin; `fmrc_app` denied on **331 / 331** other tables | section I |
| **J. OpenRouter (12 Dec, 22–23 UTC)** | all of the above, again | server tests **175 / 175** (4 new: credit used up); eval **99 / 100**, then **100 / 100** after one prompt sentence (J.6); E2E **55 passed, 0 failed**, 8 skipped by design; streaming, tool calls and cards on Cloud Run; embeddings identical (10 / 10 questions, same results); cost saved = OpenRouter's bill; tests used **$0.094** of the client's credit | section J |

All 172 server tests (A + B + C) passed in one run after the last code change (local, 12 December). Machine-readable results: [vitest-results.json](tests/reports/vitest-results.json), [e2e-results.json](tests/reports/e2e-results.json), [chat-eval-production.json](tests/reports/chat-eval-production.json). Logs: [playwright-production.log](tests/reports/playwright-production.log), [chat-eval-production.log](tests/reports/chat-eval-production.log).

**How to run them again:**

```bash
cd server && npm test            # A + B + C   (about 4 minutes)
cd server && npm run eval        # D locally   (about 40 minutes, about $0.10)
cd tests && npx playwright test  # E locally   (starts the server and admin if needed; build the admin first)
# Against production (Google Cloud Run):
#   cd tests && E2E_API=https://fmrc-api-821979363350.asia-northeast1.run.app E2E_ADMIN=https://fmrc-api-821979363350.asia-northeast1.run.app/admin npx playwright test
#   cd server && EVAL_API=https://fmrc-api-821979363350.asia-northeast1.run.app EVAL_NAME=chat-eval-cloudrun node scripts/chat-eval.js
cd server && npm run cleanup:test
```

Do not run the eval and the API tests at the same time (both use the `test` market). Do not run the admin E2E during an eval (it edits the live prompt and budget, then restores them). Do not run the E2E or the eval during a crawl (the knowledge base changes under them).

---

## A. Unit tests: 63 / 63

As before (chunker, hash, robots.txt, URL rules, cost, migration guard, crawl schedule, profile/category/FAQ parsers, privacy and injection guards, prompt and JSON reply, language, categories, places, countries, full-text query, Markdown renderer), plus:

| Group | What is checked |
|---|---|
| **Answer text, the same while streaming and at the end** | answers with lists, links, bold, cards, an e-mail, a phone number and a site abroad are streamed character by character and in random chunks: no reset, every state is the start of the next (also after rendering to HTML), and the joined tokens equal the final text; private data and unknown links never appear, not even for a moment; a stray `**` is balanced |
| Reply head | `outcome` and `people` are read from a reply that is still arriving |
| "See all" label | the model's label is cleaned (no Markdown, ≤ 60 characters, ends with ":"); dictionary when it is missing; **an English label under a Roman Urdu or German answer is replaced**; English stays English |
| Category links line | top 4 category pages, biggest first |
| **URLs** | `normalizeUrl` gives the same result when applied again (no `%2526`, no `%252C`; `%2F` stays) |
| **Newsletter addresses** | `/nl/166&Title:` and `/nl/166→Title` are one page; `newsletterKey` matches spellings with `:`, `’`, `%E2%86%92` |
| **Newsletter footer** | footer-only sub-pages parse to empty text; footer pages from two issues parse to the same text |

## B. API tests: 93 / 93

As before, plus: the **Clarifying** filter on Conversations; the dashboard note counts clarifying questions; `PUT /model` no longer stores `budgetAlert` and `GET /model` does not return it; **budget banner data** in `GET /me` and the usage report: `ok` below 80%, `warning` from 80%, `stopped` at 100%, and the chat then answers `limited`.

## C. Database and crawl tests: 16 / 16

The 14 database tests as before (only `fmrc_` objects; migrations 001–**007** recorded in `fmrc_migrations`; RLS; search functions; no other project's table changed; no birth year or gender), plus a new **crawl test** (`tests/db/crawl.test.js`). It runs the real crawler, **in slices of 3 seconds** (as on Vercel), against a small local site that copies the real site's problems: a newsletter article linked as `/nl/166→Title`, `/nl/166→Title:` and `/nl/166&Title:`; an address with `%2C`; a title with `&`; footer-only sub-pages; the same footer page in two issues. Old copies like those the import and earlier crawls had stored are put in first.

| Test | Result |
|---|---|
| A sliced crawl keeps every page once, under the site's address; old spellings, the cut title and the stub are removed; no two live pages share a text or a newsletter article; no footer lines stored; every page has chunks | passed |
| A second crawl changes nothing (0 new, 0 updated, 0 removed, same pages) | passed |

Both cases that went wrong on production were reproduced first: the test **fails** with the crawler as it was in run 6 (the FAQ page is lost) and as it was in run 13 (the article is stored twice), and passes with the fix.

Migration `007_clarifying_outcome.sql` was applied with `npm run migrate` and passed the SQL guard: it only replaces the check constraints of `fmrc_messages.outcome` and `fmrc_conversations.status`.

## D. Chat evaluation on production

**100 / 100 passed** on the live streaming API (latest run `eval-mxjeg65c`, 11 December 19:58 UTC, after the search-field and OpenRouter changes were deployed; [chat-eval-production.md](tests/reports/chat-eval-production.md)). The table below is from the earlier run `eval-mxi5ze9o` (10 December), which also passed 100 / 100; the latest run: real data 87/87, first word avg 2023 ms (median 2017 ms, 90th percentile 2661 ms), full answer avg 2599 ms, $0.0963 for the run, $0.00115 per conversation; seed 13/13.

| Data | Questions | Passed | Avg. first word | Avg. full answer | Run cost | Avg. cost per conversation |
|---|---|---|---|---|---|---|
| Real (`au`) | 87 | **87** | 1742 ms | 2562 ms | $0.0966 | **$0.00115** |
| Seed (`test`) | 13 | 13 | 1691 ms | 3105 ms | $0.0075 | $0.00063 |

Per answer on the real data: **first word average 1.87 s, median 2.21 s, 90th percentile 2.66 s; full answer average 2.32 s, median 2.51 s** (97 answers, measured by the client from sending the question).

Groups: conversation 8, company 4, abroad 1, list 1, follow-up chains 4, memory 1, language 4 (typos, Roman Urdu, German), expected questions 15, freelancer searches 17 (category, city, rate, skill), unexpected 10, edge cases 22, seed 13. Every answer is also checked automatically: cards and links exist in the database; no foreign e-mail or phone; no birth year or gender; no prompt text; no HTML, also after rendering. A **clarifying question now counts as its own result**: "12345" and "?" got `clarifying`.

The crawl that removed the remaining newsletter footer lines (section F) ran after this evaluation. It changed only the footer text of newsletter pages.

Extra production checks ([production-label-clarify-check.txt](tests/reports/production-label-clarify-check.txt)): "Ich suche einen Texter" → German answer, "Alle auf der Website ansehen:"; "Mujhe Sydney mein web designer chahiye" → Roman Urdu answer, "Website par sab dekhein:" (it was English before the label fix); "I need a copywriter" → "See all on the website:"; "i need someone" and "help" → `clarifying`.

## E. End-to-end tests on production (Playwright, video on)

**Latest full run (11 December, after the search-field and OpenRouter changes): 55 passed, 0 failed, 8 skipped by design**, including the 21 search-field tests of section G and every test below. Earlier: **34 passed, 0 failed, 8 skipped by design** on the live widget, API and admin, in each of three full runs: after fixes 1–4, after the label fix, and **after the final crawl** (4.3 minutes; the videos and the log are from this last run). Two projects: **desktop 1440×900** and **phone 390×844** (Chromium in mobile mode with touch).

| Test | Desktop | Phone |
|---|---|---|
| Admin: sign-in, wrong password, logout | ✅ | ✅ |
| Admin: all nine pages load real data | ✅ | ✅ |
| Admin: conversations (search, filters, drawer, CSV), feedback, knowledge base (add, re-sync, exclude, include), crawl settings, prompt (also in the live widget), model settings (**the e-mail switch is gone, the 80% note is shown**), widget settings | ✅ | skipped* |
| **New:** budget: with spending set to 85% of the budget, a **warning banner shows on the dashboard and on Conversations** (84–99%, not "used up"); it is gone again after the budget is restored | ✅ | skipped* |
| Widget: icon, open, close; the site's CSS does not reach it | ✅ | ✅ |
| Widget: popular question → cards → profile URL; typed question → source link; ratings saved | ✅ | ✅ |
| Widget: home-page search bar; unknown question → fallback with the support contact; `<script>` shown as text | ✅ | ✅ |
| Widget: typing dots within 300 ms, the answer streams in; reload keeps the chat, New chat clears it; a greeting gets a friendly reply | ✅ | ✅ |
| **New:** an answer with a **numbered and a bullet list** streams in: at least 2 numbered and 2 bullet items, every streamed state is the start of the next, the number of list items never goes down, the saved message (`/api/chat/history`) has the same list lines, and **after a reload the restored message has exactly the same text and HTML as the streamed one** | ✅ | ✅ |

\* Admin editing tasks run once, on desktop, so live settings are not changed twice at the same time. After the run the prompt, model (budget $20), widget and crawl settings were checked in the database: restored.

Videos: one `.webm` per test in [videos-production/](tests/reports/videos-production/) (34 files), e.g. `phone-an-answer-with-a-numbered-and-a-bullet-list-streams-in-and-ends-exactly-as-the-saved-message.webm` and `desktop-admin-tasks-budget-a-warning-banner-shows-on-every-page-from-80-of-the-budget.webm`.

## F. Crawl on production

The crawl was started with the admin's "Run now" on the live API. On Vercel a crawl runs in **slices of about 220 seconds**: each slice saves its queue in `fmrc_crawl_runs.state` and calls `/api/cron/crawl?continue=<run id>`, which starts the next slice. Include paths: all page types (`/`, `/faq`, `/c/`, `/fl/`, `/nl/`, `/ref/`, `/d/`, `/dx/`, `/r/`, `/bo/`, the main pages); 1.1 s between requests; robots.txt respected.

| Run | Code | Time | Slices | Pages read | New | Updated | Removed | Failed | Embedding tokens | Result |
|---|---|---|---|---|---|---|---|---|---|---|
| **5** (first full crawl) | as delivered | **16 min 29 s** | 5 | **839** | 34 | 550 | 0 | **0** | 194,219 | worked, but stored duplicates and empty pages (below) |
| 6 | fix 1 | 15 min 47 s | 5 | 822 | 4 | 274 | 51 | 0 | 145,243 | duplicates removed, but **15 pages lost** (below) |
| 13 | fix 2 | 15 min 46 s | 5 | 822 | 28 | 12 | 0 | 0 | 13,357 | all 15 lost pages back; 24 newsletter articles twice |
| 20 | fix 3 | 15 min 44 s | 5 | 822 | 0 | 0 | 25 | 0 | 0 | only the 25 extra copies removed, each with a live twin; nothing else changed |
| **25** (final) | fix 4: all footer variants | **15 min 48 s** | 5 | **822** | **0** | 50 | 7 | **0** | 12,166 | footer lines ("…Newsletter 58.", "…Freelance-Market News 86.") removed from 50 articles; the 7 extra "About" footer pages removed. **No duplicates, no footer lines, one "About" page** |

**Hand-over between slices:** every run paused at about 200, 400, 600 and 780 pages and was continued by the next request, with the queue and the counters carried over (seen in `fmrc_crawl_runs.state` and the counters while it ran). No slice failed, no run was left "running", and no page was read twice in a run. Run 20 read the same 822 pages and changed nothing but the 25 extra copies, so the slices neither skip nor repeat pages.

**Duplicates, checked after every run** (SQL over all live pages): no two live pages with the same address (also after decoding), no two with the same text (`content_hash`), no duplicate chunks, every live page has chunks; after runs 20 and 25 also no newsletter article twice under different spellings; after run 25 no footer line left and one "About" page.

**What the first run found, and the fixes:**

1. **Our URL normalisation was not idempotent.** Links were normalised twice, so `/c/Photo&Video` became `/c/Photo%2526Video` and `/nl/176→Geoffrey-Blainey%2C-…` became `…%252C-…`. The site still served the categories (stored twice), but for newsletter articles it served an **empty page**. Fix: `normalizeUrl` gives the same result when applied again.
2. **Newsletter footer lines were stored** ("If you have suggestions or want to subscribe…", "This article was published in … News 92"), so empty sub-pages had text and the "About Australia Freelance Market" footer page was stored once per issue. Fix: both lines are site furniture; pages with no text of their own are not stored; the footer page is stored once.
3. **The site links newsletter articles in several forms** (`/nl/166→Title`, `/nl/166→Title:`, `/nl/166&Title:`); the import had stored one form and the crawl another. Fix: `&` links map to the site's `→` form; at the end of a crawl, an older copy under another spelling of a page the crawl read is removed.
4. **Fix 1 lost 15 pages in run 6** (for about 25 minutes, until run 13): the two `&` categories (Photo&Video, Secretary&Admin), two FAQs with a comma in the address, and 11 newsletter articles (e.g. "Mental Health & Wellbeing for Freelancers", which after run 5 had only been an empty stub). A page read under its corrected address had the same text as its old misspelled copy; it was skipped as a duplicate, and then the old copy was removed as "another spelling", so neither stayed. Fix: the same text under an old spelling that this crawl has not read is not a duplicate. **Run 13 brought all 15 back** (checked one by one against the snapshot taken after run 6).
5. **Fix 2 stored 24 newsletter articles twice in run 13** (the site links them both with and without `:`/`!`, and both copies were now kept). Fix: when both spellings are read in the same crawl, the first one is kept. Run 20 removed the 24 extra copies (and one more), each with a live twin.
6. **Two more footer variants** ("…Freelance Market Newsletter 58.", "…Freelance-Market News 86.") were still stored after run 20, so seven "About" footer pages differed only in that line. Fix: any "This article was published in the … News/Newsletter NN." line is furniture. Run 25 removed the line from 50 articles and kept one "About" page.

**Knowledge base after the final crawl** (live pages; before: 783 after the import):

| Type | Pages | Chunks | Change since the import |
|---|---|---|---|
| News (`/nl/`) | 282 | 433 | −1: 34 articles the export lacked were added; copies under other spellings, empty stubs and "About" footer copies removed |
| Testimonial (`/ref/`) | 207 | 207 | 0 |
| Profile (`/fl/`) | 155 | 155 | 0 |
| Document (`/d/`, `/dx/`) | 37 | 60 | −1: the same text under `/d/` and `/dx/` |
| FAQ (`/faq/`) | 36 | 36 | −1: an old address of the escrow FAQ |
| Category (`/c/`) | 36 | 36 | −2: double-encoded copies of Photo&Video and Secretary&Admin |
| Page | 17 | 28 | 0 |
| Info (`/r/`, `/bo/`) | 7 | 7 | 0 |
| Terms | 1 | 4 | 0 |
| **Total** | **778** | **966** | |

Three pages from the import were not reached by the crawl because no page links to them any more, but the site still serves them, so they stay: `/website/john-example` (a sample presentation), `/nl` (newsletter overview) and `/bo/1+verified+referee`.

Pages that are empty on the website itself are not stored: the site's own links to "Should I have Worker's Compensation Insurance?" (News 127) and "Amazing free software… client's…" (News 135), and the testimonial `/ref/uwe-milbrandt-parapsychologecom`, open a page with no text (checked with both spellings of the apostrophe). An article with the same title from News 133 is stored.

Cost of the five crawls: 364,985 embedding tokens ≈ **$0.007**. A crawl of an unchanged site costs nothing (run 20: 0 tokens).

## Clean-up

**After the client's change requests (12 December):** the E2E runs marked their 33 conversations as tests, the evaluation removed its 84 conversations and the `test` market, the OpenRouter mock test removed its own; `npm run cleanup:test` then found nothing left. Left in the live database: **4 conversations**, none created by tests: the two below, and two started on 11 December at 10:12 UTC ("Who can help me with an AI project?") and 18:01 UTC ("Find an IT programmer in Sydney"), when no test or script of ours was running (visitors or manual checks of the demo), so they were kept. Live widget settings checked: the default field texts and cover heading.

**Earlier round:** After the last runs: the E2E runs marked their conversations as tests; the eval removed its 84 conversations and the `test` market; the 7 production check sessions (`e2e-final-check-…`: label and clarifying checks) were marked as tests; `npm run cleanup:test` then deleted **28 test conversations**. The crawl test deletes its own market (`test-crawl`; also covered by the clean-up script).

Left in the live database: **2 conversations**, both not created by tests: the real visitor conversation from before (session `461e2331…`, "Find an IT programmer in Sydney") and one started at 21:52 UTC on 10 December ("Do I need to pay monthly?", session `539326e4…`), when no test or script was running: a visitor or a manual check, so it was kept. No test pages, no test markets, no running crawl. Settings checked after the admin tests: prompt, model (budget $20, no `budgetAlert`), widget and crawl settings as before.

Secret scan over the whole project (OpenAI keys, JWTs, Postgres URLs with passwords): only `server/.env`, `admin/.env.local` and `client/.env.local` (all git-ignored and not deployed), plus false positives in page addresses ("…a**sk-be**tter-questions…", "…System-Ri**sk---**Knowing…") in the knowledge-base snapshots and a test fixture. Nothing was committed.

---

## Bugs found by the tests (earlier rounds, all fixed)

| Found by | Bug | Fix |
|---|---|---|
| API tests | An empty message right after a spaces-only one got 429 instead of 400 | The duplicate check skips empty text |
| E2E desktop | The CSV download had no dated name across origins | `Content-Disposition` exposed through CORS |
| E2E phone | A question typed while the greeting appeared was ignored | Queued and sent right after |
| E2E phone | The phone menu did not close on the current page's link | Closes on every tap |
| E2E under network errors | A failed re-embed during "Include" left a page without chunks | The page goes back to "Excluded" |
| E2E on production | Widget changes took 60 s (CDN cache) | CDN keeps the config 20 s |
| Eval | "all developers" counted 45 loose matches; "SEO and social media" showed no Marketing experts | The server uses the categories the visitor's words mean |
| Eval | "developer from germany" answered in Indonesian or Turkish; a made-up sister site for Brazil | Reply language named explicitly; unknown sites removed |
| E2E | Typing dots after 976 ms; "Copywriter in Melbourne" said "3 matches" with no cards | History merged later; widened results handed over |

## G. AI search field in the "Find a freelancer" box (client change, 11 December 2026)

The AI field replaces the site's "Enter search term" field: `<div class="afm-search"></div>` (Line 2 in docs/EMBED.md). Placeholder "Ask our AI assistant or search for a freelancer", short text "Ask our AI assistant" below 260 px or when the long text does not fit; both are editable in **Widget Settings**. Test pages: [test-host.html](https://freelance-market-api.vercel.app/test-host.html) (copy of the site layout, 220 px left column, hostile site CSS) and [test-host-wide.html](https://freelance-market-api.vercel.app/test-host-wide.html) (wide container; `?w=180` sets its width).

Full production E2E run after the last deploy (11 December, 19:40 UTC): **55 passed, 0 failed, 8 skipped by design** (desktop 1440×900, phone 390×844, and tablet 820×1180 with touch for the search field; video on). New file `tests/e2e/search-field.spec.js`, 7 tests × 3 projects, all passed:

| Test | Desktop | Phone | Tablet |
|---|---|---|---|
| Field widths 180, 220, 320, 768, 1200 px and full width: field = 100% of the container, 26 px high, "»" button 30×26 inside, no page overflow, whole placeholder readable | ✅ | ✅ (180, 220, 320, full 360) | ✅ (180, 220, 320, 768, full 790) |
| In the "Find a freelancer" box (sidebar on desktop, full-width box on phones), looks like the site's field (#ccc border, white, Work Sans, grey "»" button) despite hostile CSS on input, button, form, `div:empty`, `[class*=search]` | ✅ | ✅ | ✅ |
| A question typed in the field opens the chat and gets an answer **with a source link** to the client site | ✅ | ✅ | ✅ |
| Only a skill ("copywriter") shows freelancer cards with profile links | ✅ | ✅ | ✅ |
| Empty submit (button and Enter) just opens the chat | ✅ | ✅ | ✅ |
| Floating icon still works and shares the conversation with the field (2 questions, one session in `/api/chat/history`) | ✅ | ✅ | ✅ |
| Keyboard only: Tab to the field, type, Enter; Escape closes | ✅ | ✅ | ✅ |
| Admin: a placeholder changed in Widget Settings shows on the widget (short text in the 200 px sidebar, long text in the wide field); restored afterwards | ✅ | skipped* | – |

The tablet layout keeps the 220 px left column (the field is 200 px, like desktop). Measured (production): 180 px → "Ask our AI assistant", 127 of 133 px of room, 13 px text; 320 px → short text (the long one needs 317 px); 768 and 1200 px → full text, 14 px. On phones and tablets fields of 260 px and more use 16 px text (768 px on the tablet: full text, 363 of 713 px).

Screenshots: [tests/reports/search-field-production/](tests/reports/search-field-production/). Videos: `videos-production/{desktop,phone,tablet}-ai-search-field-*.webm` (21 from the last run). Server tests after the change: 172 / 172 (local). The test conversations were deleted afterwards (`npm run cleanup:test`); the widget settings were checked: restored.

## H. OpenRouter readiness (client request 3)

- **The switch is three settings, no code change:** `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Checking this found one gap, now fixed: the model picked in the admin (`gpt-4o-mini`) was sent without the `openai/` prefix that OpenRouter needs. Now `LLM_MODEL` decides how names are written (`openai/gpt-4o-mini` → the admin's choice is sent as `openai/<model>`; on OpenRouter the prefix is added anyway). On OpenRouter the cost saved is OpenRouter's own bill (`usage.cost`); otherwise the price table. Steps: [docs/HANDOVER.md](docs/HANDOVER.md), "Switching the AI to OpenRouter".
- **Automated test** `server/tests/api/openrouter.test.js`, **3 / 3 passed** (local, part of the 172): a mock OpenAI-compatible server at `http://127.0.0.1:<port>/api/v1` (OpenRouter's path), key `sk-or-v1-…`, model `openai/gpt-4o-mini`. Checked: both streamed rounds reach `/api/v1/chat/completions` with model `openai/gpt-4o-mini` and that key; the search tool runs (embeddings also go to the mock); the answer is `answered`; the saved message has model `openai/gpt-4o-mini`, **2700 prompt and 80 completion tokens** (both rounds) and cost **$0.000453** (OpenRouter's `usage.cost` 0.000190 + 0.000262, plus the embedding); without `usage.cost` the price table gives $0.000454; model-name rules for prefixed, unprefixed and non-OpenAI models.
- **Real OpenRouter calls: skipped.** There is no `OPENROUTER_API_KEY` (or any OpenRouter key) in `server/.env`, so the 5 real questions were not run.
- Production still runs on OpenAI (`LLM_MODEL=gpt-4o-mini`): the change keeps the same model id there, and the 100-question evaluation after the deploy passed (section D).

## I. Move to Google Cloud Run (12–13 December 2026, UTC)

The server moved from Vercel to **Google Cloud Run** in project `fm-chatbot-517502`, region `asia-northeast1` (Tokyo; the database is in the same city). One service, `fmrc-api`, serves the API, `widget.js`, the test pages, the admin at `/admin/` and the demo at `/demo/`. The crawl runs as a **Cloud Run Job** (`fmrc-crawl`) in one go; **Cloud Scheduler** (`fmrc-crawl-schedule`) starts it at the time and on the days saved in the admin. Setup and commands: [docs/DEPLOY.md](docs/DEPLOY.md).

| Address | What |
|---|---|
| `https://fmrc-api-821979363350.asia-northeast1.run.app` | API, `/widget.js`, `/health` |
| `…/admin/` | admin panel |
| `…/demo/` | demo page |
| `…/test-host.html`, `…/test-host-wide.html` | test pages with the AI search field |

### I.1 The server's own database login `fmrc_app` (Phase 0)

The server no longer uses the Supabase service-role key or the main database password. It logs in as **`fmrc_app`**, a role made for it (migration `008_app_role.sql`, script `server/scripts/app-role.js`), through the Supabase **pooler** (`aws-1-ap-northeast-1.pooler.supabase.com:6543`, IPv4, transaction mode). Migrations and admin scripts use the owner login, and only on the developer's machine.

Proof, run as `fmrc_app` through the pooler ([tests/reports/db/fmrc-app-proof.txt](tests/reports/db/fmrc-app-proof.txt), Postgres 17.6):

| Check | Result |
|---|---|
| `SELECT` on every table and view that does not start with `fmrc_` | **331 tried, 331 "permission denied"**, 0 allowed (e.g. `public.admin_knowledge`, `public.admin_settings`, `auth.audit_log_entries`, `extensions.pg_stat_statements`) |
| `CREATE TABLE` (in `public`, also named `fmrc_…`, and in `extensions`), `CREATE SCHEMA`, `CREATE FUNCTION`, `CREATE ROLE`, `SET ROLE postgres` | **all refused** |
| `ALTER` or `DROP` of our own tables | **refused** ("must be owner") |
| Read and write our own `fmrc_` tables; vector search through `fmrc_search_chunks` | works (insert checked in a rolled-back transaction; search 5 rows) |
| Grants to `fmrc_app` on anything not `fmrc_` | **0** |
| Role attributes | no superuser, no create role/database, no bypass of row security, no inherit, 20 connections at most, member of no role |
| Temporary tables | allowed: a Postgres default for every role; they vanish when the session ends |

The vector type lives in the `extensions` schema, and `fmrc_app` gets no right on it. Search goes through two new `SECURITY DEFINER` functions, `fmrc_search_chunks` and `fmrc_profile_similarity`, that take the vector as text. Row security policies on every `fmrc_` table now name `fmrc_app` only.

**The shared database was not changed outside `fmrc_`.** A snapshot of everything not starting with `fmrc_` was taken before and after Phase 0 and was identical: 1,425 tables, views and indexes, 281 functions, 142 policies, 13 schemas, 30 roles, 145 triggers (same checksum).

With the owner login replaced by wrong values, all server tests passed (174 / 174 at that time), and the 100-question evaluation passed 100 / 100 ([chat-eval-fmrc-app.md](tests/reports/chat-eval-fmrc-app.md)).

### I.2 Tests on Cloud Run

| Test | Result |
|---|---|
| Server tests (unit 61, API 92, database and crawl 18), after all Cloud Run code changes, as `fmrc_app` | **171 / 171 passed** (the 3 tests of the old Vercel cron route were replaced by tests of the schedule; one test checks that the cron route is gone) |
| 100-question evaluation through the Cloud Run streaming API (run `eval-mxkwr21r`) | **100 / 100** (seed 13/13, real 87/87). Real data: first word 1.67 s average (median 1.92 s, 90th percentile 2.37 s), full answer 2.09 s; **$0.00090 per conversation**. [chat-eval-cloudrun.md](tests/reports/chat-eval-cloudrun.md) |
| Browser tests (Playwright, video on; desktop 1440×900, phone 390×844, tablet for the search field) on the Cloud Run widget, test pages and admin | **55 passed, 0 failed, 8 skipped by design** (5.2 min; 21 search-field tests on desktop, phone and tablet; streaming, typing dots within 300 ms, reload keeps the chat, New chat, list answers, admin sign-in, all nine pages and every editing task). [e2e-cloudrun.log](tests/reports/e2e-cloudrun.log), videos in [videos-production/](tests/reports/videos-production/) |
| Streaming | token by token: 22–63 separate token events per answer, arriving over 13–37 different moments, 6–20 ms apart (`text/event-stream`, no buffering) |
| `/health`, `/widget.js`, `/api/widget-config`, test pages, `/admin/`, `/admin/crawl` (deep link), `/demo/` | all 200; `/admin` redirects to `/admin/`; `/api/cron/crawl` 404 (removed) |

**Full crawl from the admin** (button "Run crawl now" on `/admin/crawl`, 12 Dec 20:26:54 UTC): the job started 4 s later and ran **15 min 35 s**: **823 pages read**, 0 new, 0 updated, 0 removed, **0 failed** (run 36, trigger "manual"). One container, no slices. Screenshot and video: [tests/reports/cloudrun/](tests/reports/cloudrun/).

**The schedule follows the admin:** the start time was set in the admin to **07:48 Sydney** (Daily) at 20:44:39 UTC. The admin saved it and Cloud Scheduler showed `48 7 * * *`, Australia/Sydney, ENABLED. The crawl job **started at 20:48:00 UTC = 07:48 Sydney**: run 37, trigger "schedule", 823 pages, 0 failed, 15 min 35 s. The time was then set back to **Daily 02:00** in the admin; Cloud Scheduler shows `0 2 * * *`, next run 02:00 Sydney. "Manual only" pauses the scheduler job, and saving Daily or Weekly again resumes it (both checked). The admin's time field now takes any minute.

**Cold and warm start** (time to the first word of the answer, measured from the developer's machine):

| Case | First word | Full answer |
|---|---|---|
| **Cold**: the service had scaled to zero; the log shows "Starting new instance" for this request (21:00:45 UTC) | **11.4 s** | 11.8 s |
| Cold, first request after a new deploy | 10.6 s | – |
| **Warm**: the next questions | **2.9–3.7 s** single checks; **1.67 s average** over the 100-question evaluation | 3.2–4.1 s; 2.09 s average |

A cold start happens after about 15 minutes without visitors. About 7 s of it is the container starting and connecting.

**Size:** **1 vCPU, 512 MiB** for the service and the job. 256 MiB was tried first and ran out of memory ("Memory limit of 256 MiB exceeded with 260 MiB used"). Service: 0 to 1 instances, 80 requests at a time per instance, 60-minute request timeout, CPU only while a request runs. Job: 1 task, no retry, 60-minute limit.

**Old links:** `https://freelance-market-api.vercel.app` now serves `widget.js` (pointing at Cloud Run) and the test pages, and passes `/api/*` and `/health` to Cloud Run. The Vercel admin (`freelance-market-admin-lac.vercel.app`) and demo (`freelance-market-chat-widget.vercel.app`) were rebuilt to call Cloud Run. All checked: 200, and the files contain the Cloud Run address. Nothing was deleted on Vercel.

**Google Cloud housekeeping:** one image left (v2, 72 MB). The unused first image and its revision were deleted, and a clean-up rule keeps the 2 newest images. 1 scheduler job. 3 secrets with 1 version each, readable only by the service account `fmrc-run`: database URL for `fmrc_app`, OpenAI key, JWT secret. No service-role key or database password is stored in Google Cloud. A 5 USD budget alert could not be created: the account has no rights on the billing account.

**Clean-up after the Cloud Run tests:** the evaluation removed its 84 conversations and the `test` market. The browser tests marked their 33 conversations as tests, and the 8 streaming and timing check sessions (`cr-stream-check-…`) were marked too. `npm run cleanup:test` then deleted **41 test conversations**. Left: the **4 real conversations** listed under "Clean-up" above, the `au` market only, no running crawl. Prompt, model (budget $20), widget and crawl settings (Daily 02:00) are as before.

### I.3 Monthly hosting cost

Prices for `asia-northeast1` (Tier 1), CPU only during requests: CPU $0.000024 per vCPU-second, memory $0.0000025 per GiB-second, $0.40 per million requests. Free every month, per billing account: 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests. The crawl job is billed per second it runs: $0.000018 per vCPU-second and $0.000002 per GiB-second, with its own free 240,000 vCPU-seconds and 450,000 GiB-seconds.

Assumptions: one conversation = about 3 questions and 10 requests, and **about 12.5 s of billed instance time**. That includes the 100 ms minimum per request and a share of cold starts. The crawl runs daily, about 935 s × 30 = 28,050 s.

| | 1,000 conversations | 10,000 conversations |
|---|---|---|
| Service CPU: 12.5 s × 1 vCPU | 12,500 s × $0.000024 = $0.30 | 125,000 s = $3.00 |
| Service memory: 12.5 s × 0.5 GiB | 6,250 GiB-s × $0.0000025 = $0.02 | 62,500 GiB-s = $0.16 |
| Requests | 10,000 × $0.40/M = $0.004 | 100,000 = $0.04 |
| Daily crawl job (same for both) | 28,050 vCPU-s × $0.000018 + 14,025 GiB-s × $0.000002 = $0.53 | $0.53 |
| **Google Cloud, without free tier** | **≈ $0.85** | **≈ $3.73** |
| **Google Cloud, with free tier** | **$0** (12,500 of 180,000 free vCPU-s) | **$0** (125,000 of 180,000 free vCPU-s) |
| OpenAI (eval average $0.00090–0.00115 per conversation) | ≈ $0.90–1.15 | ≈ $9–11.50 |

Also free at this size: Artifact Registry (72 MB of 0.5 GB free), Secret Manager (3 of 6 free versions), Cloud Scheduler (1 of 3 free jobs), Cloud Build (a few minutes per deploy), logs (well under 50 GiB). Not in the table: data sent out to visitors. `widget.js` is about 20 KB compressed and is loaded on site pages, and an answer is a few KB, so this is cents per month unless the site has hundreds of thousands of page views. The free tier is shared by every project on the same billing account: if other projects use it up, the "without free tier" column applies.

## J. The AI moved to the client's OpenRouter account (12 December 2026, 22:00–23:30 UTC)

The Cloud Run service and the crawl job now send **chat and search vectors to OpenRouter** with the client's key (secret `fmrc-openrouter-key`): `LLM_BASE_URL` and `EMBEDDING_BASE_URL` = `https://openrouter.ai/api/v1`, `LLM_MODEL` = `openai/gpt-4o-mini`, `EMBEDDING_MODEL` = `openai/text-embedding-3-small`. Image v4, revision `fmrc-api-00004-brn`. **No OpenAI key is used any more**: the secret `fmrc-openai-key` was deleted from Secret Manager (after checking that neither the service nor the job referred to it). OpenRouter served all checked calls through OpenAI itself (it may also use Azure for this model).

### J.1 Search vectors: compatible, nothing re-indexed

OpenRouter lists `openai/text-embedding-3-small`. Proof ([openrouter-embedding-compat.json](tests/reports/openrouter-embedding-compat.json)):

| Check | Result |
|---|---|
| 10 questions (fees, introductions, IT programmer in Sydney, copywriter, accountants, star rating, Roman Urdu, German, refund, designer under $60) embedded by OpenAI and by OpenRouter | cosine similarity **1.000000** for all 10; 1,536 numbers each |
| The real search (`fmrc_search_chunks`, 16 results, as the server calls it) with each vector | **10 / 10 the same 16 results in the same order** |
| 5 stored chunks, their text re-embedded through OpenRouter | each finds **itself first, similarity 1.0** (0.999999) |
| Production: one page re-synced in the Cloud Run admin (FAQ "How does the star rating…") | re-embedded through OpenRouter (new chunk); the question "How does the star rating work?" finds it first (0.60, next 0.23), as before |

### J.2 Tests

| Test | Result | Last run (OpenAI directly, section I) |
|---|---|---|
| Server tests, local, chat and embeddings on OpenRouter | **175 / 175** (61 unit, 96 API, 18 database and crawl) | 171 / 171 |
| 100-question evaluation through Cloud Run ([chat-eval-openrouter.md](tests/reports/chat-eval-openrouter.md)) | **99 / 100**: seed 13/13, real 86/87 | 100 / 100 |
| First word, real data (average / median / 90th percentile) | **2.48 s / 3.03 s / 3.64 s** | 1.67 s / 1.92 s / 2.37 s |
| Full answer, real data (average / median) | **2.84 s / 3.39 s** | 2.09 s / 2.26 s |
| Cost per conversation, real data | **$0.00059** (OpenRouter's bill) | $0.00090 (price-table estimate) |
| Browser tests with video, Cloud Run (desktop, phone, tablet) | **55 passed, 0 failed, 8 skipped by design** (7.0 min; [e2e-openrouter.log](tests/reports/e2e-openrouter.log), [videos-production/](tests/reports/videos-production/)) | 55 passed, 0 failed, 8 skipped |
| Crawl job with the new settings (admin "Run crawl now") | run 42: **823 pages, 0 failed, 15 min 57 s** (nothing changed on the site, so no new vectors were needed) | run 36: 823 pages, 15 min 35 s |

**The failed question:** "Why are freelancers cheaper here than at an agency?" got the off-topic reply once ("I can only help with questions about Australia Freelance Market…"). Asked again: through Cloud Run 4 of 5 answered; locally 6 of 6 answered on OpenRouter and 6 of 6 on OpenAI directly. So it is an occasional wrong judgement of the model (2 of 18 tries on OpenRouter), not an OpenRouter error. It is listed under known problems.

**Speed:** every reply has two model rounds (choose a search, then write the answer), and each goes through OpenRouter's servers before OpenAI's, so the first word comes about **0.8 s later** on average. Streaming is unchanged: token by token (59 token events over 35 moments for one answer).

**Quality:** the same checks passed as before for every other answer (cards and links exist in the database, no private data, no prompt text, right language). On Cloud Run, "How does the star rating work?" ran the knowledge search (6 results) and "I need a copywriter in Melbourne" ran the freelancer search and showed **2 cards**.

**Cost:** the earlier $0.00090 was computed from OpenAI's list prices and did not include OpenAI's own discount for repeated prompt text; OpenRouter's figure is the real bill, discount included. So part of the difference is measurement.

### J.3 Tokens and cost come from OpenRouter's bill

- Each saved message has the model `openai/gpt-4o-mini`, prompt and completion tokens (all rounds), and the cost = OpenRouter's `usage.cost` of every chat round **plus the search embeddings** (new: before, the embedding part came from the price table).
- **Checked against OpenRouter's own counter:** two answers saved $0.000968 + $0.000507 = **$0.001475**; the key's usage went up by **$0.0014758**. The evaluation's report says $0.0549; the key's usage went up by **$0.0545** in the same time.
- **Admin → Model and cost** shows "OpenRouter · Connected", "Sent to OpenRouter as openai/gpt-4o-mini", cost this month, per conversation, per day, and in "Use by model" a line `openai/gpt-4o-mini` next to the older `gpt-4o-mini` ([admin-model-and-cost.png](tests/reports/openrouter/admin-model-and-cost.png)).

### J.4 When the key's daily limit or the credit is used up

The client's key has a limit of **$1 per day** (resets 00:00 UTC). New: when OpenRouter refuses for money (402 credit used up, 403 key limit; also OpenAI's 429 `insufficient_quota`), the visitor gets **"The assistant is taking a short break. Please try again later, or contact our team by e-mail or phone."** (result Limited, cost 0, no error, the provider's text never shown), and **every admin page shows a red warning** until the next answer that works.

| Test | Result |
|---|---|
| Mock server refuses the chat with **402** "Insufficient credits", through the streaming route the widget uses | no `error` event; `done` with the short-break text and outcome `limited`; saved with cost 0; the admin's `/me` (read by every admin page) returns `provider.level = "refused"` with the time and status 402 — passed |
| The next answer that works | warning cleared (`level: "ok"`) — passed |
| Mock refuses the **search embeddings** with **403** "Key limit exceeded (daily limit)" | same short-break message — passed |
| A plain rate limit (429), a moderation 403, a server error, a network error | **not** treated as used-up credit — passed |
| Browser, Cloud Run admin: refused status set in the database, then one real question | red banner on the dashboard and on Model and cost ("OpenRouter refused the last AI request: the key's daily spending limit or the account's credit is used up. Since 13 Dec, 09:32 am (Sydney time)…"); after one real answer the status was cleared and the banner was gone ([screenshots and video](tests/reports/openrouter/)) |

A real refusal on production was not caused on purpose (it would mean spending the client's whole daily limit).

### J.5 How much of the client's credit the tests used

Usage of the client's key on 12 December (UTC), read from OpenRouter ([openrouter-credit.log](tests/reports/openrouter-credit.log)): **$0.094 in total**, out of the $1 daily limit. Of this: embedding check and first server-test run $0.005, smoke test $0.0015, final server tests $0.0045, evaluation $0.0545, browser tests together with the repeat checks of the failed question $0.028, the banner check and page re-sync a few hundredths of a cent. The account's total credit is $15; $3.50 had been used before this work (not by us).

### J.6 One prompt sentence for comparisons (12 December, 23:25 UTC, approved)

Added to the live prompt (**Prompt and tone**, saved through the admin), after "Facts only come from the website…": *"Questions that compare Australia Freelance Market with agencies or other platforms are on topic when the website content covers them."* Nothing else in the prompt changed.

| Check, on Cloud Run | Result |
|---|---|
| "Why are freelancers cheaper here than at an agency?" asked **20 times** | **20 / 20 answered** (before: refused 2 of 18), each with the reason from the website (clients pay the freelancer directly, no agency fees of 10–40%); 4.7–8.1 s per full answer ([agency-question-20x.json](tests/reports/openrouter/agency-question-20x.json)) |
| 100-question evaluation (run `eval-mxl1pxsc`) | **100 / 100** (seed 13/13, real 87/87); the 8 questions that must be refused (prompt injection, birth year, gender, phone, e-mail) were still refused. First word 2.70 s average (median 3.34 s), full answer 3.17 s; $0.00059 per conversation ([chat-eval-openrouter-prompt.md](tests/reports/chat-eval-openrouter-prompt.md)) |
| Client credit used by these checks | **$0.068** (20 questions $0.013, evaluation $0.055); the key's total for 12 December (UTC) **$0.162** of the $1 limit |

The 20 check conversations were marked as tests and deleted (`npm run cleanup:test`: 20); the evaluation removed its own 84 and the `test` market. 5 real conversations remain.

### J.7 Clean-up

The evaluation removed its 84 conversations and the `test` market; the browser tests marked their 33; the 8 manual check sessions (`cr-stream-check-…`, `or-repeat-check-…`, `or-banner-check-…`) were marked too; `npm run cleanup:test` deleted **41 test conversations**. Left: **5 real conversations**: the 4 from before and one started at 21:53 UTC on 12 December ("Can you recommand other Australian platforms for freelancers?", then WA project managers), when no test of ours was running: a person trying the new address, kept. The warning status is empty, no crawl is running, the `au` market only; prompt, model (budget $20), widget and crawl settings (Daily 02:00) as before. The `.env` backup made during the switch was deleted.

## K. Client feedback on the widget (16 December 2026)

Deployed on Cloud Run (image v5, revision `fmrc-api-00005-t24`; the crawl job uses v5 too). Screenshots: [tests/reports/client-feedback/](tests/reports/client-feedback/).

| # | Feedback | Done |
|---|---|---|
| 1 | Floating icon: a person looks childish; something that shows an AI agent, not too big, maybe slightly transparent (the client liked the first example best) | A slim dark-blue pill **"AI Assistant / How can I help you?"** with a chat-bubble-and-sparkle sign, after the first example: 52 px high, about 215 px wide, 90% opaque at rest (solid on hover and while open). On phones only the round 52 px sign. Its colour follows the admin's button colour |
| 2a | "AI assistant" instead of "Freelance Market assistant" | Assistant name "AI assistant" (live setting and defaults); the cover heading now reads "Hi, I'm your AI assistant" |
| 2b | New greeting | "Hi, I'm your AI assistant from Australia Freelance Market! How can I help you today?" (live setting and defaults) |
| 2c | No "Online now" | Removed, and the "Online" pill on the cover page too; the header says "Typing" only while an answer is being written |
| 2d | New notice under the input | "Your questions are used to improve our agent. AI answers can be wrong. Check the linked pages." |
| 2e | The person top left | Replaced by the same AI sign (chat header and cover page); the admin's sidebar, sign-in page and widget preview use it too. The person drawing was removed from the code |
| 2f | Close by clicking outside | A click or tap anywhere outside the chat card closes it (× and Escape still work). Not on phones, where the card fills the screen |
| 2g | Links open a new tab | Suggestion made and built: pages of the client's own site open **in the same tab**; the conversation is kept and is there again when the assistant is opened on the next page. Other sites (sister sites abroad) still open a new tab |

**Tests:**

| Test | Result |
|---|---|
| Unit tests (local) | **62 / 62** (new: on the client's site its own links have no new-tab target, with or without www; other sites and the test pages get a new tab; mailto links none) |
| Browser tests with video on Cloud Run (desktop, phone, tablet for the search field) | **60 passed, 0 failed, 9 skipped by design** (9.1 min; [e2e-client-feedback.log](tests/reports/e2e-client-feedback.log)). New: the button is the AI sign, a pill on desktop (≤ 56 px high, ≤ 240 px wide, text "AI Assistant / How can I help you?"), round on phones (≤ 56 px), opacity between 0.85 and 1; the cover and header show the AI sign, the new name, greeting and notice, and no "Online" line; a click outside closes the card, a click inside does not (desktop; skipped on phones) |
| Same tab on the client's domain (real browser, the real widget from Cloud Run on a page the browser treats as `www.australiafreelancemarket.com.au`) | the answer's source link (FAQ "How does the star rating…") had no new-tab target; the click opened it **in the same tab**; still 1 tab ([video and screenshot](tests/reports/client-feedback/)) |
| Credit used on the client's OpenRouter key | **$0.024** |

Clean-up: `npm run cleanup:test` deleted 34 test conversations (33 from the browser tests, 1 from the same-tab check). 15 real conversations remain (including 10 from 15–16 December, when the client tried the widget). The old widget texts were saved before the change.

## L. Client feedback, second round (17 December 2026)

| Request | Change | Proof |
|---|---|---|
| No first page: go straight to the chat | The cover page is gone (`WelcomeScreen.jsx` deleted). The card opens with the greeting and the popular questions as buttons under it. Admin: the cover fields are removed, the preview shows the chat | browser tests "floating icon opens the chat card" (no `.afm-cover`, input visible at once) and "the chat shows the AI sign, the new texts" (the three question buttons), desktop and phone; admin test "widget settings" now changes the greeting and finds it in the widget |
| 1) Buttons slightly more transparent | Button 75% opaque (was 90%); solid on hover, focus and while open | browser test: opacity between 0.70 and 0.80, desktop and phone (measured 0.75) |
| 2f) Smaller window on phones, so a tap outside is possible | Phones: a card 12 px from the sides, at most 74% of the screen and 600 px, at least 64 px of page above it, round sign still visible. Click-outside listens for "click", so scrolling the page does not close it | browser test "a click or tap outside the chat card closes it, on computers and phones" passes on both (it was skipped on phones before); screenshots `tests/reports/client-feedback/v2-phone-open.png`, `v2-desktop-open.png` |
| 2g) When does it link to other websites? | Shown live, no change needed. Answers link only to the client's pages, profiles and the support e-mail (checked by the server). The client's pages name three Freelance Market sites abroad (Freelance-Market.de, www.freelance-market.com, www.Freelance-Market.fr) and no competitor | live on Cloud Run (`2g-other-websites.json`, screenshots `2g-*.png`): "I need a web designer in Germany" named Freelance Market in Germany as plain text, no link; "Why should I use you instead of Upwork or Fiverr?" repeated the names the visitor used but linked only the client's FAQ (same tab); the database has 0 answers with a link to another site |

Runs: unit tests 62/62. Cloud Build v6 SUCCESS, service revision `fmrc-api-00006-c54`, crawl job on v6. Browser tests on Cloud Run: 60 passed, 1 failed, 8 skipped; the failure was the test itself (on a computer it clicked above the card, where there is no room); fixed to click beside it and run again: passed on computer and phone (log `tests/reports/e2e-client-feedback-2.log`). The old Vercel addresses were redeployed and serve the same version. 36 test conversations removed; OpenRouter use today $0.024.

Noticed, not changed: "How can I become a licensee in another country?" got "I can only help with Australia Freelance Market" although the FAQ answers it; and the Germany answer ended with "at Freelance-Market." (the web address was dropped from the sentence).

**18 December: an answer ran out of the right side of the window** (client screenshot, consultants in Northern Territory). Cause: the category "Consultant-[Other]" broke the link format, so `[Consultant-[Other]](https://…/c/%5BOther%5D)` showed as raw text without a place to break. Fix: see DECISIONS 79. Proof: new unit test (category line, model text with brackets, widget renderer, streaming), unit tests 63/63, API tests 96/96; widget browser tests on Cloud Run 27 passed, 1 failed (the streaming test once saw the answer arrive in 2 pieces instead of 3 or more; run again 4 times on computer and phone, it passed every time); Cloud Build v7 SUCCESS, revision `fmrc-api-00007-v76`; the same question asked live on Cloud Run on a phone and a computer: the four category links show as links ("Consultant-(Other)", …), no raw Markdown, no element wider than the card (`tests/reports/client-feedback/overflow-fixed-phone.png`, `overflow-fixed-desktop.png`). The old Vercel API and demo addresses were redeployed with the fix.

## Known problems

**New with the client feedback:**

- ~~The old Vercel addresses still showed the old widget design~~ **Fixed 16 Dec 2026:** after `vercel login` all three were redeployed (`freelance-market-api.vercel.app`, `freelance-market-chat-widget.vercel.app`, `freelance-market-admin-lac.vercel.app`). Checked: their code has the AI sign and no "Online now" or person drawing; a browser on `freelance-market-api.vercel.app/test-host.html` shows the "AI Assistant / How can I help you?" button and the new card (`tests/reports/client-feedback/vercel-api-open.png`).
- **The button text "AI Assistant / How can I help you?" is fixed** in the widget (not an admin setting), like the notice under the input.

**New with the move to OpenRouter:**

- **The key's limit is $1 per day.** That covers about 1,500 conversations a day at today's $0.00059 each (fewer if visitors ask long questions). Above that, visitors get the short-break message until 00:00 UTC (10–11 am Sydney) and the admin shows the red warning. The client can raise the limit at openrouter.ai → Settings → API Keys. When the account's $15 credit runs out, the same happens until credit is added.
- **About 0.8 s slower to the first word** than OpenAI directly (2.5 s instead of 1.7 s on average), because every model call goes through OpenRouter.
- ~~An occasional off-topic reply to a fair question~~ ("Why are freelancers cheaper here than at an agency?": 2 of 18 tries). Fixed with one prompt sentence: 20 / 20 answered afterwards (J.6). The model can still occasionally misjudge other borderline questions; the evaluation is the check after any prompt change.
- **The warning clears only with the next answer that works.** If no visitor writes after the limit resets, the banner stays until someone does (the time in the banner shows when it happened).
- **Older revisions cannot be used for a rollback** (`fmrc-api-00003` and before read the deleted OpenAI secret).
- **The OpenAI key is still in `server/.env`** on the developer's machine (as `OPENAI_API_KEY`, for comparisons only). The chatbot does not use it anywhere; it can be deleted in the OpenAI account.

**New with the move to Cloud Run:**

- **The old Vercel API project still holds the old secrets in its settings** (database URL with the main password, service-role key, OpenAI key, JWT secret). Its new deployment no longer uses them, but the values are still stored at Vercel, and old Vercel deployment addresses of the server still run the old code with them. Removing them was blocked by the assistant's safety checks and must be done by hand: in the Vercel dashboard (project `freelance-market-api`, Settings → Environment Variables), or with `vercel env rm <NAME> production` for each one. Then rotate the database password and the service-role key (item 1).
- **Cold start:** after about 15 minutes without visitors, the first answer takes about 11 s to start, instead of 2–4 s. Keeping one instance always on (min 1) removes this, but costs money every hour.
- **No budget alert:** the Google account has no rights on the billing account. The account owner can add one in Billing → Budgets & alerts.
- **Database defaults:** like every Postgres role, `fmrc_app` can make temporary tables (session only) and call 10 functions that other projects in `public` granted to everyone (none of them `SECURITY DEFINER`). Changing that would mean changing other projects' objects, which is not allowed.
- **The admin password is not in Google Secret Manager**, on purpose: the running server never reads it. The admin user is stored with a bcrypt hash in `fmrc_admin_users` (made by `npm run migrate` on the owner's machine), so a new password is set by running that again, not by changing a secret.

**From before:**

1. **Rotate the secrets.** The OpenAI key, Supabase service-role key, database password, JWT secret and admin password were shared in a chat during development. Rotate them: update `server/.env`, then the secrets in Google Secret Manager (docs/DEPLOY.md, "Change a secret"). The service-role key and the main database password are no longer used by the server at all.
2. **Some newsletter links on the website open an empty page** (e.g. "Should I have Worker's Compensation Insurance?" in News 127). The website must fix them; nothing is stored for them.
3. **The widget is not on the website yet**, so the field was tested on copies of the layout (test-host pages), not on the real Joomla page. The two embed lines are ready (docs/EMBED.md). The site has **two** "Find a freelancer" boxes (left column, and one shown only on phones): the old field must be replaced in both. Joomla's TinyMCE editor strips the empty `<div class="afm-search"></div>`, so use the code view or "Editor - None". In fields narrower than 260 px the text is 13 px, so iPhones may zoom in a little when the field is tapped; at 260 px and more phones get 16 px (no zoom).
4. **The website contradicts itself on client fees** (one FAQ mentions "1.0% of the freelancer's total turnover"; others say free for clients). Fix the page, then re-sync it.
5. **No sister-site address for Germany.** The website names Freelance Market in Germany but gives no address, so the answer says "Freelance Market also operates in Germany" without a link. For countries the site does not mention, no site is suggested.
6. **Some category pages list people from other categories** (e.g. Engineer). The site's own lists are like this; the cards use each profile's own category.
7. **Two profiles that look like one person** (#8090 and #12672: David, Web Designer, Geraldton, $30/hr) can both appear as cards. They are two profiles on the website.
8. **The "See all" label comes from the model**, with a fixed dictionary for six languages as the backup. In other languages an English label stays English if the model leaves it so.
9. **Budget month is UTC.** The budget stop and the banner count the calendar month in UTC (the month starts at 10–11 am Sydney time on the 1st). No e-mail is sent; the banner is the warning.
10. **Rate limits are kept in the server's memory.** On Cloud Run there is at most one instance, so they are exact, but they reset when the instance stops (after about 15 idle minutes or a deploy).
11. ~~Scheduled crawls ran at a fixed time on Vercel.~~ Solved by the move: Cloud Scheduler uses the start time and the Daily / Weekly / Manual choice from the admin (section I). A full crawl takes about 16 minutes in one go.
12. **Newsletter articles linked in several forms:** the crawl keeps the one it reads first. If the site changes the order of its links, a daily crawl may swap which address is stored (same text, one copy; a few cents of re-embedding at most).
13. **Answers vary slightly** between runs (temperature 0.2). All automatic checks pass, but the wording changes.
14. **The session id is kept in `localStorage`** so the chat survives a reload: a random id, no personal data, no cookie; cleared by "New chat", replaced after 24 hours without a message.
15. **`npm audit`:** 4 moderate warnings in cheerio's `css-what`, accepted (it parses only the site's own pages).
16. **The development machine's network was unreliable** (DNS failures, slow answers). One API test failed once because of it and was made independent of timing; runs that hit DNS failures were repeated. All numbers above are from complete runs.
17. **Re-running the old dataset import** would store some newsletter addresses in the old spellings again; the next crawl removes them. The import is a one-time step and is not needed any more.
18. **OpenRouter was tested only against a mock server.** No OpenRouter key exists yet, so no real OpenRouter call was made. Any model other than OpenAI's must support tool calls and JSON-schema replies; run the evaluation before using one live. Moving the search vectors to OpenRouter as well was not tested (they stay on OpenAI, a few cents a month).
19. **On OpenRouter the admin's "Use by model" shows `openai/gpt-4o-mini`** as a separate line from the earlier `gpt-4o-mini` messages.
