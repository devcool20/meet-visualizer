create table public.vault_answer_feedback (
  owner_id text not null,
  card_id uuid not null,
  reason text not null check (reason in ('wrong_subject', 'wrong_values', 'missing_evidence', 'unclear_card')),
  reported_at timestamptz not null default now(),
  reviewed_at timestamptz,
  primary key (owner_id, card_id)
);

alter table public.vault_answer_feedback enable row level security;
revoke all on public.vault_answer_feedback from public, anon, authenticated;
grant select, insert, update on public.vault_answer_feedback to service_role;
create index vault_answer_feedback_pending on public.vault_answer_feedback (reported_at) where reviewed_at is null;
