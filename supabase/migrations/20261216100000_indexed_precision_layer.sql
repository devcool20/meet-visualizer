-- Four-index Postgres precision layer:
--   1. Denormalized single-table vault_evidence + Partial HNSW (no MATERIALIZED CTE, no join)
--   2. Dual English (stemmed) + Simple weighted FTS across content, location, doc_name, section_path
--   3. Structured tables & figures preserved in cells JSONB
--   4. Atomic vault_facts precision table for exact numerals, shares, hours, and years

alter table public.vault_evidence
  add column if not exists vault_id uuid,
  add column if not exists owner_id text,
  add column if not exists doc_status text not null default 'ready',
  add column if not exists doc_name text not null default '',
  add column if not exists artifact_type text not null default 'text_passage',
  add column if not exists section_path text,
  add column if not exists page_num integer,
  add column if not exists is_footnote boolean not null default false;

-- Backfill existing rows cleanly before creating partial indexes
update public.vault_evidence e
set
  vault_id = d.vault_id,
  owner_id = v.owner_id,
  doc_status = d.status,
  doc_name = d.name,
  artifact_type = coalesce(
    (
      select c->>'text'
      from jsonb_array_elements(coalesce(e.cells, '[]'::jsonb)) c
      where c->>'heading' = '__vault_artifact'
      limit 1
    ),
    'text_passage'
  )
from public.vault_documents d
join public.knowledge_vaults v on v.id = d.vault_id
where e.document_id = d.id
  and (e.vault_id is null or e.owner_id is null);

alter table public.vault_evidence
  add column if not exists search_en tsvector generated always as (
    setweight(to_tsvector('english', coalesce(location, '') || ' ' || coalesce(doc_name, '') || ' ' || coalesce(section_path, '')), 'A') ||
    setweight(to_tsvector('english', content), 'B')
  ) stored,
  add column if not exists search_loc tsvector generated always as (
    to_tsvector('simple', coalesce(location, '') || ' ' || coalesce(doc_name, '') || ' ' || coalesce(section_path, ''))
  ) stored;

-- Rebuild HNSW as a selective partial index directly on vault_evidence so Postgres uses HNSW cleanly with zero joins
drop index if exists public.vault_evidence_embedding_hnsw;
create index vault_evidence_embedding_hnsw
  on public.vault_evidence
  using hnsw (embedding extensions.vector_cosine_ops)
  with (m = 16, ef_construction = 64)
  where doc_status = 'ready' and embedding is not null and not is_footnote;

create index if not exists vault_evidence_search_en
  on public.vault_evidence using gin(search_en)
  where doc_status = 'ready' and not is_footnote;

create index if not exists vault_evidence_search_loc
  on public.vault_evidence using gin(search_loc)
  where doc_status = 'ready';

create index if not exists vault_evidence_scope
  on public.vault_evidence(vault_id, owner_id, artifact_type)
  where doc_status = 'ready' and not is_footnote;

-- Dedicated atomic facts table for sub-5ms exact numerical / survey / metric lookups
create table if not exists public.vault_facts (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.vault_documents(id) on delete cascade,
  vault_id uuid not null references public.knowledge_vaults(id) on delete cascade,
  owner_id text not null,
  doc_status text not null default 'ready',
  doc_name text not null default '',
  metric text not null,
  value_num double precision,
  value_text text not null,
  unit text,
  period text,
  entity text,
  section_path text,
  page_num integer,
  source_span text not null,
  embedding_marker text not null default '',
  search_en tsvector generated always as (
    to_tsvector('english', coalesce(metric, '') || ' ' || coalesce(entity, '') || ' ' || coalesce(period, '') || ' ' || coalesce(section_path, '') || ' ' || coalesce(source_span, ''))
  ) stored,
  search_simple tsvector generated always as (
    to_tsvector('simple', coalesce(metric, '') || ' ' || coalesce(entity, '') || ' ' || coalesce(period, '') || ' ' || coalesce(source_span, ''))
  ) stored
);

alter table public.vault_facts enable row level security;
revoke all on public.vault_facts from anon, authenticated;
grant select, insert, update, delete on public.vault_facts to service_role;
grant usage, select on sequence public.vault_facts_id_seq to service_role;

