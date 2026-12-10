-- A clarifying question from the assistant is its own result, not "no answer".
-- Only fmrc_ objects are changed.
alter table fmrc_messages drop constraint if exists fmrc_messages_outcome_check;
alter table fmrc_messages add constraint fmrc_messages_outcome_check
  check (outcome in ('answered', 'no_answer', 'clarifying', 'refused', 'limited'));

alter table fmrc_conversations drop constraint if exists fmrc_conversations_status_check;
alter table fmrc_conversations add constraint fmrc_conversations_status_check
  check (status in ('answered', 'clarifying', 'no_answer'));
