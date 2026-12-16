-- The running server logs in as "fmrc_app" (created by scripts/app-role.js, run from the owner's machine), never as the
-- database owner. fmrc_app gets rights on fmrc_ tables, sequences and functions only, and RLS policies for itself only.
-- It is given nothing else: it cannot create tables in public (Postgres 17 default), cannot use other schemas, and
-- other projects' tables are not granted to it, so reading them fails with "permission denied".

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'fmrc_app') then
    raise exception 'role fmrc_app is missing: run "node scripts/app-role.js" first';
  end if;
end $$;

-- Tables: read and write rows. fmrc_migrations: read only (migrations run as the owner).
grant select, insert, update, delete on fmrc_markets, fmrc_documents, fmrc_profiles, fmrc_chunks, fmrc_crawl_runs,
  fmrc_conversations, fmrc_messages, fmrc_feedback, fmrc_settings, fmrc_admin_users, fmrc_revoked_tokens to fmrc_app;
grant select on fmrc_migrations to fmrc_app;

-- Sequences behind the id columns.
grant usage, select on sequence fmrc_admin_users_id_seq, fmrc_chunks_id_seq, fmrc_crawl_runs_id_seq,
  fmrc_documents_id_seq, fmrc_feedback_id_seq, fmrc_markets_id_seq to fmrc_app;

-- RLS is already on for every fmrc_ table (no policies until now, so only the owner could read them).
-- One policy per table, for fmrc_app only.
create policy fmrc_app_all on fmrc_markets for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_documents for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_profiles for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_chunks for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_crawl_runs for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_conversations for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_messages for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_feedback for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_settings for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_admin_users for all to fmrc_app using (true) with check (true);
create policy fmrc_app_all on fmrc_revoked_tokens for all to fmrc_app using (true) with check (true);
create policy fmrc_app_read on fmrc_migrations for select to fmrc_app using (true);

-- Vector search. The vector type lives in the "extensions" schema, which fmrc_app may not use (and which we do not
-- change). These two functions take the query vector as text and run as their owner, with a fixed search path,
-- reading fmrc_ tables only.
create or replace function fmrc_search_chunks(
  query_embedding text,
  query_text text,
  p_market_id int,
  match_count int default 8,
  p_types text[] default null
)
returns table (chunk_id bigint, document_id bigint, content text, url text, title text, type text,
               similarity float, text_rank float, score float)
language sql stable security definer
set search_path = pg_catalog, public, extensions
as $$
  select * from public.fmrc_hybrid_search(query_embedding::extensions.vector(1536), query_text, p_market_id, match_count, p_types);
$$;

-- Best vector similarity per freelancer profile of one market (null query vector: no rows).
create or replace function fmrc_profile_similarity(query_embedding text, p_market_id int)
returns table (document_id bigint, similarity float)
language sql stable security definer
set search_path = pg_catalog, public, extensions
as $$
  select c.document_id, max(1 - (c.embedding operator(extensions.<=>) query_embedding::extensions.vector(1536)))::float
  from public.fmrc_chunks c
  join public.fmrc_profiles p on p.document_id = c.document_id
  where query_embedding is not null and c.market_id = p_market_id and c.embedding is not null
  group by c.document_id;
$$;

revoke all on function fmrc_search_chunks(text, text, int, int, text[]) from public, anon, authenticated;
revoke all on function fmrc_profile_similarity(text, int) from public, anon, authenticated;
grant execute on function fmrc_search_chunks(text, text, int, int, text[]) to fmrc_app;
grant execute on function fmrc_profile_similarity(text, int) to fmrc_app;