create index if not exists vault_facts_scope
  on public.vault_facts(vault_id, owner_id)
  where doc_status = 'ready';
create index if not exists vault_facts_search_en
  on public.vault_facts using gin(search_en)
  where doc_status = 'ready';
create index if not exists vault_facts_search_simple
  on public.vault_facts using gin(search_simple)
  where doc_status = 'ready';

-- Keep denormalized doc_status in sync when documents change status (e.g. 'deleting' / 'ready' / 'failed')
create or replace function public.sync_vault_evidence_doc_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    update public.vault_evidence set doc_status = new.status where document_id = new.id;
    update public.vault_facts set doc_status = new.status where document_id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists trg_sync_vault_evidence_doc_status on public.vault_documents;
create trigger trg_sync_vault_evidence_doc_status
  after update of status on public.vault_documents
  for each row execute function public.sync_vault_evidence_doc_status();

-- Atomic completion populates BOTH vault_evidence (denormalized) AND vault_facts from entries[]
create or replace function public.finish_vault_document(
  document_key uuid,
  job_lease uuid,
  entries jsonb,
  vectors jsonb
)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_vault_id uuid;
  v_owner_id text;
  v_doc_name text;
begin
  select d.vault_id, v.owner_id, d.name
  into v_vault_id, v_owner_id, v_doc_name
  from public.vault_documents d
  join public.knowledge_vaults v on v.id = d.vault_id
  where d.id = document_key and d.lease = job_lease and d.status = 'indexing'
  for update of d;

  if not found then return false; end if;

  delete from public.vault_evidence where document_id = document_key;
  delete from public.vault_facts where document_id = document_key;

  insert into public.vault_evidence (
    document_id, vault_id, owner_id, doc_status, doc_name,
    artifact_type, section_path, page_num, is_footnote,
    location, content, cells, embedding
  )
  select
    document_key,
    v_vault_id,
    v_owner_id,
    'ready',
    v_doc_name,
    coalesce(
      (select c->>'text' from jsonb_array_elements(coalesce(entry->'cells', '[]'::jsonb)) c where c->>'heading' = '__vault_artifact' limit 1),
      'text_passage'
    ),
    nullif(entry->>'section_path', ''),
    nullif(entry->>'page_num', '')::integer,
    coalesce((entry->>'is_footnote')::boolean, false),
    entry->>'location',
    entry->>'content',
    nullif(entry->'cells', 'null'::jsonb),
    (vectors->>((entry->>'vector_index')::integer))::extensions.vector
  from jsonb_array_elements(entries) as entry
  where coalesce(
    (select c->>'text' from jsonb_array_elements(coalesce(entry->'cells', '[]'::jsonb)) c where c->>'heading' = '__vault_artifact' limit 1),
    'text_passage'
  ) <> 'atomic_fact';

  -- Populate typed vault_facts rows cleanly from atomic_fact payloads inside entries[]
  insert into public.vault_facts (
    document_id, vault_id, owner_id, doc_status, doc_name,
    metric, value_num, value_text, unit, period, entity,
    section_path, page_num, source_span, embedding_marker
  )
  select
    document_key,
    v_vault_id,
    v_owner_id,
    'ready',
    v_doc_name,
    coalesce(payload->>'metric', 'Fact'),
    nullif(payload->>'valueNum', '')::double precision,
    coalesce(payload->>'valueText', ''),
    nullif(payload->>'unit', ''),
    nullif(payload->>'period', ''),
    nullif(payload->>'entity', ''),
    nullif(payload->>'sectionPath', ''),
    nullif(payload->>'pageNumber', '')::integer,
    coalesce(payload->>'sourceSpan', entry->>'content'),
    case
      when position(' · embedding:' in (entry->>'location')) > 0
        then substring(entry->>'location' from ' · embedding:.*$')
      else ''
    end
  from jsonb_array_elements(entries) as entry
  cross join lateral (
    select (
      select (c->>'text')::jsonb
      from jsonb_array_elements(coalesce(entry->'cells', '[]'::jsonb)) c
      where c->>'heading' = '__vault_payload'
      limit 1
    ) as payload
  ) p
  where exists (
    select 1 from jsonb_array_elements(coalesce(entry->'cells', '[]'::jsonb)) c
    where c->>'heading' = '__vault_artifact' and c->>'text' = 'atomic_fact'
  ) and payload is not null;

  update public.vault_documents
  set status = 'ready', error = null, lease = null,
      progress_stage = 'ready', progress_done = 1, progress_total = 1,
      updated_at = now()
  where id = document_key;

  return true;
