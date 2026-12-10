-- Embedding tokens per crawl run, for cost tracking.
alter table fmrc_crawl_runs add column if not exists embedding_tokens int not null default 0;
