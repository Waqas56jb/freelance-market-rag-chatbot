import { query, toVector, transaction } from "../db.js";
import { chunkText } from "../lib/chunker.js";
import { contentHash } from "../lib/hash.js";
import { estimateTokens } from "../lib/tokens.js";
import { embedTexts } from "../llm.js";

/* Another live page with exactly the same text under a different URL (e.g. the same article with and without "!" in the
   address). Such a page is not stored twice. */
export async function duplicateOf(marketId, url, content, runId = null) {
  const { rows } = await query(
    `select d.id, d.url, d.last_synced_at >= coalesce(r.started_at, 'infinity') as "readThisRun"
       from fmrc_documents d left join fmrc_crawl_runs r on r.id = $4::bigint
      where d.market_id = $1 and d.content_hash = $2 and d.url <> $3 and d.status in ('synced', 'changed', 'excluded')
      order by d.last_synced_at desc limit 1`,
    [marketId, contentHash(content), url, runId]
  );
  return rows[0] ?? null;
}

/* Saves a crawled page. Returns { id, change: "new" | "updated" | "unchanged", status }. */
export async function upsertDocument(marketId, page, { isTest = false } = {}) {
  const hash = contentHash(page.content);
  const { rows } = await query("select id, content_hash, status from fmrc_documents where market_id = $1 and url = $2", [marketId, page.url]);
  const existing = rows[0];

  let id;
  let change;
  if (!existing) {
    const ins = await query(
      `insert into fmrc_documents (market_id, url, title, type, content, content_hash, status, last_synced_at, is_test)
       values ($1, $2, $3, $4, $5, $6, 'changed', now(), $7) returning id`,
      [marketId, page.url, page.title, page.type, page.content, hash, isTest]
    );
    id = ins.rows[0].id;
    change = "new";
  } else {
    id = existing.id;
    const sameContent = existing.content_hash === hash && existing.status !== "removed";
    change = sameContent ? "unchanged" : "updated";
    /* An excluded page stays excluded; a removed page that is back becomes "changed" until it is embedded. */
    const status = existing.status === "excluded" ? "excluded" : sameContent ? existing.status : "changed";
    await query(
      `update fmrc_documents set title = $2, type = $3, content = $4, content_hash = $5, status = $6,
         last_synced_at = now(), updated_at = now() where id = $1`,
      [id, page.title, page.type, page.content, hash, status]
    );
  }

  if (page.profile) await upsertProfile(marketId, id, page.profile);
  else await query("delete from fmrc_profiles where document_id = $1", [id]);
  const { rows: now } = await query("select status, chunk_count from fmrc_documents where id = $1", [id]);
  return { id, change, status: now[0].status, chunkCount: now[0].chunk_count };
}

async function upsertProfile(marketId, documentId, p) {
  await query(
    `insert into fmrc_profiles (document_id, market_id, freelancer_id, name, title, category, hourly_rate, rate_text, location, skills, description, profile_url, photo_url, star_rating, intro_fee)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     on conflict (document_id) do update set freelancer_id = excluded.freelancer_id, name = excluded.name, title = excluded.title,
       category = excluded.category, hourly_rate = excluded.hourly_rate, rate_text = excluded.rate_text, location = excluded.location,
       skills = excluded.skills, description = excluded.description, profile_url = excluded.profile_url, photo_url = excluded.photo_url,
       star_rating = excluded.star_rating, intro_fee = excluded.intro_fee`,
    [documentId, marketId, p.freelancerId, p.name, p.title, p.category, p.hourlyRate, p.rateText, p.location, p.skills, p.description, p.profileUrl, p.photoUrl,
     p.starRating ?? null, p.introFee ?? null]
  );
}

/* Re-chunks and re-embeds one document. Excluded or removed documents get no chunks. Returns embedding tokens used. */
export async function embedDocument(documentId) {
  const { rows } = await query("select id, market_id, title, content, status from fmrc_documents where id = $1", [documentId]);
  const doc = rows[0];
  if (!doc) return 0;
  if (doc.status === "excluded" || doc.status === "removed") {
    await query("delete from fmrc_chunks where document_id = $1", [documentId]);
    await query("update fmrc_documents set chunk_count = 0 where id = $1", [documentId]);
    return 0;
  }

  const chunks = chunkText(doc.content, { title: doc.title.startsWith("Freelancer profile") ? "" : `Page: ${doc.title}` });
  const { vectors, tokens } = chunks.length ? await embedTexts(chunks) : { vectors: [], tokens: 0 };

  await transaction(async (client) => {
    await client.query("delete from fmrc_chunks where document_id = $1", [documentId]);
    for (let i = 0; i < chunks.length; i++) {
      await client.query(
        "insert into fmrc_chunks (document_id, market_id, chunk_index, content, embedding, token_count) values ($1, $2, $3, $4, $5, $6)",
        [documentId, doc.market_id, i, chunks[i], toVector(vectors[i]), estimateTokens(chunks[i])]
      );
    }
    await client.query("update fmrc_documents set chunk_count = $2, status = 'synced', last_synced_at = now() where id = $1", [documentId, chunks.length]);
  });
  return tokens;
}

/* Page gone from the site: chunks deleted, profile no longer suggested. */
export async function markRemoved(documentId) {
  await query("delete from fmrc_chunks where document_id = $1", [documentId]);
  await query("delete from fmrc_profiles where document_id = $1", [documentId]);
  await query("update fmrc_documents set status = 'removed', chunk_count = 0, updated_at = now() where id = $1 and status <> 'excluded'", [documentId]);
}
