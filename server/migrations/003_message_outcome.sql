-- How each assistant answer ended: answered, no_answer (fallback), refused (off-topic or rule-breaking), limited (budget or spam).
alter table fmrc_messages add column if not exists outcome text check (outcome in ('answered', 'no_answer', 'refused', 'limited'));
create index if not exists fmrc_messages_outcome_idx on fmrc_messages (outcome, created_at);
