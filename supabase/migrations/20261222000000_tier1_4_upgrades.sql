-- Orumi Tiers 1-4 additive upgrade:
-- 1. Vault Cheat Sheet column on knowledge_vaults
-- 2. Persistent cross-session meeting memory table (zero raw audio, owner+vault scoped)
-- 3. Proactive background re-indexing for fallback_regex / pre-v3 documents in claim_refresh_v3()

begin;

-- 1. Auto-generated Vault Cheat Sheet (cross-doc map of metrics, periods, entities, overlaps)
alter table public.knowledge_vaults
  add column if not exists cheat_sheet jsonb;

-- 2. Persistent cross-session meeting memory (compact post-call summaries only; NO raw audio)
create table if not exists public.vault_meeting_memory (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  vault_id uuid not null references public.knowledge_vaults(id) on delete cascade,
  room_id text,
  title text not null,
  key_cards jsonb not null default '[]'::jsonb,
  decisions jsonb not null default '[]'::jsonb,
  open_questions jsonb not null default '[]'::jsonb,
  entities jsonb not null default '[]'::jsonb,
  ended_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.vault_meeting_memory enable row level security;
revoke all on public.vault_meeting_memory from anon, authenticated;
grant select, insert, update, delete on public.vault_meeting_memory to service_role;

create index if not exists vault_meeting_memory_scope
  on public.vault_meeting_memory(owner_id, vault_id, ended_at desc);

-- 3. Upgrade claim_refresh_v3() so pre-v3 docs AND fallback_regex docs auto-upgrade 1 at a time in background
create or replace function public.claim_refresh_v3() returns setof public.vault_documents
language sql set search_path = '' as $$
  update public.vault_documents
  set lease = gen_random_uuid(), refresh_tries = refresh_tries + 1, updated_at = now()
  where id = (
    select d.id from public.vault_documents d
    where d.status = 'ready'
      and (
        coalesce(d.index_revision, 0) < 3
        or d.fact_status = 'fallback_regex'
      )
      and d.refresh_tries < 4
      and (d.lease is null or d.updated_at < now() - interval '10 minutes')
      and (d.refresh_tries = 0 or d.updated_at < now() - interval '10 minutes')
    order by
      case when coalesce(d.index_revision, 0) < 3 then 0 else 1 end,
      d.refresh_tries,
      d.updated_at
    limit 1 for update skip locked
  ) returning *;
$$;

revoke execute on function public.claim_refresh_v3() from public, anon, authenticated;
grant execute on function public.claim_refresh_v3() to service_role;

commit;
