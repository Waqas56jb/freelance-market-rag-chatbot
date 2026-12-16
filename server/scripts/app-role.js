/* Creates (or re-keys) the login role "fmrc_app" that the running server uses, and saves its connection string in
   server/.env as FMRC_DB_URL. Run from your own machine only: it connects as the database OWNER (SUPABASE_DB_URL).
     cd server && node scripts/app-role.js            create the role if missing; keep the password if FMRC_DB_URL exists
     cd server && node scripts/app-role.js --rotate   new random password (then update the secret in Google Cloud)
   Then run "npm run migrate" (migration 008 gives fmrc_app its rights: fmrc_ objects only).
   The password and the connection strings are never printed. */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

const ENV_FILE = path.resolve(import.meta.dirname, "../.env");
dotenv.config({ path: ENV_FILE, quiet: true });
const ownerUrl = process.env.SUPABASE_DB_URL;
if (!ownerUrl) throw new Error("SUPABASE_DB_URL (owner connection) is missing in server/.env");

const rotate = process.argv.includes("--rotate");
const ROLE = "fmrc_app";

/* Same pooler address as the owner connection; Supabase's pooler expects the user as "<role>.<project ref>". */
function appUrl(password) {
  const u = new URL(ownerUrl);
  const ref = decodeURIComponent(u.username).split(".")[1];
  u.username = ref ? `${ROLE}.${ref}` : ROLE;
  u.password = password;
  return u.toString();
}

const client = new pg.Client({ connectionString: ownerUrl, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const exists = (await client.query("select 1 from pg_roles where rolname = $1", [ROLE])).rowCount > 0;
  const keep = exists && process.env.FMRC_DB_URL && !rotate;
  if (keep) {
    console.log(`${ROLE} exists and FMRC_DB_URL is set: nothing changed (use --rotate for a new password)`);
  } else {
    /* 43 URL-safe characters (256 bits): safe inside a URL and an SQL string literal. */
    const password = crypto.randomBytes(32).toString("base64url");
    const attrs = "login nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls connection limit 20";
    await client.query(exists ? `alter role ${ROLE} with ${attrs}` : `create role ${ROLE} with ${attrs}`);
    await client.query(`alter role ${ROLE} with password ${client.escapeLiteral(password)}`);
    /* Long requests on purpose stop after 2 minutes; nothing the server does needs longer. */
    await client.query(`alter role ${ROLE} set statement_timeout = '120s'`);
    const line = `FMRC_DB_URL=${appUrl(password)}`;
    let env = fs.readFileSync(ENV_FILE, "utf8");
    env = /^FMRC_DB_URL=.*$/m.test(env) ? env.replace(/^FMRC_DB_URL=.*$/m, () => line) : `${env.replace(/\s*$/, "")}\n${line}\n`;
    fs.writeFileSync(ENV_FILE, env);
    console.log(`${ROLE} ${exists ? "re-keyed" : "created"}; FMRC_DB_URL saved in server/.env (not shown)`);
  }
} finally {
  await client.end();
}
