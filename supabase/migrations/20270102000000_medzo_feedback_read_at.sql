-- Track whether an administrator has opened each feedback message.
-- Existing messages start unread (NULL) and are marked when shown in the inbox.
alter table public.medzo_feedback
  add column if not exists read_at timestamptz;

-- The profile indicator only asks whether at least one new unread message exists.
create index if not exists medzo_feedback_unread_idx
  on public.medzo_feedback (created_at desc)
  where status = 'new' and read_at is null;
