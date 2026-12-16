/* Read-only: lists table names in the public schema and saves them, so a later run can
   prove that only fmrc_ tables were added. Usage: node scripts/db-tables.js <label> */
import fs from "node:fs";
import path from "node:path";
import { ownerPool as pool, ownerQuery as query } from "./owner-db.js"; /* owner: fmrc_app sees only fmrc_ tables */

const label = process.argv[2] || "snapshot";
const { rows } = await query(
  "select table_name from information_schema.tables where table_schema = 'public' order by table_name"
);
const names = rows.map((r) => r.table_name);
const ours = names.filter((n) => n.startsWith("fmrc_"));

const dir = path.resolve("../tests/reports/db");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `tables-${label}.json`), JSON.stringify(names, null, 2));

console.log(`public tables: ${names.length} total, ${ours.length} with fmrc_ prefix`);
if (ours.length) console.log("fmrc_ tables:", ours.join(", "));
await pool.end();
