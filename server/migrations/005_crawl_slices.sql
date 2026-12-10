-- Crawls can run in time-limited slices (serverless hosting stops a request after 300 s):
-- the progress is saved here between slices, and the heartbeat shows the run is still alive.
alter table fmrc_crawl_runs add column if not exists state jsonb;
alter table fmrc_crawl_runs add column if not exists heartbeat_at timestamptz;
