alter table public.vault_answer_feedback
  add column if not exists question text,
  add column if not exists shown_card jsonb;
notify pgrst, 'reload schema';
