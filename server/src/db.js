import pg from "pg";
import { config } from "./config.js";

/* One small pool through the Supabase pooler, as role fmrc_app (FMRC_DB_URL). The pooler runs in transaction mode,
   so only unnamed statements are used (the pg default). */
export const pool = new pg.Pool({
  connectionString: config.FMRC_DB_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 10_000,
});

export function query(text, params) {
  return pool.query(text, params);
}

/* Runs fn(client) inside one transaction. */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

/* pgvector text form for a JS array of numbers. */
export const toVector = (values) => `[${values.join(",")}]`;
