/* Marks every conversation created by the E2E run as test data (hidden in the admin; npm run cleanup:test deletes it). */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { IDS_FILE } from "./helpers.js";

export default async function teardown() {
  if (!fs.existsSync(IDS_FILE)) return;
  const ids = [...new Set(fs.readFileSync(IDS_FILE, "utf8").split(/\s+/).filter(Boolean))];
  process.env.DOTENV_CONFIG_PATH = fileURLToPath(new URL("../../server/.env", import.meta.url));
  const { query, pool } = await import("../../server/src/db.js");
  const { rowCount } = await query(
    "update fmrc_conversations set is_test = true where id in (select conversation_id from fmrc_messages where id = any($1::uuid[]))",
    [ids]
  );
  console.log(`E2E teardown: ${rowCount} conversations marked as test data`);
  await pool.end();
  fs.unlinkSync(IDS_FILE);
}
