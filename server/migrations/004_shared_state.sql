-- State that must hold across several server instances (serverless hosting runs many at once).

-- Signed-out admin tokens, until they expire.
create table if not exists fmrc_revoked_tokens (
  jti         uuid primary key,
  expires_at  timestamptz not null
);
create index if not exists fmrc_revoked_tokens_expires_idx on fmrc_revoked_tokens (expires_at);
alter table fmrc_revoked_tokens enable row level security;
revoke all on fmrc_revoked_tokens from anon, authenticated;

-- At most one running crawl per market: the database is the lock, not one process's memory.
update fmrc_crawl_runs set status = 'failed', finished_at = now(), error = 'Stopped before the crawl lock was introduced'
  where status = 'running' and started_at < now() - interval '20 minutes';
create unique index if not exists fmrc_crawl_runs_one_running_idx on fmrc_crawl_runs (market_id) where status = 'running';
