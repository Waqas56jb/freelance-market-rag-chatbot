# Deploying

## Current production (live since 10 December 2026)

| Part | Folder | Address | Vercel project (team `us-4e8d`) |
|---|---|---|---|
| API server, `widget.js`, test page | `server/` | https://freelance-market-api.vercel.app | `freelance-market-api`, region **hnd1 (Tokyo)**, next to the database |
| Admin panel | `admin/` | https://freelance-market-admin-lac.vercel.app | `freelance-market-admin` |
| Chat demo page | `client/` | https://freelance-market-chat-widget.vercel.app | `freelance-market-chat-widget` |

The database is the existing shared Supabase project. Nothing has to be created in the Supabase dashboard.

**Redeploy after a change** (from the folder of the part that changed):
```bash
cd server && vercel deploy --prod --scope us-4e8d     # API (also after rebuilding widget.js)
cd admin  && vercel deploy --prod --scope us-4e8d     # admin panel
cd client && vercel deploy --prod --scope us-4e8d     # chat demo page
```

### How the API runs on Vercel
- `server/api/index.js` exports the Express app as one serverless function. `server/vercel.json` sets the Tokyo region, a 300-second limit, and the rewrites. Files in `server/public/` (`widget.js`, fonts, `test-host.html`) are served by Vercel's CDN; the fonts have CORS headers.
- **Scheduled crawl:** Vercel Cron calls `/api/cron/crawl?mode=daily` once a day at 15:00 UTC (02:00 Sydney summer time, 01:00 in winter). The admin's Crawl settings still decide whether there is a crawl that day: Daily, Weekly (Mondays) or Manual only. The start time chosen in the admin is **not** used on this plan, because Hobby crons run once a day at a fixed time.
- **Crawls run in slices.** A request may last at most 300 s on the Hobby plan, and a full crawl takes 7–11 minutes. So a crawl stops taking new pages after 220 s, saves its progress in `fmrc_crawl_runs`, and calls `/api/cron/crawl?continue=<run id>` to go on in a new request. A full crawl takes 2–3 slices. The 1-second gap between requests and robots.txt apply in every slice.
- The crawl lock and the signed-out tokens are kept in the database, so they hold across instances.
- On a Vercel **Pro** plan you can instead set `maxDuration` to 800 and an hourly cron `"0 * * * *"` on `/api/cron/crawl` (without `mode=daily`). The admin's start hour is then used too.

### Environment variables on Vercel (API project)
`SUPABASE_DB_URL`, `OPENAI_API_KEY`, `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `EMBEDDING_MODEL`, `JWT_SECRET`, `CRON_SECRET` (random, used by Vercel Cron and the crawl slices), `CORS_ORIGINS`, `PUBLIC_URL`, `NODE_ENV=production`, `TRUST_PROXY=1`, `ENABLE_SCHEDULER=false`, `CRAWL_DELAY_MS=1100`.
The secret ones are stored as *sensitive* in Vercel. **Not** stored on Vercel: `ADMIN_EMAIL` and `ADMIN_PASSWORD` (only `npm run migrate` uses them, from `server/.env`), and the Supabase service-role key (the server does not use it).
To change one: `vercel env add NAME production --scope us-4e8d --force` (in `server/`), then redeploy.

The frontends have `VITE_API_URL=https://freelance-market-api.vercel.app` and `VITE_MARKET=au`.

---

## Other hosting (instead of Vercel)