end $$;

-- Unified single-trip search across:
--   1) Partial HNSW (with ef_search=160 and iterative_scan when pgvector 0.8+)
--   2) Dual English stemmed + Simple weighted FTS (content + location + doc_name + section_path)
--   3) Structured figure / table / figure-N / chart-kind SQL boosts
--   4) Exact Atomic Facts table precision branch
create or replace function public.search_vault(
  owner_key text,
  vault_key uuid,
  question text,
  query_vector extensions.vector,
  take_count int default 24
)
returns table (id bigint, name text, location text, content text, cells jsonb)
language plpgsql set search_path = '' as $$
declare
  v_wants_figure boolean;
  v_wants_fact boolean;
  v_fig_num text;
  v_wants_bar boolean;
  v_wants_pie boolean;
  v_ts_en tsquery;
  v_ts_simple tsquery;
  v_exact_en tsquery;
begin
  perform set_config('hnsw.ef_search', '160', true);
  begin
    perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  exception when others then
    null;
  end;

  v_wants_figure := question ~* '\y(figure|fig\.?|chart|graph|plot|diagram|bar|pie|donut|line|histogram|distribution|representation|visuali[sz]e|meme)\y';
  v_wants_fact := question ~* '\y(how\s+many|how\s+much|what\s+(?:share|percent|percentage|number|amount|average|mean)|which\s+year|total)\y';
  v_fig_num := (regexp_match(question, '\y(?:figure|fig\.?)\s*(\d+[a-z]?)\y', 'i'))[1];
  v_wants_bar := question ~* '\ybars?\y';
  v_wants_pie := question ~* '\y(pie|donut|doughnut)\y';

  v_exact_en := websearch_to_tsquery('english', question);

  select nullif(to_tsquery('english', coalesce(nullif((
    select string_agg(quote_literal(t), ' | ')
    from unnest(tsvector_to_array(to_tsvector('english', question))) as words(t)
    where length(t) > 1
      and t not in ('what','when','how','was','were','the','is','in','did','we','to','for','of','and','from','it','that','this','show','draw','plot','chart','graph','compar','percent','percentag','share','number','mani','much','can','you','pleas','give','tell','bar','pie')
  ), ''), '')::text)::tsquery, ''::tsquery) into v_ts_en;

  select nullif(to_tsquery('simple', coalesce(nullif((
    select string_agg(quote_literal(t), ' | ')
    from unnest(tsvector_to_array(to_tsvector('simple', question))) as words(t)
    where length(t) > 1
      and t not in ('what','when','how','was','were','the','is','in','did','we','to','for','of','and','from','it','that','this','show','draw','plot','chart','graph','compare','percentage','percent','share','many','much','can','you','please','give','tell','bar','bars','pie')
  ), ''), '')::text)::tsquery, ''::tsquery) into v_ts_simple;

  return query
  with keyword as (
    select
      e.id,
      row_number() over (
        order by
          (case when v_fig_num is not null and e.location ilike ('%Figure ' || v_fig_num || '%') then 1 else 0 end) desc,
          (case when v_exact_en is not null and v_exact_en::text <> '' and e.search_en @@ v_exact_en then 1 else 0 end) desc,
          (coalesce(ts_rank_cd(e.search_en, v_ts_en), 0) * 1.4 + coalesce(ts_rank_cd(e.search, v_ts_simple), 0) + coalesce(ts_rank_cd(e.search_loc, v_ts_simple), 0) * 1.5) desc,
          e.id
      ) as rank,
      e.artifact_type,
      e.location,
      e.cells
    from public.vault_evidence e
    where e.vault_id = vault_key
      and e.owner_id = owner_key
      and e.doc_status = 'ready'
      and not e.is_footnote
      and (
        (v_ts_en is not null and v_ts_en::text <> '' and e.search_en @@ v_ts_en)
        or (v_ts_simple is not null and v_ts_simple::text <> '' and (e.search @@ v_ts_simple or e.search_loc @@ v_ts_simple))
        or (v_fig_num is not null and e.location ilike ('%Figure ' || v_fig_num || '%'))
      )
    order by rank
    limit 100
  ),
  semantic as (
    select
      e.id,
      row_number() over (order by e.embedding operator(extensions.<=>) query_vector, e.id) as rank
    from public.vault_evidence e
    where e.vault_id = vault_key
      and e.owner_id = owner_key
      and e.doc_status = 'ready'
      and not e.is_footnote
      and query_vector is not null
      and e.embedding is not null
    order by e.embedding operator(extensions.<=>) query_vector
    limit 100
  ),
  fused as (
    select
      coalesce(k.id, s.id) as id,
      (
        coalesce(1.0 / (25 + k.rank), 0) * 1.25 +
        coalesce(1.0 / (25 + s.rank), 0) +
        case
          when v_wants_figure and e.artifact_type = 'extracted_figure' then 0.035
          when v_wants_figure and e.artifact_type = 'structured_table' then 0.022
          else 0
        end +
        case
          when v_wants_bar and e.artifact_type = 'extracted_figure' and coalesce(e.cells::text, '') ~* '"kind"\s*:\s*"[^"]*bar' then 0.030
          when v_wants_pie and e.artifact_type = 'extracted_figure' and coalesce(e.cells::text, '') ~* '"kind"\s*:\s*"(pie|donut)' then 0.030
          else 0
        end +
        case
          when v_fig_num is not null and e.location ilike ('%Figure ' || v_fig_num || '%') then 0.12
          else 0
        end
      ) as score
    from keyword k
    full join semantic s on k.id = s.id
    join public.vault_evidence e on e.id = coalesce(k.id, s.id)
  ),
  fact_hits as (
    select
      -f.id as id,
      (
        case when v_wants_fact then 0.08 else 0.045 end +
        coalesce(ts_rank_cd(f.search_en, v_ts_en), 0) * 0.04 +
        coalesce(ts_rank_cd(f.search_simple, v_ts_simple), 0) * 0.03
      ) as score,
      f.doc_name as name,
      ('Page ' || coalesce(f.page_num::text, '?') || ' · Fact' || f.embedding_marker) as location,
      (f.metric || ': ' || f.value_text || coalesce(' ' || f.unit, '') ||
       coalesce(' (' || f.entity || ')', '') || coalesce(' [' || f.period || ']', '') ||
       ' — "' || f.source_span || '"') as content,
      jsonb_build_array(
        jsonb_build_object('heading', '__vault_artifact', 'text', 'atomic_fact'),
        jsonb_build_object('heading', '__vault_payload', 'text', jsonb_build_object(
          'metric', f.metric,
          'valueNum', f.value_num,
          'valueText', f.value_text,
          'unit', f.unit,
          'period', f.period,
          'entity', f.entity,
          'sectionPath', f.section_path,
          'pageNumber', f.page_num,
          'sourceSpan', f.source_span
        )::text)
      ) as cells
    from public.vault_facts f
    where f.vault_id = vault_key
      and f.owner_id = owner_key
      and f.doc_status = 'ready'
      and (
        (v_ts_en is not null and f.search_en @@ v_ts_en)
        or (v_ts_simple is not null and f.search_simple @@ v_ts_simple)
      )
    order by score desc, f.id
    limit 8
  ),
  combined as (
    select
      e.id,
      e.doc_name as name,
      e.location,
      e.content,
      e.cells,
      f.score
    from fused f
    join public.vault_evidence e on e.id = f.id
    union all
    select fh.id, fh.name, fh.location, fh.content, fh.cells, fh.score
    from fact_hits fh
  )
  select c.id, c.name, c.location, c.content, c.cells
  from combined c
  order by c.score desc, c.id
  limit least(greatest(take_count, 1), 48);
end $$;

revoke execute on function public.finish_vault_document(uuid,uuid,jsonb,jsonb),
  public.search_vault(text,uuid,text,extensions.vector,int),
  public.sync_vault_evidence_doc_status() from public, anon, authenticated;
grant execute on function public.finish_vault_document(uuid,uuid,jsonb,jsonb),
  public.search_vault(text,uuid,text,extensions.vector,int) to service_role;
