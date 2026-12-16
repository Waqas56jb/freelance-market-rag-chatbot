# Freelance Market assistant (RAG chatbot)

An AI assistant for [australiafreelancemarket.com.au](https://www.australiafreelancemarket.com.au). It answers visitors' questions **only from the website's own public pages**: FAQ, terms, fees, categories and freelancer profiles. It links the page each answer came from and suggests matching freelancers as cards. When the site has no answer, it says so and gives the support contact instead of guessing.

It has three parts:

- **Chat widget.** One `<script>` tag adds a floating "AI Assistant" button to every page, and an optional search bar on the home page.
- **Admin panel.** Conversations, analytics, feedback, the knowledge base and crawl schedule, and the prompt, model, cost and widget settings.
- **API server.** It reads the website politely (robots.txt, 1 s between requests), stores the text and vectors in Supabase (pgvector), and answers with `gpt-4o-mini` through the client's OpenRouter account (search vectors too).

## Live

| | |
|---|---|
| API and `widget.js` | https://fmrc-api-821979363350.asia-northeast1.run.app (health: `/health`); Google Cloud Run, project `fm-chatbot-517502`, Tokyo |
| Admin panel | https://fmrc-api-821979363350.asia-northeast1.run.app/admin/ (old address, same data: https://freelance-market-admin-lac.vercel.app) |
| Demo page with the chat | https://fmrc-api-821979363350.asia-northeast1.run.app/demo/ (old address: https://freelance-market-chat-widget.vercel.app) |

Hosting, redeploys and settings: [docs/DEPLOY.md](docs/DEPLOY.md). Adding the widget to the Joomla site: [docs/EMBED.md](docs/EMBED.md).

## Folders

| Folder | What |
|---|---|
| `server/` | Node.js API, crawler, scheduler, RAG pipeline, migrations, scripts and tests. Serves `widget.js` |
| `client/` | the chat UI in React. `npm run build:widget` builds the embeddable `widget.js` |
| `admin/` | the admin panel in React |
| `tests/` | Playwright end-to-end tests, and all test reports and videos (`tests/reports/`) |
| `docs/` | [API](docs/API.md) · [Deploy](docs/DEPLOY.md) · [Embed on Joomla 4](docs/EMBED.md) · [Admin guide](docs/ADMIN-GUIDE.md) · [Handover](docs/HANDOVER.md) |
| `design/` | the original HTML designs |

Also see [DECISIONS.md](DECISIONS.md) for why things are the way they are, and [TEST_REPORT.md](TEST_REPORT.md) for the test results.

## Requirements

- Node.js 20 or newer (developed on Node 24)
- Access to the Supabase project (the pooler connection string), and an OpenRouter API key (or an OpenAI key: any OpenAI-compatible provider works)

## Start (local development)

```bash
# 1. Server
cd server
npm install
cp .env.example .env        # fill in every value (see docs/DEPLOY.md for what each one is)
npm run migrate             # only needed for a new database; safe to run again
npm run crawl               # only needed when the knowledge base is empty (~10 min)
npm run dev                 # http://localhost:3001  (health: /health)

# 2. Admin panel (another terminal)
cd admin
npm install
npm run dev                 # http://localhost:5174 (sign in with ADMIN_EMAIL / ADMIN_PASSWORD)

# 3. Widget
#    Try it on an imitation site page served by the server:
#    http://localhost:3001/test-host.html
#    After changing client/ code, rebuild it:
cd client
npm install
npm run build:widget        # writes server/public/widget.js
npm run dev                 # optional: the chat as a full page on http://localhost:5173
```

For local development, `CORS_ORIGINS` in `server/.env` must include `http://localhost:5174` (admin) and `http://localhost:5173` (client).

## Useful commands

| Where | Command | What |
|---|---|---|
| server | `npm start` | run in production |
| server | `npm run dev` | run and restart on changes |
| server | `npm run migrate` | apply new SQL files in `migrations/` (only `fmrc_` objects) and update the admin password |
| server | `npm run crawl` | full crawl now, with a summary |
| server | `npm test` | unit, database and API tests (vitest) |
| server | `npm run eval` | chat-quality evaluation (~100 questions; `EVAL_API=<url>` to test a deployed API) → `tests/reports/chat-eval.md` |
| server | `npm run seed:test` / `npm run cleanup:test` | add or remove the test market data |
| server | `npm run tables` | save a list of the database's tables (to prove only `fmrc_` tables were added) |
| client | `npm run build:widget` | build `server/public/widget.js` |
| admin | `npm run build` | build the admin for deployment |
| tests | `npx playwright test` | end-to-end tests with video, desktop and phone (build the admin first) |

## Embedding on the website

```html
<script src="https://fmrc-api-821979363350.asia-northeast1.run.app/widget.js" data-market="au" async></script>
<div id="afm-search"></div>   <!-- optional: the search bar, where it should appear -->
```
Step by step for Joomla 4: [docs/EMBED.md](docs/EMBED.md).

## Important

- **The Supabase database is shared with other live projects.** Everything this project creates starts with `fmrc_`. Never run `supabase db reset`/`push`, `DROP SCHEMA` or `TRUNCATE` there. Use only `npm run migrate`.
- **Secrets live only in `server/.env`** (git-ignored) or in the host's settings. Never in code, docs or the frontends.
- No birth year, gender or contact details of freelancers are stored or shown.
