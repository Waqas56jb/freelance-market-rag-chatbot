# Deploying

## Current production (Google Cloud Run, since 13 December 2026)

Everything runs in the client's own Google Cloud project **`fm-chatbot-517502`**, region **`asia-northeast1` (Tokyo)**, next to the Supabase database. Pay per use: no fixed monthly fee.

| Part | Address |
|---|---|
| API, `widget.js`, test pages | https://fmrc-api-821979363350.asia-northeast1.run.app (`/health`, `/widget.js`, `/test-host.html`, `/test-host-wide.html`) |
| Admin panel | https://fmrc-api-821979363350.asia-northeast1.run.app/admin/ |
| Chat demo page | https://fmrc-api-821979363350.asia-northeast1.run.app/demo/ |

**Old addresses, kept working** (Vercel team `us-4e8d`; they show the same data, because they all use the Cloud Run API):

| Old address | What it is now |
|---|---|
| https://freelance-market-api.vercel.app | **static files only**: `widget.js` (talks to Cloud Run), its fonts, `test-host.html`, `test-host-wide.html`; `/api/*` and `/health` are forwarded to Cloud Run. No server code, no database access, no cron. Built from `deploy/vercel-api/` |
| https://freelance-market-admin-lac.vercel.app | the admin panel, built with `VITE_API_URL` = the Cloud Run address |
| https://freelance-market-chat-widget.vercel.app | the chat demo page, built with `VITE_API_URL` = the Cloud Run address |

### What is in Google Cloud

| Resource | Name | Settings |
|---|---|---|
| Cloud Run service | `fmrc-api` | image `asia-northeast1-docker.pkg.dev/fm-chatbot-517502/fmrc/server:<tag>`; **min 0, max 1 instance**; concurrency 80; request timeout 3600 s; **1 vCPU, 512 MiB** (256 MiB ran out of memory); CPU only during requests; gen1; public (`allUsers` may call it) |
| Cloud Run job | `fmrc-crawl` | same image, `node scripts/crawl-job.js schedule`; 1 task, no retries, timeout 3600 s; 1 vCPU, 512 MiB. One full crawl in one go (about 15–17 minutes), billed only while it runs |
| Cloud Scheduler job | `fmrc-crawl-schedule` | starts `fmrc-crawl` (POST to the Cloud Run Admin API, OAuth as `fmrc-run`). **Its time, time zone and on/off follow the admin's Crawl settings**: saving them updates the job; "Manual only" pauses it |
| Artifact Registry | `fmrc` (Docker) | cleanup policy: keep the 2 newest images, delete the rest after 1 day |
| Secret Manager | `fmrc-db-url`, `fmrc-openrouter-key`, `fmrc-jwt-secret` | one version each, stored in Tokyo only. `fmrc-openrouter-key` is the client's OpenRouter key, for the chat and the search vectors; there is no OpenAI key any more |
| Service account | `fmrc-run@…` | runs the service and the job. May read the three secrets (per secret), start `fmrc-crawl` with an argument (`roles/run.jobsExecutorWithOverrides` on that job only), read/change/pause/resume scheduler jobs (custom role `fmrcCrawlSchedule`), and act as itself (needed to change the scheduler job that runs as it) |
| Service account | `fmrc-build@…` | runs Cloud Build only: reads the uploaded source, pushes to `fmrc`, writes build logs |
| APIs | Cloud Run, Artifact Registry, Cloud Build, Secret Manager, Cloud Scheduler, IAM | |

**Not in Google Cloud, on purpose:** the Supabase service-role key, the database owner password (`SUPABASE_DB_URL`) and the admin login. The project owner can read every secret in the project, and the database is shared with other projects.

### Database login: `fmrc_app`

The server and the crawl job log in as **`fmrc_app`** (secret `fmrc-db-url`), through the Supabase pooler (`aws-1-ap-northeast-1.pooler.supabase.com:6543`, transaction mode; user `fmrc_app.<project ref>`). This role:
- may read and write rows of the `fmrc_` tables, use their sequences, and run `fmrc_search_chunks` and `fmrc_profile_similarity`; RLS policies on the `fmrc_` tables are for this role only;
- cannot read any other table ("permission denied"), cannot create tables, schemas, functions or roles, and cannot change or drop our tables. Proof: [tests/reports/db/fmrc-app-proof.txt](../tests/reports/db/fmrc-app-proof.txt).

Created and given its rights from the owner's machine only:
```bash
cd server
node scripts/app-role.js            # creates fmrc_app, saves FMRC_DB_URL in server/.env (never printed)
npm run migrate                     # migration 008 gives fmrc_app its rights (owner connection, SUPABASE_DB_URL)
```
New password: `node scripts/app-role.js --rotate`, then a new secret version (below) and a new revision (`gcloud run services update fmrc-api --region asia-northeast1` picks up `latest`).
**New `fmrc_` table in a later migration:** add `grant select, insert, update, delete on fmrc_new to fmrc_app;` and an `fmrc_app_all` policy in the same migration, or the server cannot use it.

