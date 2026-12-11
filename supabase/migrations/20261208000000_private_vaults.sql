create extension if not exists vector with schema extensions;

create table public.knowledge_vaults (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

create table public.vault_documents (
  id uuid primary key,
  vault_id uuid not null references public.knowledge_vaults(id) on delete cascade,
  name text not null,
  object_key text not null unique,
  status text not null default 'queued' check (status in ('queued','indexing','ready','failed','deleting')),
  error text,
  attempts integer not null default 0,
  lease uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index vault_documents_vault on public.vault_documents(vault_id);
create index vault_documents_jobs on public.vault_documents(status, updated_at);

create table public.vault_evidence (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.vault_documents(id) on delete cascade,
  location text not null,
  content text not null,
  cells jsonb,
  embedding extensions.vector(512),
  search tsvector generated always as (to_tsvector('simple', content)) stored
);
create index vault_evidence_document on public.vault_evidence(document_id);
create index vault_evidence_search on public.vault_evidence using gin(search);

alter table public.knowledge_vaults enable row level security;
alter table public.vault_documents enable row level security;
alter table public.vault_evidence enable row level security;
create policy vault_owner on public.knowledge_vaults for select to authenticated using (owner_id = (select auth.uid()));
create policy vault_document_owner on public.vault_documents for select to authenticated using (
  exists (select 1 from public.knowledge_vaults v where v.id = vault_id and v.owner_id = (select auth.uid()))
);
create policy vault_evidence_owner on public.vault_evidence for select to authenticated using (
  exists (select 1 from public.vault_documents d join public.knowledge_vaults v on v.id = d.vault_id
    where d.id = document_id and v.owner_id = (select auth.uid()))
);
revoke all on public.knowledge_vaults, public.vault_documents, public.vault_evidence from anon, authenticated;
grant select, insert, update, delete on public.knowledge_vaults, public.vault_documents, public.vault_evidence to service_role;
grant usage, select on sequence public.vault_evidence_id_seq to service_role;

insert into storage.buckets (id, name, public, file_size_limit)
values ('stash-vault-files', 'stash-vault-files', false, 12582912)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create function public.claim_vault_document() returns setof public.vault_documents
language plpgsql set search_path = '' as $$
begin
  update public.vault_documents set status = 'failed', error = 'Indexing was interrupted. Retry this file.', lease = null
    where status = 'indexing' and updated_at < now() - interval '15 minutes' and attempts >= 3;
  return query
    update public.vault_documents d set status = 'indexing', lease = gen_random_uuid(), attempts = attempts + 1, updated_at = now()
    where d.id = (
      select j.id from public.vault_documents j
      where j.status = 'queued' or (j.status = 'indexing' and j.updated_at < now() - interval '15 minutes' and j.attempts < 3)
      order by j.created_at limit 1 for update skip locked
    ) returning d.*;
end $$;

create function public.finish_vault_document(document_key uuid, job_lease uuid, entries jsonb, vectors jsonb)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform 1 from public.vault_documents where id = document_key and lease = job_lease and status = 'indexing' for update;
  if not found then return false; end if;
  delete from public.vault_evidence where document_id = document_key;
  insert into public.vault_evidence(document_id, location, content, cells, embedding)
    select document_key, entry->>'location', entry->>'content', nullif(entry->'cells','null'::jsonb),
      (vectors->>((entry->>'vector_index')::integer))::extensions.vector
    from jsonb_array_elements(entries) as entry;
  update public.vault_documents set status = 'ready', error = null, lease = null, updated_at = now() where id = document_key;
  return true;
end $$;

create function public.search_vault(owner_key uuid, vault_key uuid, question text, query_vector extensions.vector, take_count int default 24)
returns table (id bigint, name text, location text, content text, cells jsonb)
language sql stable set search_path = '' as $$
  with scoped as materialized (
    select e.id,e.search,e.embedding from public.vault_evidence e
    join public.vault_documents d on d.id = e.document_id
    join public.knowledge_vaults v on v.id = d.vault_id
    where v.owner_id = owner_key and v.id = vault_key and d.status = 'ready'
  ), terms as (
    select websearch_to_tsquery('simple', question) as exact,
      to_tsquery('simple', coalesce((select string_agg(quote_literal(t), ' | ')
        from unnest(tsvector_to_array(to_tsvector('simple', question))) as words(t)
        where length(t) > 1 and t not in ('what','when','how','was','were','the','is','in','did','we','to','for','of','and','from','it','that','this','show','chart','compare')), '')) as any_word
  ), keyword as (
    select e.id, row_number() over (order by (e.search @@ terms.exact) desc, ts_rank_cd(e.search, terms.any_word) desc, e.id) as rank
    from public.vault_evidence e join public.vault_documents d on d.id = e.document_id
    join public.knowledge_vaults v on v.id = d.vault_id cross join terms
    where v.owner_id = owner_key and v.id = vault_key and d.status = 'ready' and e.search @@ terms.any_word
    order by rank limit 100
  ), semantic as (
    select s.id, row_number() over (order by s.embedding operator(extensions.<=>) query_vector, s.id) as rank
    from scoped s where query_vector is not null and s.embedding is not null order by rank limit 100
  ), ranked as (
    select coalesce(k.id,s.id) as id, coalesce(1.0/(30+k.rank),0)*1.25+coalesce(1.0/(30+s.rank),0) as score
    from keyword k full join semantic s on k.id = s.id
  )
  select e.id,d.name,e.location,e.content,e.cells from ranked r join public.vault_evidence e using(id)
  join public.vault_documents d on d.id = e.document_id
  order by r.score desc,r.id limit least(greatest(take_count,1),48)
$$;

revoke execute on function public.claim_vault_document(), public.finish_vault_document(uuid,uuid,jsonb,jsonb),
  public.search_vault(uuid,uuid,text,extensions.vector,int) from public, anon, authenticated;
grant execute on function public.claim_vault_document(), public.finish_vault_document(uuid,uuid,jsonb,jsonb),
  public.search_vault(uuid,uuid,text,extensions.vector,int) to service_role;
