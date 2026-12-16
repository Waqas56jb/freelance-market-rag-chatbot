/* The database OWNER connection (SUPABASE_DB_URL in server/.env), for scripts run on the owner's machine only:
   migrations and the table snapshot. The running server never uses it (it uses FMRC_DB_URL, see src/db.js).
   Never put SUPABASE_DB_URL into a cloud host. */
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: path.resolve(import.meta.dirname, "../.env"), quiet: true });
if (!process.env.SUPABASE_DB_URL) throw new Error("SUPABASE_DB_URL (owner connection) is missing in server/.env");

export const ownerPool = new pg.Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 2 });
export const ownerQuery = (text, params) => ownerPool.query(text, params);
