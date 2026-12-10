-- Conversational agent and hybrid search. Only fmrc_ objects.

-- More page types (from the full site import and the crawler).
alter table fmrc_documents drop constraint if exists fmrc_documents_type_check;
alter table fmrc_documents add constraint fmrc_documents_type_check
  check (type in ('profile', 'faq', 'category', 'terms', 'page', 'testimonial', 'news', 'document', 'info'));

-- Full-text search next to the vectors.
alter table fmrc_chunks add column if not exists fts tsvector
  generated always as (to_tsvector('english', content)) stored;
create index if not exists fmrc_chunks_fts_idx on fmrc_chunks using gin (fts);

-- Extra freelancer facts shown on the site (never birth year or gender).
alter table fmrc_profiles add column if not exists star_rating smallint;
alter table fmrc_profiles add column if not exists intro_fee numeric(10, 2);

-- What the agent did for each answer, and how fast the first word came.
alter table fmrc_messages add column if not exists tool_calls jsonb;
alter table fmrc_messages add column if not exists first_token_ms int;

-- Hybrid search: vector similarity and full-text rank merged by reciprocal rank fusion,
-- with a small preference for FAQ, terms and site pages over news and document templates.
-- query_text is a list of words joined with " | " (any word may match); empty means vectors only.
create or replace function fmrc_hybrid_search(
  query_embedding extensions.vector(1536),
  query_text text,
  p_market_id int,
  match_count int default 8,
  p_types text[] default null
)
returns table (chunk_id bigint, document_id bigint, content text, url text, title text, type text,
               similarity float, text_rank float, score float)
language sql stable
set search_path = public, extensions
as $$
  with base as (
    select c.id, c.document_id, c.content, c.embedding, c.fts, d.url, d.title, d.type
    from fmrc_chunks c
    join fmrc_documents d on d.id = c.document_id
    where c.market_id = p_market_id
      and d.status in ('synced', 'changed')
      and c.embedding is not null
      and (p_types is null or d.type = any (p_types))
  ),
  vec as (
    select id, 1 - (embedding <=> query_embedding) as sim,
           row_number() over (order by embedding <=> query_embedding) as rnk
    from base
    order by embedding <=> query_embedding
    limit greatest(match_count * 5, 40)
  ),
  q as (
    select case when coalesce(query_text, '') = '' then null else to_tsquery('english', query_text) end as tsq
  ),
  txt as (
    select b.id, ts_rank_cd(b.fts, q.tsq, 32) as tr,
           row_number() over (order by ts_rank_cd(b.fts, q.tsq, 32) desc) as rnk
    from base b, q
    where q.tsq is not null and b.fts @@ q.tsq
    order by tr desc
    limit greatest(match_count * 5, 40)
  ),
  merged as (
    select coalesce(v.id, t.id) as id,
           coalesce(v.sim, 0) as sim,
           coalesce(t.tr, 0) as tr,
           coalesce(1.0 / (60 + v.rnk), 0) + coalesce(1.0 / (60 + t.rnk), 0) as rrf
    from vec v
    full outer join txt t on t.id = v.id
  )
  select b.id, b.document_id, b.content, b.url, b.title, b.type, m.sim, m.tr,
         m.rrf * case b.type
           when 'faq' then 1.15 when 'terms' then 1.1 when 'page' then 1.1 when 'info' then 1.05
           when 'category' then 1.0 when 'profile' then 0.95 when 'testimonial' then 0.85
           when 'news' then 0.8 when 'document' then 0.8 else 1.0 end as score
  from merged m
  join base b on b.id = m.id
  order by score desc
  limit match_count;
$$;

revoke all on function fmrc_hybrid_search(extensions.vector, text, int, int, text[]) from public, anon, authenticated;