Any Node host with a long-running process also works: Render, Railway, Fly.io or a VPS. There the server runs the crawl schedule itself (`ENABLE_SCHEDULER=true`, node-cron at the admin's start time), and a crawl runs in one go.

> **Region:** host the server in the same region as the Supabase database. Its pooler address is in `ap-northeast-1` (Tokyo). Each answer makes 10–15 database queries one after another; from far away each takes about 180 ms (measured from the development machine), which adds about 2 s to every answer.

## 1. Server (long-running host)

### Environment variables
Set these in the host's dashboard. Never commit them. `server/.env.example` lists the same names.

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | given by the host, or `3001` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | from Supabase → Project settings → API |
| `SUPABASE_DB_URL` | the **pooler** connection string (Supabase → Connect → Session pooler); URL-encode the password |
| `OPENAI_API_KEY` | OpenAI key (chat and embeddings) |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | optional; for OpenRouter: `https://openrouter.ai/api/v1`, the OpenRouter key, e.g. `openai/gpt-4o-mini` (keep `OPENAI_API_KEY` for the search vectors; steps in HANDOVER.md, "Switching the AI to OpenRouter") |
| `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY`, `EMBEDDING_MODEL` | leave empty (OpenAI `text-embedding-3-small`). Changing them makes all stored vectors useless until a full re-crawl |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the admin login; only read by `npm run migrate`, which stores a bcrypt hash |
| `JWT_SECRET` | a random string of at least 32 characters, e.g. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CORS_ORIGINS` | comma-separated: the market site, the admin and the demo page, e.g. `https://www.australiafreelancemarket.com.au,https://australiafreelancemarket.com.au,https://freelance-market-admin-lac.vercel.app,https://freelance-market-chat-widget.vercel.app` |
| `PUBLIC_URL` | the server's own public address, e.g. `https://afm-chat-api.onrender.com`; used in the embed code shown in the admin |
| `TRUST_PROXY` | `1` on Render, Railway, Fly.io or behind Nginx (correct visitor IPs for rate limits) |
| `SITE_URL` | `https://www.australiafreelancemarket.com.au` |
| `CRAWL_USER_AGENT` | e.g. `AFM-Chatbot/1.0 (+https://www.australiafreelancemarket.com.au)` |
| `CRAWL_DELAY_MS` | `1500` (never below 1000) |
| `ENABLE_SCHEDULER` | `true` on exactly **one** running copy of the server |

### Commands
| Setting | Value |
|---|---|
| Root directory | `server` |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check path | `/health` |

### First deploy only
Run once, from a machine with `server/.env` filled in (or in the host's shell):

```bash
cd server
npm ci
npm run migrate      # creates the fmrc_ tables, settings and the admin user; safe to run again
npm run crawl        # first full crawl: about 10 minutes, about $0.01 of embeddings
```
`npm run migrate` only ever touches `fmrc_` objects and refuses any SQL file that does not. Running it again applies only new files in `server/migrations/`. It also updates the admin password hash from `ADMIN_PASSWORD`.

Already done for the current database: all five migrations are applied, and the site has been crawled twice. Only a new database needs these steps.

### Example: Render
1. New → Web Service → connect the repository.
2. Root directory `server`, runtime Node, build `npm ci`, start `npm start`, instance at least "Starter" (the free plan sleeps, which stops the scheduler).
3. Add the environment variables above, with `TRUST_PROXY=1` and `ENABLE_SCHEDULER=true`.
4. Health check path `/health`.
5. After the first deploy, open `https://<service>.onrender.com/health`: it should say `"db":"ok"`.

### Example: a VPS with pm2
```bash
git clone <repo> && cd <repo>/server && npm ci
cp .env.example .env && nano .env          # fill in
npm run migrate
pm2 start src/index.js --name afm-chat && pm2 save
```
Put Nginx or Caddy in front for HTTPS and set `TRUST_PROXY=1`.

## 2. Admin panel (Vercel)

The admin is a static site. It needs the server's address at **build** time.

```bash
cd admin
vercel env add VITE_API_URL production     # e.g. https://afm-chat-api.onrender.com
vercel --prod
```
Or set `VITE_API_URL` in the Vercel dashboard (Project → Settings → Environment Variables) and redeploy.
Then add the admin's address to `CORS_ORIGINS` on the server.

## 3. Chat demo page (Vercel)

Same as the admin: set `VITE_API_URL` and redeploy `client/`. The demo page is only for showing the widget. The real site uses `widget.js` from the server (see [EMBED.md](EMBED.md)).

After changing the widget's code, rebuild `widget.js` and deploy the server:
```bash
cd client && npm run build:widget        # writes server/public/widget.js and widget-fonts/
```

## 4. After deploying: checks

1. `GET https://<server>/health` → `{"status":"ok","db":"ok"}`.
2. Open `https://<server>/test-host.html`: the chat icon appears; ask "What does it cost?".
3. Sign in to the admin. The Dashboard shows numbers, and Knowledge Base shows about 240 pages.
4. In the admin, open Crawl Settings and check "Next run".
5. Add the embed code to the site (see [EMBED.md](EMBED.md)).

## Updating

- Code: push and redeploy. No database step is needed unless a new file appears in `server/migrations/`; then run `npm run migrate` once.
- Secrets: change them in the host's settings and restart. After changing `JWT_SECRET`, everyone has to sign in again.
- Admin password: change `ADMIN_PASSWORD` and run `npm run migrate`.

## Rolling back

Redeploy the previous version on the host (Render: "Rollback"; Vercel: "Promote to production" on an older deployment). Migrations only add things, so older code keeps working with a newer database.

## Removing everything

All our database objects start with `fmrc_`. To remove them, a database admin can drop the `fmrc_` tables and functions one by one. **Never** use `DROP SCHEMA`, `supabase db reset` or anything that touches the whole database: six other projects share it.
