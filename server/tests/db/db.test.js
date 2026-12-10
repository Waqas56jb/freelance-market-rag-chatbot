/* Database tests. The database is shared with other live projects: these tests only READ, except one
   change to our own table inside a transaction that is rolled back. */
import fs from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { pool, query } from "../../src/db.js";

afterAll(() => pool.end());

const OUR_TABLES = [
  "fmrc_markets", "fmrc_documents", "fmrc_profiles", "fmrc_chunks", "fmrc_crawl_runs", "fmrc_conversations",
  "fmrc_messages", "fmrc_feedback", "fmrc_settings", "fmrc_admin_users", "fmrc_migrations", "fmrc_revoked_tokens",
];

describe("only fmrc_ objects are ours", () => {
  it("our tables are exactly the fmrc_ list", async () => {
    const { rows } = await query("select table_name from information_schema.tables where table_schema = 'public' and table_name like 'fmrc\\_%' order by 1");
    expect(rows.map((r) => r.table_name).sort()).toEqual([...OUR_TABLES].sort());
  });

  it("every index on our tables has the fmrc_ prefix", async () => {
    const { rows } = await query("select indexname from pg_indexes where schemaname = 'public' and tablename like 'fmrc\\_%'");
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.filter((r) => !r.indexname.startsWith("fmrc_"))).toEqual([]);
  });

  it("our function has the prefix and no trigger or policy was added to our tables", async () => {
    const fns = await query("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and proname like 'fmrc\\_%'");
    expect(fns.rows.map((r) => r.proname).sort()).toEqual(["fmrc_hybrid_search", "fmrc_match_chunks"]);
    const triggers = await query("select tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relname like 'fmrc\\_%' and not t.tgisinternal");
    expect(triggers.rows).toEqual([]);
    const policies = await query("select policyname from pg_policies where tablename like 'fmrc\\_%'");
    expect(policies.rows).toEqual([]);
  });

  it("the migration history lives in our own table", async () => {
    const { rows } = await query("select name from fmrc_migrations order by name");
    expect(rows.map((r) => r.name)).toEqual(["001_init.sql", "002_crawl_tokens.sql", "003_message_outcome.sql", "004_shared_state.sql", "005_crawl_slices.sql", "006_agent_hybrid_search.sql", "007_clarifying_outcome.sql"]);
  });
});

describe("row level security", () => {
  it("is on for every fmrc_ table", async () => {
    const { rows } = await query("select relname, relrowsecurity from pg_class where relkind = 'r' and relname like 'fmrc\\_%'");
    expect(rows).toHaveLength(OUR_TABLES.length);
    expect(rows.filter((r) => !r.relrowsecurity).map((r) => r.relname)).toEqual([]);
  });

  it("the public API roles cannot read or write our tables", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await query(
        `select c.relname from pg_class c where c.relkind = 'r' and c.relname like 'fmrc\\_%'
           and (has_table_privilege($1, c.oid, 'select') or has_table_privilege($1, c.oid, 'insert')
             or has_table_privilege($1, c.oid, 'update') or has_table_privilege($1, c.oid, 'delete'))`,
        [role]
      );
      expect(rows, `${role} has access to ${rows.map((r) => r.relname)}`).toEqual([]);
    }
  });
});

