-- Allow Clerk user IDs (e.g. user_2...) as knowledge_vaults.owner_id.
-- Engine enforces ownership via verified Clerk JWTs using the service_role client.

drop policy if exists vault_owner on public.knowledge_vaults;
drop policy if exists vault_document_owner on public.vault_documents;
drop policy if exists vault_evidence_owner on public.vault_evidence;

alter table public.knowledge_vaults
  drop constraint if exists knowledge_vaults_owner_id_fkey;

alter table public.knowledge_vaults
  alter column owner_id type text using owner_id::text;

create index if not exists knowledge_vaults_owner_created
  on public.knowledge_vaults(owner_id, created_at desc);

drop function if exists public.search_vault(uuid, uuid, text, extensions.vector, int);

create or replace function public.search_vault(
  owner_key text,
  vault_key uuid,
  question text,
  query_vector extensions.vector,
  take_count int default 24
)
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

revoke execute on function public.search_vault(text,uuid,text,extensions.vector,int) from public, anon, authenticated;
grant execute on function public.search_vault(text,uuid,text,extensions.vector,int) to service_role;
