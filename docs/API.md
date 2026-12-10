# API reference

Base URL: the server's address: `https://freelance-market-api.vercel.app` in production (`PUBLIC_URL`), `http://localhost:3001` in development.
All bodies are JSON (`Content-Type: application/json`, at most 16 kB). All answers are JSON, except the CSV export, the chat stream (Server-Sent Events) and the static files.

## Errors

Every error has the same shape and never contains a stack trace. `message` is a plain sentence that can be shown to a person:

```json
{ "error": "validation_error", "message": "Some fields are missing or invalid.",
  "fields": [ { "field": "message", "message": "Too big: expected string to have <=1000 characters" } ] }
```

| Status | `error` | When |
|---|---|---|
| 400 | `validation_error` | A field is missing or wrong (`fields` says which) |
| 400 | `invalid_json` | The body is not valid JSON |
| 401 | `request_error` | Admin route without a valid, unrevoked token |
| 404 | `not_found` / `request_error` | Unknown route (`not_found`); unknown market, conversation, page or message (`request_error`) |
| 409 | `request_error` | A crawl is already running, or the page is excluded |
| 413 | `too_large` | Body over 16 kB |
| 429 | `rate_limited` / `duplicate` | Too many requests, or the same question again within 5 seconds |
| 500 / 503 | `server_error` | Unexpected problem (details only in the server log) |

## Limits

| Route | Limit |
|---|---|
| `POST /api/chat` and `POST /api/chat/stream` | 30 per minute per IP **and** 10 per minute per `sessionId` (both routes count together); the same text from the same session within 5 s is refused |
| `POST /api/feedback` | 30 per minute per IP |
| `GET /api/widget-config`, `GET /api/chat/history` | 120 per minute per IP |
| `POST /api/admin/login` | 10 **failed** attempts per 15 minutes per IP |

The browser can call the API only from origins listed in `CORS_ORIGINS`. Requests with no `Origin` header (curl, server-to-server) are allowed.

On Vercel the limits are counted per server instance, so under load they are approximate (see TEST_REPORT.md, Known problems).

---

## Public routes

### `GET /health`
`200 {"status":"ok","db":"ok","uptimeSeconds":34}`, or `503` when the database cannot be reached. Use it for uptime checks.

### `GET /api/widget-config?market=au`
The texts, colours and questions the widget shows. Cached for 60 seconds in browsers and 20 seconds in the Vercel CDN (`CDN-Cache-Control`).

```json
{ "market": "au", "brandName": "Australia Freelance Market", "assistantName": "…", "coverHeading": "…", "coverText": "…",
  "greeting": "…", "popularQuestions": ["…"], "headerColor": "#1f3a5f", "buttonColor": "#e85d2a",
  "position": "Bottom right", "floatingIcon": true, "homepageSearch": true, "searchPlaceholder": "…",
  "supportEmail": "…", "supportPhone": "…", "notFoundText": "…" }
```

### `POST /api/chat`
| Field | Rules |
|---|---|
| `market` | 2–8 lowercase letters, e.g. `au` |
| `sessionId` | 8–80 characters `A-Z a-z 0-9 _ -`; the widget creates a random one and keeps it in `localStorage` (`afm-chat-session-<market>`; in memory only if storage is blocked) |
| `message` | 1–1000 characters after trimming |

```json
{
  "messageId": "6c1d…",
  "text": "**For clients**, the service is **free of charge**. …",
  "people": [ { "name": "Pankaj", "rate": "$90/hr", "meta": "IT-Programmer · Parramatta/Sydney", "tags": ["Java", "SQL"],
                "url": "https://www.australiafreelancemarket.com.au/fl/…", "photo": "https://…" } ],
  "source": ["IT-Programmer freelancers", "https://www.australiafreelancemarket.com.au/c/IT-Programmer"],
  "outcome": "answered"
}
```
- `text` is Markdown (bold, lists, links). The widget renders it safely; HTML in it is shown as text.
- `people` only for freelancer searches (at most 3); `source` only when the answer came from a page.
- `outcome`: `answered`, `clarifying` (the assistant asks one short question back, e.g. to "help" or "i need someone"), `no_answer` (the fallback text with the support contact), `refused` (off-topic, prompt injection or a request for personal data) or `limited` (monthly budget reached).

