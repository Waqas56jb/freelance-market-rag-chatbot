/* Applies server/migrations/*.sql in order and records them in fmrc_migrations. Runs as the database OWNER
   (SUPABASE_DB_URL), from the owner's machine only.
   Every file passes the fmrc_ safety check first. Then seeds the market, default settings and admin user. */
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { config } from "../src/config.js";
import { pool as appPool } from "../src/db.js";
import { ownerPool as pool, ownerQuery as query } from "./owner-db.js";
import { checkMigrationSql } from "../src/lib/sqlGuard.js";
import { DEFAULT_SETTINGS } from "../src/settings.js";

const dir = path.resolve("migrations");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

for (const file of files) {
  const problems = checkMigrationSql(fs.readFileSync(path.join(dir, file), "utf8"));
  if (problems.length) {
    console.error(`Refusing to run ${file}:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
}

await query("create table if not exists fmrc_migrations (name text primary key, applied_at timestamptz not null default now())");
await query("alter table fmrc_migrations enable row level security");
await query("revoke all on fmrc_migrations from anon, authenticated");

const { rows } = await query("select name from fmrc_migrations");
const applied = new Set(rows.map((r) => r.name));

for (const file of files) {
  if (applied.has(file)) continue;
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(sql);
    await client.query("insert into fmrc_migrations (name) values ($1)", [file]);
    await client.query("commit");
    console.log(`applied ${file}`);
  } catch (err) {
    await client.query("rollback");
    console.error(`failed ${file}: ${err.message}`);
    process.exit(1);
  } finally {
    client.release();
  }
}

/* Seed: market, default settings (kept if already changed), admin user. */
const market = await query(
  `insert into fmrc_markets (code, name, base_url, language) values ('au', 'Australia', $1, 'en')
   on conflict (code) do update set base_url = excluded.base_url returning id`,
  [config.SITE_URL]
);
const marketId = market.rows[0].id;
for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
  await query(
    "insert into fmrc_settings (market_id, key, value) values ($1, $2, $3) on conflict (market_id, key) do nothing",
    [marketId, key, JSON.stringify(value)]
  );
}
if (!config.ADMIN_EMAIL || !config.ADMIN_PASSWORD) {
  console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 8 characters) in server/.env to create the admin user.");
  process.exit(1);
}
const hash = await bcrypt.hash(config.ADMIN_PASSWORD, 12);
await query(
  `insert into fmrc_admin_users (email, password_hash) values ($1, $2)
   on conflict (email) do update set password_hash = excluded.password_hash`,
  [config.ADMIN_EMAIL.toLowerCase(), hash]
);
console.log("seeded market 'au', default settings and the admin user");
await pool.end();
await appPool.end();
