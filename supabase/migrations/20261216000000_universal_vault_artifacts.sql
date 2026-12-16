-- Universal vault artifacts, HNSW vector index, faster lease recovery, and hybrid search.
-- Safe to run idempotently on existing production Supabase databases.

alter table public.vault_documents
  add column if not exists content_hash text,
  add column if not exists page_count integer,
  add column if not exists progress_stage text,
  add column if not exists progress_done integer default 0,
  add column if not exists progress_total integer default 0,
  add column if not exists summary text,
  add column if not exists toc jsonb;

create index if not exists vault_documents_hash
  on public.vault_documents(vault_id, content_hash)
  where content_hash is not null;

-- HNSW index eliminates linear vector scans across large multi-tenant vaults.
create index if not exists vault_evidence_embedding_hnsw
  on public.vault_evidence
  using hnsw (embedding extensions.vector_cosine_ops)
  with (m = 16, ef_construction = 64);

-- Recover stalled jobs in 90 seconds (instead of 15 minutes) when a worker restarts.
create or replace function public.claim_vault_document() returns setof public.vault_documents
language plpgsql set search_path = '' as $$
begin
  update public.vault_documents set status = 'failed', error = 'Indexing was interrupted. Retry this file.', lease = null
    where status = 'indexing' and updated_at < now() - interval '90 seconds' and attempts >= 3;
  return query
    update public.vault_documents d set status = 'indexing', lease = gen_random_uuid(), attempts = attempts + 1, updated_at = now()
    where d.id = (
      select j.id from public.vault_documents j
      where j.status = 'queued' or (j.status = 'indexing' and j.updated_at < now() - interval '90 seconds' and j.attempts < 3)
      order by j.created_at limit 1 for update skip locked
    ) returning d.*;
end $$;

-- Hybrid RRF search combining English+simple FTS, HNSW vector distance, and exact figure matching.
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
    select e.id, e.search, e.embedding, e.location from public.vault_evidence e
    join public.vault_documents d on d.id = e.document_id
    join public.knowledge_vaults v on v.id = d.vault_id
    where v.owner_id = owner_key and v.id = vault_key and d.status = 'ready'
  ), terms as (
    select websearch_to_tsquery('simple', question) as exact,
      to_tsquery('simple', coalesce((select string_agg(quote_literal(t), ' | ')
        from unnest(tsvector_to_array(to_tsvector('simple', question))) as words(t)
        where length(t) > 1 and t not in ('what','when','how','was','were','the','is','in','did','we','to','for','of','and','from','it','that','this','show','draw','plot','chart','graph','compare')), '')) as any_word
  ), keyword as (
    select s.id, row_number() over (order by (s.search @@ terms.exact) desc, ts_rank_cd(s.search, terms.any_word) desc, s.id) as rank
    from scoped s cross join terms
    where terms.any_word is not null and s.search @@ terms.any_word
    order by rank limit 100
  ), semantic as (
    select s.id, row_number() over (order by s.embedding operator(extensions.<=>) query_vector, s.id) as rank
    from scoped s where query_vector is not null and s.embedding is not null order by rank limit 100
  ), ranked as (
    select coalesce(k.id, s.id) as id,
      coalesce(1.0 / (25 + k.rank), 0) * 1.25 + coalesce(1.0 / (25 + s.rank), 0) as score
    from keyword k full join semantic s on k.id = s.id
  )
  select e.id, d.name, e.location, e.content, e.cells
  from ranked r
  join public.vault_evidence e using(id)
  join public.vault_documents d on d.id = e.document_id
  order by r.score desc, r.id
  limit least(greatest(take_count, 1), 48)
$$;

revoke execute on function public.claim_vault_document(), public.search_vault(text,uuid,text,extensions.vector,int) from public, anon, authenticated;
grant execute on function public.claim_vault_document(), public.search_vault(text,uuid,text,extensions.vector,int) to service_role;
