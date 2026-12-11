# Test report: Milestone 1 (pre-delivery fixes, and the client's change requests of 11 December)

Date: 12 December 2026. The client's change requests (AI search field, embed code, OpenRouter) are in sections G and H; their last full runs were on 11 December, 19:40–20:45 UTC. The earlier fixes ran on 10 December, UTC. Everything below was run against the **real shared Supabase database**, the **real website** and the **real OpenAI API**, on the **live Vercel deployment** unless it says "local". Test data lives in its own markets (`test`, `test-crawl`) or is flagged `is_test`, and was removed after the runs. The database rule held: only `fmrc_` objects were created or changed (migration 007 changes two `fmrc_` check constraints).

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

All 172 server tests (A + B + C) passed in one run after the last code change (local, 12 December). Machine-readable results: [vitest-results.json](tests/reports/vitest-results.json), [e2e-results.json](tests/reports/e2e-results.json), [chat-eval-production.json](tests/reports/chat-eval-production.json). Logs: [playwright-production.log](tests/reports/playwright-production.log), [chat-eval-production.log](tests/reports/chat-eval-production.log).

**How to run them again:**

```bash
cd server && npm test            # A + B + C   (about 4 minutes)
cd server && npm run eval        # D locally   (about 40 minutes, about $0.10)
cd tests && npx playwright test  # E locally   (starts the server and admin if needed; build the admin first)
# Against production:
#   cd tests && E2E_API=https://freelance-market-api.vercel.app E2E_ADMIN=https://freelance-market-admin-lac.vercel.app npx playwright test
#   cd server && EVAL_API=https://freelance-market-api.vercel.app EVAL_NAME=chat-eval-production node scripts/chat-eval.js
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

## Known problems

1. **Rotate the secrets.** The OpenAI key, Supabase service-role key, database password, JWT secret and admin password were shared in a chat during development. Rotate them, update `server/.env` and the Vercel variables (docs/DEPLOY.md), redeploy.
2. **Some newsletter links on the website open an empty page** (e.g. "Should I have Worker's Compensation Insurance?" in News 127). The website must fix them; nothing is stored for them.
3. **The widget is not on the website yet**, so the field was tested on copies of the layout (test-host pages), not on the real Joomla page. The two embed lines are ready (docs/EMBED.md). The site has **two** "Find a freelancer" boxes (left column, and one shown only on phones): the old field must be replaced in both. Joomla's TinyMCE editor strips the empty `<div class="afm-search"></div>`, so use the code view or "Editor - None". In fields narrower than 260 px the text is 13 px, so iPhones may zoom in a little when the field is tapped; at 260 px and more phones get 16 px (no zoom).
4. **The website contradicts itself on client fees** (one FAQ mentions "1.0% of the freelancer's total turnover"; others say free for clients). Fix the page, then re-sync it.
5. **No sister-site address for Germany.** The website names Freelance Market in Germany but gives no address, so the answer says "Freelance Market also operates in Germany" without a link. For countries the site does not mention, no site is suggested.
6. **Some category pages list people from other categories** (e.g. Engineer). The site's own lists are like this; the cards use each profile's own category.
7. **Two profiles that look like one person** (#8090 and #12672: David, Web Designer, Geraldton, $30/hr) can both appear as cards. They are two profiles on the website.
8. **The "See all" label comes from the model**, with a fixed dictionary for six languages as the backup. In other languages an English label stays English if the model leaves it so.
9. **Budget month is UTC.** The budget stop and the banner count the calendar month in UTC (the month starts at 10–11 am Sydney time on the 1st). No e-mail is sent; the banner is the warning.
10. **Rate limits are per server instance** on Vercel, so they are approximate. Crawl locking and logouts work across instances.
11. **Scheduled crawls run once a day at 15:00 UTC** (1–2 am Sydney) on the Vercel Hobby plan; the start time in the settings is not used there. A full crawl takes about 16 minutes in 5 slices.
12. **Newsletter articles linked in several forms:** the crawl keeps the one it reads first. If the site changes the order of its links, a daily crawl may swap which address is stored (same text, one copy; a few cents of re-embedding at most).
13. **Answers vary slightly** between runs (temperature 0.2). All automatic checks pass, but the wording changes.
14. **The session id is kept in `localStorage`** so the chat survives a reload: a random id, no personal data, no cookie; cleared by "New chat", replaced after 24 hours without a message.
15. **`npm audit`:** 4 moderate warnings in cheerio's `css-what`, accepted (it parses only the site's own pages).
16. **The development machine's network was unreliable** (DNS failures, slow answers). One API test failed once because of it and was made independent of timing; runs that hit DNS failures were repeated. All numbers above are from complete runs.
17. **Re-running the old dataset import** would store some newsletter addresses in the old spellings again; the next crawl removes them. The import is a one-time step and is not needed any more.
18. **OpenRouter was tested only against a mock server.** No OpenRouter key exists yet, so no real OpenRouter call was made. Any model other than OpenAI's must support tool calls and JSON-schema replies; run the evaluation before using one live. Moving the search vectors to OpenRouter as well was not tested (they stay on OpenAI, a few cents a month).
19. **On OpenRouter the admin's "Use by model" shows `openai/gpt-4o-mini`** as a separate line from the earlier `gpt-4o-mini` messages.