**How an answer is made.** The model is an agent with three tools: `search_knowledge(query, types?)`, `search_freelancers(keywords, category?, location?, max_rate?, min_rate?, limit?)` and `list_categories()`. It gets the last **20 messages** of the conversation, so follow-ups ("cheaper one?", "and in Melbourne?") work. Greetings and small talk are answered without a search. Facts, links, cards and sources come only from tool results; links the tools did not return are removed. `search_knowledge` uses hybrid search (`fmrc_hybrid_search`: vector similarity and Postgres full-text, merged by rank, FAQ/terms/about pages weighted above news and document templates). Every message is saved with its tool calls, tokens, cost and time to first token.

**Conversations.** A conversation belongs to a `sessionId`. After **24 hours** without a message, the next message starts a new conversation (the old one stays in the admin).

### `POST /api/chat/stream`
Same body, limits and validation as `POST /api/chat`; the widget uses this route. The answer is `text/event-stream` (Server-Sent Events over a POST; read it with `fetch` and a stream reader, not `EventSource`). Validation errors and 429s are still plain JSON with the usual status code, sent before the stream starts.

| Event | Data | Meaning |
|---|---|---|
| `start` | `{}` | the server has the question; show "typing" |
| `token` | `{"t":"…"}` | the next piece of the answer text |
| `reset` | `{}` | drop the text shown so far (the model decided to search after all); the next tokens start again from empty |
| `status` | `{"state":"searching"}` | a tool is running; keep the typing dots |
| `done` | `{messageId, text, people, source, outcome}` | the final answer, the same shape as `POST /api/chat`. `text` is exactly the streamed tokens joined together (the server cleans each line once, the same way while streaming and at the end, and only sends text that will not change). The widget still shows `text` at the end, so a client that missed a token is corrected |
| `error` | `{message}` | the answer failed; show the message and a retry button |

Example: `curl -N -X POST $API/api/chat/stream -H "Content-Type: application/json" -d '{"market":"au","sessionId":"test-session-1","message":"hi"}'`.

### `GET /api/chat/history?market=au&sessionId=…`
The current conversation of that session (its last 60 messages; nothing after 24 hours without a message), for restoring the chat when the widget opens. `Cache-Control: no-store`.
```json
{ "messages": [ { "role": "user", "text": "copywriter in Sydney?" },
                { "role": "bot", "messageId": "6c1d…", "text": "…", "people": [ … ], "source": [ … ], "rating": "up" } ] }
```
An unknown session gives `{"messages": []}`; a malformed `sessionId` gives 400.

### `POST /api/feedback`
`{ "messageId": "<uuid of a bot message>", "rating": "up" | "down" }` → `200 {"ok":true}`. Rating the same message again replaces the earlier rating. `404` for an unknown id or a user message.

---

## Admin routes

All under `/api/admin`. Except for `login`, every route needs `Authorization: Bearer <token>`.
Every route takes `?market=au` (the default). Unknown markets give 404.

### Sign-in
| Method and path | Body | Answer |
|---|---|---|
| `POST /login` | `{email, password}` | `{token, expiresInHours: 12, user:{email, initials, title}}`, or 401 with the same message for a wrong email and a wrong password |
| `GET /me` | – | `{user, markets:[…], navBadges:{"/feedback": n}, budget:{spentUsd, monthlyBudget, percent, level}}`; `level` is `ok`, `warning` (≥80% of the monthly budget) or `stopped` (≥100%: the chat makes no AI calls). The admin shows a banner for `warning` and `stopped`. |
| `POST /logout` | – | `{ok:true}`; the token stops working at once |

Tokens are JWTs valid for 12 hours. The admin keeps them in `sessionStorage` (gone when the tab closes).

### Reports
| Method and path | Query / body | Answer |
|---|---|---|
| `GET /dashboard` | – | `{stats[4], daily:{labels, values}, knowledge:{status, facts}}` |
| `GET /conversations` | `q` (searches visitor questions), `result` (`Answered`/`Clarifying`/`No answer`), `rating` (`Helpful`/`Not helpful`/`No rating`), `range` (`Last 14 days`, `Last 30 days`, `This month`, `All time`), `page`, `pageSize` (≤2000) | `{items:[{id, time, startedAt, question, messages, result, rating, device}], total, page, pageSize}` |
| `GET /conversations/export.csv` | same filters | CSV file (UTF-8 with BOM, opens in Excel). Cells starting with `= + - @` are prefixed so spreadsheets do not run them |
| `GET /conversations/:id` | – | `{conversation, messages:[{id, role:"user"\|"bot", text, time, outcome, source, sourceUrl, sourceLabel, people, rating}]}` |
| `GET /analytics` | `range` (default `Last 30 days`) | `{stats, topQuestions, unansweredQuestions}` |
| `GET /feedback` | – | `{summary, unhelpful:[{id, question, answer, date}]}` |
| `PATCH /feedback/:id` | `{reviewed: true}` | the updated unhelpful list |

