/* Runs a full crawl now and prints a summary. Usage: npm run crawl */
import { pool, query } from "../src/db.js";
import { runCrawl } from "../src/crawler/crawl.js";
import { getMarket } from "../src/settings.js";

const started = Date.now();
const result = await runCrawl({ trigger: "manual", log: (m) => console.log(m) });
const market = await getMarket("au");

const types = await query(
  "select type, status, count(*)::int as n from fmrc_documents where market_id = $1 and is_test = false group by type, status order by type, status",
  [market.id]
);
const profiles = await query("select count(*)::int as n from fmrc_profiles p join fmrc_documents d on d.id = p.document_id where d.is_test = false");
const chunks = await query("select count(*)::int as n from fmrc_chunks c join fmrc_documents d on d.id = c.document_id where d.is_test = false");
const sample = await query(
  `select p.name, p.category, p.rate_text, p.location, p.skills, p.profile_url from fmrc_profiles p
   join fmrc_documents d on d.id = p.document_id where d.is_test = false order by random() limit 5`
);

console.log(`\nCrawl ${result.runId} finished in ${Math.round((Date.now() - started) / 1000)} s`);
console.log(`pages read ${result.pages_read}, new ${result.new_count}, updated ${result.updated_count}, removed ${result.removed_count}, failed ${result.failed_count}, embedding tokens ${result.embedding_tokens}`);
console.log("\nPages by type and status:");
for (const r of types.rows) console.log(`  ${r.type.padEnd(9)} ${r.status.padEnd(9)} ${r.n}`);
console.log(`\nProfiles: ${profiles.rows[0].n}   Chunks: ${chunks.rows[0].n}`);
console.log("\n5 random profiles (compare with the site):");
for (const p of sample.rows) console.log(`  ${p.name} | ${p.category} | ${p.rate_text} | ${p.location} | ${p.skills.join(", ")} | ${p.profile_url}`);
await pool.end();