### Settings of the service (plain values: `deploy/cloudrun/env.yaml`)
`NODE_ENV=production`, `TRUST_PROXY=1`, `ENABLE_SCHEDULER=false`, `CRAWL_DELAY_MS=1100`, `LLM_BASE_URL` and `EMBEDDING_BASE_URL` (`https://openrouter.ai/api/v1`), `LLM_MODEL` (`openai/gpt-4o-mini`), `EMBEDDING_MODEL` (`openai/text-embedding-3-small`), `PUBLIC_URL` (the Cloud Run address), `CORS_ORIGINS` (the market site with and without `www.`, the two Vercel frontends, the old Vercel API address), `CRAWL_JOB`, `CRAWL_SCHEDULER_JOB`.
Secrets: `FMRC_DB_URL` ← `fmrc-db-url`, `LLM_API_KEY` and `EMBEDDING_API_KEY` ← `fmrc-openrouter-key`, `JWT_SECRET` ← `fmrc-jwt-secret`. The job gets `FMRC_DB_URL`, `LLM_API_KEY` and `EMBEDDING_API_KEY` only (`deploy/cloudrun/job-env.yaml`, which has the same OpenRouter settings). Details of the OpenRouter setup: [HANDOVER.md](HANDOVER.md), "The AI runs on the client's OpenRouter account".

## Updating

All commands from the repository root, with the gcloud CLI signed in and the project set (`gcloud config set project fm-chatbot-517502`).

**Code change (server, widget, admin or demo):**
```bash
cd client && npm run build:widget && cd ..          # only if the widget changed (writes server/public/widget.js)
gcloud builds submit . --config cloudbuild.yaml --substitutions=_TAG=v8 --region asia-northeast1
gcloud run deploy fmrc-api --image asia-northeast1-docker.pkg.dev/fm-chatbot-517502/fmrc/server:v8 --region asia-northeast1
gcloud run jobs update fmrc-crawl --image asia-northeast1-docker.pkg.dev/fm-chatbot-517502/fmrc/server:v8 --region asia-northeast1
```
Use a new tag each time (the running image is v7, so the next one is v8). The Dockerfile builds the admin (`/admin`) and the demo (`/demo`) inside the image; nothing secret is uploaded (`.gcloudignore` leaves out every `.env`, tests, docs and scripts other than `crawl-job.js`).

**Database change:** a new file in `server/migrations/`, then `cd server && npm run migrate` from the owner's machine. Never from the cloud.

**A plain setting:** edit `deploy/cloudrun/env.yaml`, then `gcloud run services update fmrc-api --region asia-northeast1 --env-vars-file deploy/cloudrun/env.yaml`.

**A secret** (new OpenRouter key, JWT secret, `fmrc_app` password). Example with the OpenRouter key; the job reads it too:
```bash
printf '%s' "NEW VALUE" | gcloud secrets versions add fmrc-openrouter-key --data-file=-
gcloud run services update fmrc-api --region asia-northeast1      # new revision reads "latest"
gcloud run jobs update fmrc-crawl --region asia-northeast1        # the next crawl reads "latest"
gcloud secrets versions list fmrc-openrouter-key                   # then destroy the old version:
gcloud secrets versions destroy 1 --secret fmrc-openrouter-key
```
Keep one active version per secret (6 versions are free). After changing `JWT_SECRET`, everyone signs in again.

**Admin password:** change `ADMIN_PASSWORD` in `server/.env` and run `npm run migrate` (stores a bcrypt hash in `fmrc_admin_users`).

**The old Vercel addresses** (only after a widget change or a new Cloud Run address):
```bash
bash deploy/vercel-api/build.sh && cd deploy/vercel-api && npx vercel deploy --prod --yes   # old API address
cd admin  && npx vercel deploy --prod --yes                                                  # old admin
cd client && npx vercel deploy --prod --yes                                                  # old demo
```
The two frontends read `VITE_API_URL` from their Vercel settings at build time.

## Checks after a deploy
1. `GET /health` → `{"status":"ok","db":"ok"}`.
2. `/test-host.html`: the chat icon and the AI field appear; ask "What does it cost?".
3. `/admin/`: sign in; Dashboard shows numbers; Knowledge Base about 850 pages.
4. Crawl settings: "Save schedule" answers "Schedule saved"; `gcloud scheduler jobs describe fmrc-crawl-schedule --location asia-northeast1` shows the same time.
5. `gcloud run jobs executions list --job fmrc-crawl --region asia-northeast1` after a crawl: one execution, "Succeeded".

## Rolling back
`gcloud run services update-traffic fmrc-api --to-revisions <previous revision>=100 --region asia-northeast1` (list them with `gcloud run revisions list --service fmrc-api --region asia-northeast1`). The job: `gcloud run jobs update fmrc-crawl --image <older tag>`. Only the 2 newest images are kept. Migrations only add things, so older code keeps working with a newer database.

## Logs
`gcloud run services logs read fmrc-api --region asia-northeast1 --limit 50`; the crawl: `gcloud run jobs executions logs read <execution> --region asia-northeast1` or Cloud Console → Cloud Run → Jobs → fmrc-crawl.

## Removing everything
Google Cloud: delete the scheduler job, the Cloud Run job and service, the Artifact Registry repository, the three secrets and the two service accounts (or shut down the project).
Database: all our objects start with `fmrc_`, and the login role is `fmrc_app`. A database admin can drop the `fmrc_` tables and functions one by one, then `drop role fmrc_app`. **Never** use `DROP SCHEMA`, `supabase db reset` or anything that touches the whole database: six other projects share it.

## Running locally
`cd server && npm start` (port 3001) with `server/.env` (`FMRC_DB_URL`, the `LLM_*` and `EMBEDDING_*` settings with the OpenRouter key, `JWT_SECRET`, …). Without `CRAWL_JOB`, "Run crawl now" crawls inside the local server, and `ENABLE_SCHEDULER=true` uses the admin's schedule with node-cron. The admin (`cd admin && npm run dev`) and the demo (`cd client && npm run dev`) use `VITE_API_URL=http://localhost:3001`.
