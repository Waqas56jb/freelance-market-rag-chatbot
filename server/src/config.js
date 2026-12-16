import "dotenv/config";
import { z } from "zod";

/* All settings come from server/.env. Values are never logged. */
const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(3001),
  /* The server's only database login: role fmrc_app, rights on fmrc_ objects only (scripts/app-role.js, migration 008).
     The owner connection (SUPABASE_DB_URL) and the service-role key are never read by the server; only
     scripts/migrate.js, scripts/app-role.js and scripts/db-tables.js use the owner connection, on the owner's machine. */
  FMRC_DB_URL: z.string().startsWith("postgres"),
  LLM_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  LLM_API_KEY: z.string().min(20).optional(),
  OPENAI_API_KEY: z.string().min(20).optional(),
  LLM_MODEL: z.string().default("gpt-4o-mini"),
  EMBEDDING_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  EMBEDDING_API_KEY: z.string().min(20).optional(),
  EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  /* Only read by npm run migrate (stored as a bcrypt hash); the running server does not need them. */
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  /* Signs admin logins. Required by the web server (src/index.js); the crawl job does not get it. */
  JWT_SECRET: z.string().min(32).optional(),
  CORS_ORIGINS: z.string().default(""),
  SITE_URL: z.string().url().default("https://www.australiafreelancemarket.com.au"),
  CRAWL_USER_AGENT: z.string().default("FreelanceMarketAssistantBot/1.0 (+https://www.australiafreelancemarket.com.au; site search assistant)"),
  CRAWL_DELAY_MS: z.coerce.number().min(1000).default(1100),
  ENABLE_SCHEDULER: z.string().default("true"),
  /* Public address of this server, used in the embed code shown in the admin. */
  PUBLIC_URL: z.string().url().optional(),
  /* Number of proxies in front of the server (Render, Railway, Nginx): 1. Needed for correct visitor IPs in rate limits. */
  TRUST_PROXY: z.coerce.number().default(0),
  /* Google Cloud Run: full names of the crawl job and of the Cloud Scheduler job that starts it, e.g.
     projects/<p>/locations/<r>/jobs/fmrc-crawl. When set, "Run crawl now" starts the job and saving the crawl settings
     updates the scheduler job. When not set (local runs), crawls run inside the server. */
  CRAWL_JOB: z.string().regex(/^projects\/[^/]+\/locations\/[^/]+\/jobs\/[^/]+$/).optional(),
  CRAWL_SCHEDULER_JOB: z.string().regex(/^projects\/[^/]+\/locations\/[^/]+\/jobs\/[^/]+$/).optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Missing or invalid settings in server/.env: ${names}`);
}

const env = parsed.data;
const llmKey = env.LLM_API_KEY || env.OPENAI_API_KEY;
if (!llmKey) throw new Error("Missing or invalid settings in server/.env: LLM_API_KEY (or OPENAI_API_KEY)");

export const config = {
  ...env,
  isTest: env.NODE_ENV === "test",
  llmKey,
  /* Embeddings stay on OpenAI unless told otherwise, so stored vectors keep matching after a switch to OpenRouter. */
  embeddingKey: env.EMBEDDING_API_KEY || env.OPENAI_API_KEY || llmKey,
  corsOrigins: env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
};