### Knowledge base and crawl
| Method and path | Query / body | Answer |
|---|---|---|
| `GET /knowledge` | `q`, `type` (FAQ, Profile, Category, Terms, Page, Testimonial, News, Document, Info), `status`, `page`, `pageSize` (≤2000) | `{stats, pageTypes, pages, total, page, pageSize, crawlRunning}` |
| `POST /knowledge` | `{url}`: must be on the market's own site | `201 {page}`: the page is read, stored and embedded at once |
| `POST /knowledge/:id/resync` | – | the page read again now; 409 if it is excluded |
| `PATCH /knowledge/:id` | `{excluded: true \| false}` | excluded pages lose their chunks and are never used in answers; including one embeds it again |
| `POST /knowledge/resync-all` | – | `202`: a full crawl starts in the background (in slices on Vercel); 409 if one is running |
| `GET /crawl-settings` | – | settings plus the list choices and the next planned run |
| `PUT /crawl-settings` | `{frequency: "Daily"\|"Weekly"\|"Manual only", startTime: "HH:MM", startUrl, includePaths[], skipPaths[], leaveOutPersonalData}` | saved settings; the scheduler restarts (normal server only; on Vercel the daily cron reads the settings each day). `leaveOutPersonalData` is always stored as `true` |
| `POST /crawl/run` | – | `202`, as resync-all |
| `GET /crawl/history` | – | `{running, items:[…last runs]}` |

### Prompt, model and widget
| Method and path | Body | Notes |
|---|---|---|
| `GET /prompt` / `PUT /prompt` | `{systemPrompt (20–6000), tone, answerLength, notFoundMessage, showSources, suggestFreelancers}` | tone: `Friendly and plain`, `Professional`, `Short and direct`; length: `Short`, `Medium` |
| `POST /prompt/test` | `{question, settings?}` | answers with unsaved settings; nothing is stored. `{title, text, people, source, outcome, latencyMs}` |
| `GET /model` / `PUT /model` | `{model, temperature (0–1.5), maxTokens (100–2000), monthlyBudget, minSimilarity? (0.1–0.9; stored but no longer used: hybrid search has no hard cut-off)}` | the model must be one with a known price; the API key is shown masked (`sk-…abcd`) and cannot be changed here |
| `GET /model/list` | – | models with prices |
| `GET /model/usage` | – | `{stats, daily, usage, budget}` |
| `GET /widget` / `PUT /widget` | `{brandName, logo, assistantName, coverHeading, coverText, greeting, popularQuestions[], headerColor "#rrggbb", buttonColor, position, floatingIcon, homepageSearch, searchPlaceholder, supportEmail, supportPhone}` | GET adds `embedCode`; new visitors get changes within about 20 s (60 s at most) |

## Cron route

Called by Vercel Cron and by the crawler itself, never by people. It needs `Authorization: Bearer <CRON_SECRET>`; without it the answer is `401`.

| Method and path | What |
|---|---|
| `GET /api/cron/crawl?mode=daily` | the daily scheduled crawl (Vercel Cron, 15:00 UTC). `202` and a crawl of `au` starts when the schedule is Daily, or Weekly on a Sydney Monday; `200 {started: false, reason}` for Manual only, the wrong day, or when a crawl is running |
| `GET /api/cron/crawl` | the same, but also checks the start hour (for an hourly cron on a paid plan) |
| `GET /api/cron/crawl?continue=<run id>` | continues a crawl that saved its state at the end of a slice; `202`. `400` for a bad id |

## Static files
| Path | What |
|---|---|
| `/widget.js` | the embeddable widget (cached 5 minutes) |
| `/widget-fonts/*.woff2` | its fonts |
| `/test-host.html` | an imitation site page for trying the widget |