describe("fmrc_match_chunks", () => {
  it("returns the closest chunks first", async () => {
    const { rows: one } = await query("select c.id, c.market_id, c.embedding::text as e from fmrc_chunks c join fmrc_documents d on d.id = c.document_id where d.status = 'synced' limit 1");
    expect(one).toHaveLength(1);
    const { rows } = await query("select * from fmrc_match_chunks($1::extensions.vector, $2, 5, 0.3)", [one[0].e, one[0].market_id]);
    expect(rows.length).toBeGreaterThan(0);
    expect(Number(rows[0].chunk_id)).toBe(Number(one[0].id));
    expect(rows[0].similarity).toBeGreaterThan(0.99);
    for (let i = 1; i < rows.length; i++) expect(rows[i].similarity).toBeLessThanOrEqual(rows[i - 1].similarity);
  });

  it("never returns excluded pages (checked in a rolled-back transaction)", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const { rows: one } = await client.query("select c.document_id, c.market_id, c.embedding::text as e from fmrc_chunks c join fmrc_documents d on d.id = c.document_id where d.status = 'synced' limit 1");
      await client.query("update fmrc_documents set status = 'excluded' where id = $1", [one[0].document_id]);
      const { rows } = await client.query("select document_id from fmrc_match_chunks($1::extensions.vector, $2, 20, 0)", [one[0].e, one[0].market_id]);
      expect(rows.map((r) => Number(r.document_id))).not.toContain(Number(one[0].document_id));
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});

describe("fmrc_hybrid_search", () => {
  const sample = () =>
    query(`select c.id, c.document_id, c.market_id, c.embedding::text as e from fmrc_chunks c join fmrc_documents d on d.id = c.document_id
           where d.status = 'synced' and d.type = 'faq' and d.is_test = false limit 1`).then((r) => r.rows[0]);

  it("finds a chunk by its vector and ranks it first", async () => {
    const one = await sample();
    const { rows } = await query("select * from fmrc_hybrid_search($1::extensions.vector, '', $2, 5, null)", [one.e, one.market_id]);
    expect(Number(rows[0].chunk_id)).toBe(Number(one.id));
    expect(rows[0].similarity).toBeGreaterThan(0.99);
    for (let i = 1; i < rows.length; i++) expect(rows[i].score).toBeLessThanOrEqual(rows[i - 1].score);
  });

  it("adds full-text matches and can filter by page type", async () => {
    const one = await sample();
    const { rows } = await query("select * from fmrc_hybrid_search($1::extensions.vector, 'introduction | fee', $2, 8, array['faq'])", [one.e, one.market_id]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.type === "faq")).toBe(true);
    expect(rows.some((r) => r.text_rank > 0)).toBe(true);
  });

  it("never returns excluded pages (checked in a rolled-back transaction)", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const { rows: one } = await client.query(`select c.document_id, c.market_id, c.embedding::text as e from fmrc_chunks c
        join fmrc_documents d on d.id = c.document_id where d.status = 'synced' and d.type = 'faq' limit 1`);
      await client.query("update fmrc_documents set status = 'excluded' where id = $1", [one[0].document_id]);
      const { rows } = await client.query("select document_id from fmrc_hybrid_search($1::extensions.vector, 'introduction', $2, 30, null)", [one[0].e, one[0].market_id]);
      expect(rows.map((r) => Number(r.document_id))).not.toContain(Number(one[0].document_id));
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("the public API roles cannot run it", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await query("select has_function_privilege($1, 'public.fmrc_hybrid_search(extensions.vector, text, int, int, text[])', 'execute') as ok", [role]);
      expect(rows[0].ok).toBe(false);
    }
  });
});

describe("no other project's table changed", () => {
  it("every non-fmrc_ table from before our first migration still exists", async () => {
    const before = JSON.parse(fs.readFileSync(new URL("../../../tests/reports/db/tables-before.json", import.meta.url), "utf8"));
    expect(before.some((t) => t.startsWith("fmrc_"))).toBe(false);
    const { rows } = await query("select table_name from information_schema.tables where table_schema = 'public'");
    const now = new Set(rows.map((r) => r.table_name));
    expect(before.filter((t) => !now.has(t))).toEqual([]);
  });

  it("no data about freelancers' birth year or gender is stored", async () => {
    const { rows: cols } = await query("select table_name, column_name from information_schema.columns where table_name like 'fmrc\\_%' and column_name ~* '(birth|gender|^sex$|^age$|phone|email)' and table_name <> 'fmrc_admin_users'");
    expect(cols).toEqual([]);
    /* The site shows "♂ 1975"-style birth year and gender on profiles; neither may be stored.
       (Free text a freelancer wrote, such as "Dutch born", is not a birth year and is allowed.) */
    const { rows } = await query(
      "select url, content from fmrc_documents where type = 'profile' and content ~* '(♂|♀|year of birth|born (in )?(19|20)[0-9]{2}|(19|20)[0-9]{2} *[♂♀]|gender)'"
    );
    expect(rows.map((r) => r.url)).toEqual([]);
  });
});
