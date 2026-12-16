/* Database tests, run as the server's own login role fmrc_app (FMRC_DB_URL). The database is shared with other live
   projects: these tests only READ, except changes to our own tables inside transactions that are rolled back. */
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

  it("our functions have the prefix, no trigger was added, and our tables' policies are ours and for fmrc_app only", async () => {
    const fns = await query("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and proname like 'fmrc\\_%'");
    expect(fns.rows.map((r) => r.proname).sort()).toEqual(["fmrc_hybrid_search", "fmrc_match_chunks", "fmrc_profile_similarity", "fmrc_search_chunks"]);
    const triggers = await query("select tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relname like 'fmrc\\_%' and not t.tgisinternal");
    expect(triggers.rows).toEqual([]);
    const policies = await query("select tablename, policyname, roles::text as roles from pg_policies where tablename like 'fmrc\\_%'");
    expect(policies.rows).toHaveLength(OUR_TABLES.length);
    for (const p of policies.rows) {
      expect(p.policyname).toMatch(/^fmrc_/);
      expect(p.roles).toBe("{fmrc_app}");
    }
  });

  it("the migration history lives in our own table", async () => {
    const { rows } = await query("select name from fmrc_migrations order by name");
    expect(rows.map((r) => r.name)).toEqual(["001_init.sql", "002_crawl_tokens.sql", "003_message_outcome.sql", "004_shared_state.sql", "005_crawl_slices.sql", "006_agent_hybrid_search.sql", "007_clarifying_outcome.sql", "008_app_role.sql"]);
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

describe("the server's login role fmrc_app", () => {
  it("is the role these tests and the server use", async () => {
    const { rows } = await query("select current_user as u");
    expect(rows[0].u).toBe("fmrc_app");
  });

  it("cannot read other projects' tables, and cannot create tables or schemas", async () => {
    const { rows: other } = await query(
      "select format('%I.%I', n.nspname, c.relname) as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname not like 'fmrc\\_%' limit 5"
    );
    expect(other.length).toBeGreaterThan(0);
    for (const t of other) await expect(query(`select 1 from ${t.name} limit 0`)).rejects.toThrow(/permission denied/);
    await expect(query("create table public.fmrc_should_fail (id int)")).rejects.toThrow(/permission denied/);
    await expect(query("create schema fmrc_should_fail")).rejects.toThrow(/permission denied/);
    await expect(query("alter table fmrc_markets add column should_fail int")).rejects.toThrow(/must be owner/);
  });

  it("has rights on fmrc_ tables only, and no special role attributes", async () => {
    const { rows } = await query("select count(*)::int as n from information_schema.role_table_grants where grantee = 'fmrc_app' and table_name not like 'fmrc\\_%'");
    expect(rows[0].n).toBe(0);
    const { rows: r } = await query("select rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolinherit from pg_roles where rolname = 'fmrc_app'");
    expect(r[0]).toEqual({ rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolbypassrls: false, rolinherit: false });
  });
});

describe("fmrc_search_chunks (hybrid search, vector passed as text)", () => {
  const sample = () =>
    query(`select c.id, c.document_id, c.market_id, c.embedding::text as e from fmrc_chunks c join fmrc_documents d on d.id = c.document_id
           where d.status = 'synced' and d.type = 'faq' and d.is_test = false limit 1`).then((r) => r.rows[0]);

  it("finds a chunk by its vector and ranks it first", async () => {
    const one = await sample();
    const { rows } = await query("select * from fmrc_search_chunks($1, '', $2, 5, null)", [one.e, one.market_id]);
    expect(Number(rows[0].chunk_id)).toBe(Number(one.id));
    expect(rows[0].similarity).toBeGreaterThan(0.99);
    for (let i = 1; i < rows.length; i++) expect(rows[i].score).toBeLessThanOrEqual(rows[i - 1].score);
  });

  it("adds full-text matches and can filter by page type", async () => {
    const one = await sample();
    const { rows } = await query("select * from fmrc_search_chunks($1, 'introduction | fee', $2, 8, array['faq'])", [one.e, one.market_id]);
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
      const { rows } = await client.query("select document_id from fmrc_search_chunks($1, 'introduction', $2, 30, null)", [one[0].e, one[0].market_id]);
      expect(rows.map((r) => Number(r.document_id))).not.toContain(Number(one[0].document_id));
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("fmrc_profile_similarity gives a profile's own vector a similarity of about 1", async () => {
    const { rows: one } = await query(
      "select c.document_id, c.market_id, c.embedding::text as e from fmrc_chunks c join fmrc_profiles p on p.document_id = c.document_id limit 1"
    );
    const { rows } = await query("select * from fmrc_profile_similarity($1, $2) where document_id = $3", [one[0].e, one[0].market_id, one[0].document_id]);
    expect(rows[0].similarity).toBeGreaterThan(0.99);
    const { rows: none } = await query("select * from fmrc_profile_similarity(null, $1)", [one[0].market_id]);
    expect(none).toEqual([]);
  });

  it("the public API roles cannot run our functions, and fmrc_app runs only the text versions", async () => {
    /* By OID: naming the type extensions.vector would need rights on the extensions schema, which fmrc_app does not have. */
    const { rows: fns } = await query(
      "select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'fmrc\\_%'"
    );
    expect(fns).toHaveLength(4);
    for (const role of ["anon", "authenticated"]) {
      for (const fn of fns) {
        const { rows } = await query("select has_function_privilege($1, $2::oid, 'execute') as ok", [role, fn.oid]);
        expect(rows[0].ok, `${role} ${fn.proname}`).toBe(false);
      }
    }
    for (const fn of fns) {
      const { rows } = await query("select has_function_privilege('fmrc_app', $1::oid, 'execute') as ok", [fn.oid]);
      expect(rows[0].ok, fn.proname).toBe(["fmrc_search_chunks", "fmrc_profile_similarity"].includes(fn.proname));
    }
  });
});

describe("no other project's table changed", () => {
  it("every non-fmrc_ table from before our first migration still exists", async () => {
    const before = JSON.parse(fs.readFileSync(new URL("../../../tests/reports/db/tables-before.json", import.meta.url), "utf8"));
    expect(before.some((t) => t.startsWith("fmrc_"))).toBe(false);
    /* pg_class, not information_schema: fmrc_app cannot see other projects' tables in information_schema. */
    const { rows } = await query("select c.relname as table_name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')");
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
