-- Freelance Market RAG chatbot: all objects use the fmrc_ prefix.
-- This database is shared: never touch anything without the prefix.

create extension if not exists vector with schema extensions;

create table if not exists fmrc_markets (
  id          serial primary key,
  code        text not null unique,
  name        text not null,
  base_url    text not null,
  language    text not null default 'en',
  created_at  timestamptz not null default now()
);

create table if not exists fmrc_documents (
  id              bigserial primary key,
  market_id       int not null references fmrc_markets(id) on delete cascade,
  url             text not null,
  title           text not null default '',
  type            text not null check (type in ('profile', 'faq', 'category', 'terms', 'page')),
  content         text not null default '',
  content_hash    text,
  status          text not null default 'synced' check (status in ('synced', 'changed', 'removed', 'excluded')),
  chunk_count     int not null default 0,
  last_synced_at  timestamptz,
  is_test         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (market_id, url)
);
create index if not exists fmrc_documents_market_type_idx on fmrc_documents (market_id, type, status);

create table if not exists fmrc_profiles (
  document_id    bigint primary key references fmrc_documents(id) on delete cascade,
  market_id      int not null references fmrc_markets(id) on delete cascade,
  freelancer_id  text not null,
  name           text not null,
  title          text,
  category       text,
  hourly_rate    numeric(10, 2),
  rate_text      text,
  location       text,
  skills         text[] not null default '{}',
  description    text,
  profile_url    text not null,
  photo_url      text,
  unique (market_id, freelancer_id)
);
create index if not exists fmrc_profiles_market_idx on fmrc_profiles (market_id, category);

create table if not exists fmrc_chunks (
  id           bigserial primary key,
  document_id  bigint not null references fmrc_documents(id) on delete cascade,
  market_id    int not null references fmrc_markets(id) on delete cascade,
  chunk_index  int not null default 0,
  content      text not null,
  embedding    extensions.vector(1536),
  token_count  int not null default 0
);
create index if not exists fmrc_chunks_document_idx on fmrc_chunks (document_id);
create index if not exists fmrc_chunks_embedding_idx on fmrc_chunks using hnsw (embedding extensions.vector_cosine_ops);

create table if not exists fmrc_crawl_runs (
  id             bigserial primary key,
  market_id      int not null references fmrc_markets(id) on delete cascade,
  trigger        text not null default 'manual',
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  pages_read     int not null default 0,
  new_count      int not null default 0,
  updated_count  int not null default 0,
  removed_count  int not null default 0,
  failed_count   int not null default 0,
  status         text not null default 'running' check (status in ('running', 'done', 'failed', 'stopped')),
  error          text
);

create table if not exists fmrc_conversations (
  id               uuid primary key default gen_random_uuid(),
  market_id        int not null references fmrc_markets(id) on delete cascade,
  session_id       text not null,
  started_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now(),
  device           text not null default 'Desktop',
  message_count    int not null default 0,
  status           text not null default 'answered' check (status in ('answered', 'no_answer')),
  first_question   text,
  is_test          boolean not null default false
);
create index if not exists fmrc_conversations_session_idx on fmrc_conversations (market_id, session_id);
create index if not exists fmrc_conversations_started_idx on fmrc_conversations (market_id, started_at desc);

create table if not exists fmrc_messages (
  id                 uuid primary key default gen_random_uuid(),
  conversation_id    uuid not null references fmrc_conversations(id) on delete cascade,
  role               text not null check (role in ('user', 'assistant')),
  content            text not null,
  answered           boolean,
  sources            jsonb,
  people             jsonb,
  model              text,
  prompt_tokens      int not null default 0,
  completion_tokens  int not null default 0,
  cost_usd           numeric(12, 6) not null default 0,
  latency_ms         int,
  created_at         timestamptz not null default now()
);
create index if not exists fmrc_messages_conversation_idx on fmrc_messages (conversation_id, created_at);
create index if not exists fmrc_messages_created_idx on fmrc_messages (created_at);

create table if not exists fmrc_feedback (
  id           bigserial primary key,
  message_id   uuid not null unique references fmrc_messages(id) on delete cascade,
  rating       text not null check (rating in ('up', 'down')),
  reviewed     boolean not null default false,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);

create table if not exists fmrc_settings (
  market_id   int not null references fmrc_markets(id) on delete cascade,
  key         text not null,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (market_id, key)
);

create table if not exists fmrc_admin_users (
  id             serial primary key,
  email          text not null unique,
  password_hash  text not null,
  created_at     timestamptz not null default now(),
  last_login_at  timestamptz
);

-- Semantic search over chunks of one market. Excluded and removed pages are never returned.
create or replace function fmrc_match_chunks(
  query_embedding extensions.vector(1536),
  p_market_id int,
  match_count int default 8,
  min_similarity float default 0.3
)
returns table (chunk_id bigint, document_id bigint, content text, similarity float, url text, title text, type text)
language sql stable
set search_path = public, extensions
as $$
  select c.id, c.document_id, c.content, 1 - (c.embedding <=> query_embedding) as similarity, d.url, d.title, d.type
  from fmrc_chunks c
  join fmrc_documents d on d.id = c.document_id
  where c.market_id = p_market_id
    and d.status in ('synced', 'changed')
    and c.embedding is not null
    and 1 - (c.embedding <=> query_embedding) >= min_similarity
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Row Level Security on, no policies: only the server (database owner / service role) can read or write.
alter table fmrc_markets enable row level security;
alter table fmrc_documents enable row level security;
alter table fmrc_profiles enable row level security;
alter table fmrc_chunks enable row level security;
alter table fmrc_crawl_runs enable row level security;
alter table fmrc_conversations enable row level security;
alter table fmrc_messages enable row level security;
alter table fmrc_feedback enable row level security;
alter table fmrc_settings enable row level security;
alter table fmrc_admin_users enable row level security;

-- Keep our tables and function away from Supabase's public API roles.
revoke all on fmrc_markets, fmrc_documents, fmrc_profiles, fmrc_chunks, fmrc_crawl_runs, fmrc_conversations,
  fmrc_messages, fmrc_feedback, fmrc_settings, fmrc_admin_users from anon, authenticated;
revoke all on function fmrc_match_chunks(extensions.vector, int, int, float) from public, anon, authenticated;
