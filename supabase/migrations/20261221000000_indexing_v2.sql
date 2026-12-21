-- Indexing v2: strictly additive, zero-downtime upgrade for Orumi Agentic Intelligence.
-- Existing search_vault / search_vault_scoped and already-ready documents keep working untouched.
-- Apply with service_role privileges (Supabase SQL editor or migration runner).

begin;

-- 1. Proper embedding_model and chunk ordering columns on vault_evidence
alter table public.vault_evidence
  add column if not exists embedding_model text,
  add column if not exists chunk_index integer,
  add column if not exists page_end integer;

update public.vault_evidence
set embedding_model = substring(location from ' · embedding:(.+)$')
where embedding_model is null
  and position(' · embedding:' in location) > 0;

create index if not exists vault_evidence_embed_model_scope
  on public.vault_evidence(vault_id, owner_id, embedding_model, artifact_type)
  where doc_status = 'ready' and not is_footnote;

-- 2. Vector embeddings on vault_facts so semantic queries ("Q4 profits") match ("Net Income" / "EBITDA")
alter table public.vault_facts
  add column if not exists embedding extensions.vector(512),
  add column if not exists embedding_model text;

update public.vault_facts
set embedding_model = substring(embedding_marker from ' · embedding:(.+)$')
where embedding_model is null
  and position(' · embedding:' in embedding_marker) > 0;

create index if not exists vault_facts_embedding_hnsw
  on public.vault_facts
  using hnsw (embedding extensions.vector_cosine_ops)
  with (m = 16, ef_construction = 64)
  where doc_status = 'ready' and embedding is not null;

-- 3. Document-level summary, catalog, and honest fact extraction status
alter table public.vault_documents
  add column if not exists doc_summary text,
  add column if not exists doc_catalog jsonb,
  add column if not exists fact_status text;

-- 4. Per-page / per-slide index map for fast agent browsing (get_doc_map / read_pages)
create table if not exists public.vault_pages (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.vault_documents(id) on delete cascade,
  vault_id uuid not null references public.knowledge_vaults(id) on delete cascade,
  owner_id text not null,
  doc_status text not null default 'ready',
  page_num integer not null,
  title text not null default '',
  synopsis text not null default '',
  headings text[] not null default '{}',
  has_visual boolean not null default false,
  word_count integer not null default 0,
  search_en tsvector,
  unique (document_id, page_num)
);

create or replace function public.vault_pages_set_search_en()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.search_en :=
    pg_catalog.setweight(pg_catalog.to_tsvector('pg_catalog.english'::regconfig, coalesce(new.title, '') || ' ' || coalesce(pg_catalog.array_to_string(new.headings, ' '), '')), 'A') ||
    pg_catalog.setweight(pg_catalog.to_tsvector('pg_catalog.english'::regconfig, coalesce(new.synopsis, '')), 'B');
  return new;
end $$;

revoke execute on function public.vault_pages_set_search_en() from public, anon, authenticated;

drop trigger if exists vault_pages_search_en_trg on public.vault_pages;
create trigger vault_pages_search_en_trg
  before insert or update of title, headings, synopsis on public.vault_pages
  for each row execute function public.vault_pages_set_search_en();

alter table public.vault_pages enable row level security;
revoke all on public.vault_pages from anon, authenticated;
grant select, insert, update, delete on public.vault_pages to service_role;
grant usage, select on sequence public.vault_pages_id_seq to service_role;

create index if not exists vault_pages_scope
  on public.vault_pages(vault_id, owner_id, document_id, page_num)
  where doc_status = 'ready';
create index if not exists vault_pages_search_en
  on public.vault_pages using gin(search_en)
  where doc_status = 'ready';

-- 5. Relational full-table storage (removes 200-row cap and enables exact SQL queries up to 2,500 rows)
create table if not exists public.vault_tables (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.vault_documents(id) on delete cascade,
  vault_id uuid not null references public.knowledge_vaults(id) on delete cascade,
  owner_id text not null,
  doc_status text not null default 'ready',
  title text not null,
  location text not null,
  page_num integer,
  headers jsonb not null default '[]'::jsonb,
  units jsonb not null default '{}'::jsonb,
  qualification text,
  basis text not null default 'unspecified',
  row_count integer not null default 0
);

create table if not exists public.vault_table_rows (
  table_id uuid not null references public.vault_tables(id) on delete cascade,
  row_index integer not null,
  data jsonb not null,
  units jsonb,
  primary key (table_id, row_index)
);

alter table public.vault_tables enable row level security;
alter table public.vault_table_rows enable row level security;
revoke all on public.vault_tables, public.vault_table_rows from anon, authenticated;
grant select, insert, update, delete on public.vault_tables, public.vault_table_rows to service_role;

create index if not exists vault_tables_scope
  on public.vault_tables(vault_id, owner_id, document_id)
  where doc_status = 'ready';

-- Keep doc_status in sync across all denormalized tables
create or replace function public.sync_vault_evidence_doc_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    update public.vault_evidence set doc_status = new.status where document_id = new.id;
    update public.vault_facts set doc_status = new.status where document_id = new.id;
    update public.vault_pages set doc_status = new.status where document_id = new.id;
    update public.vault_tables set doc_status = new.status where document_id = new.id;
  end if;
  return new;
end $$;

revoke execute on function public.sync_vault_evidence_doc_status() from public, anon, authenticated;

-- 6. Zero-downtime background refresh v3 (existing ready revision stays searchable until commit)
create or replace function public.claim_refresh_v3() returns setof public.vault_documents
language sql set search_path = '' as $$
  update public.vault_documents
  set lease = gen_random_uuid(), refresh_tries = refresh_tries + 1, updated_at = now()
  where id = (
    select d.id from public.vault_documents d
    where d.status = 'ready' and coalesce(d.index_revision, 0) < 3 and d.refresh_tries < 3
      and (d.lease is null or d.updated_at < now() - interval '10 minutes')
      and (d.refresh_tries = 0 or d.updated_at < now() - interval '5 minutes')
    order by coalesce(d.index_revision, 0), d.refresh_tries, d.updated_at
    limit 1 for update skip locked
  ) returning *;
$$;

create or replace function public.finish_index_v3(
  document_key uuid,
  job_lease uuid,
  entries jsonb,
  vectors jsonb,
  pages jsonb default '[]'::jsonb,
  tables jsonb default '[]'::jsonb,
  doc_meta jsonb default '{}'::jsonb
)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_vault_id uuid;
  v_owner_id text;
  v_doc_name text;
  v_table jsonb;
  v_table_id uuid;
begin
  select d.vault_id, v.owner_id, d.name
  into v_vault_id, v_owner_id, v_doc_name
  from public.vault_documents d
  join public.knowledge_vaults v on v.id = d.vault_id
  where d.id = document_key and d.lease = job_lease and d.status in ('ready', 'indexing')
  for update of d;

  if not found then return false; end if;

  update public.vault_documents set status = 'indexing' where id = document_key;

  delete from public.vault_evidence where document_id = document_key;
  delete from public.vault_facts where document_id = document_key;
  delete from public.vault_pages where document_id = document_key;
  delete from public.vault_tables where document_id = document_key;

  insert into public.vault_evidence (
    document_id, vault_id, owner_id, doc_status, doc_name,
    artifact_type, section_path, page_num, is_footnote,
    location, content, cells, embedding, embedding_model, chunk_index, page_end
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
    case when entry->>'vector_index' is not null then (vectors->>((entry->>'vector_index')::integer))::extensions.vector else null end,
    coalesce(nullif(entry->>'embedding_model', ''), substring(entry->>'location' from ' · embedding:(.+)$')),
    nullif(entry->>'chunk_index', '')::integer,
    nullif(entry->>'page_end', '')::integer
  from jsonb_array_elements(entries) as entry
  where coalesce(
    (select c->>'text' from jsonb_array_elements(coalesce(entry->'cells', '[]'::jsonb)) c where c->>'heading' = '__vault_artifact' limit 1),
    'text_passage'
  ) <> 'atomic_fact';

  insert into public.vault_facts (
    document_id, vault_id, owner_id, doc_status, doc_name,
    metric, value_num, value_text, unit, period, entity,
    section_path, page_num, source_span, embedding_marker,
    embedding, embedding_model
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
    end,
    case when entry->>'vector_index' is not null then (vectors->>((entry->>'vector_index')::integer))::extensions.vector else null end,
    coalesce(nullif(entry->>'embedding_model', ''), substring(entry->>'location' from ' · embedding:(.+)$'))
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

  insert into public.vault_pages (
    document_id, vault_id, owner_id, doc_status,
    page_num, title, synopsis, headings, has_visual, word_count
  )
  select
    document_key,
    v_vault_id,
    v_owner_id,
    'ready',
    (pg->>'pageNumber')::integer,
    coalesce(pg->>'title', ''),
    coalesce(pg->>'synopsis', ''),
    coalesce(array(select jsonb_array_elements_text(coalesce(pg->'headings', '[]'::jsonb))), '{}'::text[]),
    coalesce((pg->>'hasVisual')::boolean, false),
    coalesce((pg->>'wordCount')::integer, 0)
  from jsonb_array_elements(coalesce(pages, '[]'::jsonb)) as pg
  on conflict (document_id, page_num) do update set
    title = excluded.title,
    synopsis = excluded.synopsis,
    headings = excluded.headings,
    has_visual = excluded.has_visual,
    word_count = excluded.word_count,
    doc_status = 'ready';

  for v_table in select value from jsonb_array_elements(coalesce(tables, '[]'::jsonb))
  loop
    insert into public.vault_tables (
      document_id, vault_id, owner_id, doc_status,
      title, location, page_num, headers, units, qualification, basis, row_count
    ) values (
      document_key,
      v_vault_id,
      v_owner_id,
      'ready',
      coalesce(v_table->>'title', 'Table'),
      coalesce(v_table->>'location', 'Table'),
      nullif(v_table->>'pageNumber', '')::integer,
      coalesce(v_table->'headers', '[]'::jsonb),
      coalesce(v_table->'units', '{}'::jsonb),
      nullif(v_table->>'qualification', ''),
      coalesce(nullif(v_table->>'basis', ''), 'unspecified'),
      coalesce(jsonb_array_length(coalesce(v_table->'rows', '[]'::jsonb)), 0)
    ) returning id into v_table_id;

    insert into public.vault_table_rows (table_id, row_index, data, units)
    select
      v_table_id,
      (ord - 1)::integer,
      row_val,
      case when jsonb_typeof(v_table->'cellUnits') = 'array' then (v_table->'cellUnits')->((ord - 1)::integer) else null end
    from jsonb_array_elements(coalesce(v_table->'rows', '[]'::jsonb)) with ordinality as t(row_val, ord);
  end loop;

  update public.vault_documents
  set status = 'ready',
      error = null,
      lease = null,
      index_revision = 3,
      refresh_tries = 0,
      doc_summary = nullif(doc_meta->>'summary', ''),
      doc_catalog = case when doc_meta ? 'catalog' then doc_meta->'catalog' else doc_catalog end,
      fact_status = nullif(doc_meta->>'factStatus', ''),
      page_count = coalesce(nullif(doc_meta->>'pageCount', '')::integer, page_count),
      summary = coalesce(nullif(doc_meta->>'summary', ''), summary),
      progress_stage = 'ready',
      progress_done = 1,
      progress_total = 1,
      updated_at = now()
  where id = document_key;

  return true;
end $$;

-- 7. Unified hybrid search v2:
--    - SQL-level embedding_model filtering (zero wasted top-K slots)
--    - Semantic HNSW + dual FTS on vault_facts, normalized into the SAME RRF scale
--    - Retains useful financial/share words (percent, percentage, share)
--    - doc_overview boost on overview queries
--    - Soft multi-doc diversity (slot-1 reserved without elevating weak irrelevant docs to #1)
create or replace function public.search_vault_v2(
  owner_key text,
  vault_key uuid,
  question text,
  query_vector extensions.vector default null,
  take_count int default 24,
  document_keys uuid[] default null,
  expected_embed_model text default null,
  artifact_types text[] default null
)
returns table (
  id bigint,
  name text,
  location text,
  content text,
  cells jsonb,
  document_id uuid,
  effective_date date,
  source_priority integer,
  artifact_type text,
  page_num integer,
  embedding_model text,
  score double precision
)
language plpgsql set search_path = '' as $$
declare
  v_wants_figure boolean;
  v_wants_fact boolean;
  v_wants_overview boolean;
  v_fig_num text;
  v_wants_bar boolean;
  v_wants_pie boolean;
  v_ts_en tsquery;
  v_ts_simple tsquery;
  v_exact_en tsquery;
  v_top_score double precision;
begin
  perform set_config('hnsw.ef_search', '160', true);
  begin
    perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  exception when others then
    null;
  end;

  v_wants_figure := question ~* '\y(figure|fig\.?|chart|graph|plot|diagram|bar|pie|donut|line|histogram|distribution|representation|visuali[sz]e|meme)\y';
  v_wants_fact := question ~* '\y(how\s+many|how\s+much|what\s+(?:share|percent|percentage|number|amount|average|mean)|which\s+year|total)\y';
  v_wants_overview := question ~* '\y(overview|summari[sz]e|summary|about|contents|topics|inside)\y';
  v_fig_num := (regexp_match(question, '\y(?:figure|fig\.?)\s*(\d+[a-z]?)\y', 'i'))[1];
  v_wants_bar := question ~* '\ybars?\y';
  v_wants_pie := question ~* '\y(pie|donut|doughnut)\y';

  v_exact_en := websearch_to_tsquery('english', question);

  select nullif(to_tsquery('english', coalesce(nullif((
    select string_agg(quote_literal(t), ' | ')
    from unnest(tsvector_to_array(to_tsvector('english', question))) as words(t)
    where length(t) > 1
      and t not in ('what','when','how','was','were','the','is','in','did','we','to','for','of','and','from','it','that','this','show','draw','plot','chart','graph','can','you','pleas','give','tell')
  ), ''), '')::text)::tsquery, ''::tsquery) into v_ts_en;

  select nullif(to_tsquery('simple', coalesce(nullif((
    select string_agg(quote_literal(t), ' | ')
    from unnest(tsvector_to_array(to_tsvector('simple', question))) as words(t)
    where length(t) > 1
      and t not in ('what','when','how','was','were','the','is','in','did','we','to','for','of','and','from','it','that','this','show','draw','plot','chart','graph','can','you','please','give','tell')
  ), ''), '')::text)::tsquery, ''::tsquery) into v_ts_simple;

  return query
  with lexical as (
    select
      e.id,
      row_number() over (
        order by
          (case when v_fig_num is not null and e.location ilike ('%Figure ' || v_fig_num || '%') then 1 else 0 end) desc,
          (case when v_exact_en is not null and v_exact_en::text <> '' and e.search_en @@ v_exact_en then 1 else 0 end) desc,
          (coalesce(ts_rank_cd(e.search_en, v_ts_en), 0) * 1.4 + coalesce(ts_rank_cd(e.search, v_ts_simple), 0) + coalesce(ts_rank_cd(e.search_loc, v_ts_simple), 0) * 1.5) desc,
          e.id
      ) as rank,
      e.document_id
    from public.vault_evidence e
    where e.vault_id = vault_key
      and e.owner_id = owner_key
      and (document_keys is null or e.document_id = any(document_keys))
      and (artifact_types is null or e.artifact_type = any(artifact_types))
      and (expected_embed_model is null or e.embedding_model = expected_embed_model or e.location like ('% · embedding:' || expected_embed_model))
      and e.doc_status = 'ready'
      and not e.is_footnote
      and (
        (v_ts_en is not null and v_ts_en::text <> '' and e.search_en @@ v_ts_en)
        or (v_ts_simple is not null and v_ts_simple::text <> '' and (e.search @@ v_ts_simple or e.search_loc @@ v_ts_simple))
        or (v_fig_num is not null and e.location ilike ('%Figure ' || v_fig_num || '%'))
        or (v_wants_overview and e.artifact_type = 'doc_overview')
      )
  ),
  keyword as (
    select l.id, l.rank from lexical l order by l.rank limit 120
  ),
  nearest as materialized (
    select e.id, e.document_id, e.embedding operator(extensions.<=>) query_vector as distance
    from public.vault_evidence e
    where e.vault_id = vault_key
      and e.owner_id = owner_key
      and (document_keys is null or e.document_id = any(document_keys))
      and (artifact_types is null or e.artifact_type = any(artifact_types))
      and (expected_embed_model is null or e.embedding_model = expected_embed_model or e.location like ('% · embedding:' || expected_embed_model))
      and e.doc_status = 'ready'
      and not e.is_footnote
      and query_vector is not null
      and e.embedding is not null
    order by e.embedding operator(extensions.<=>) query_vector
    limit 240
  ),
  semantic as (
    select n.id, row_number() over (order by n.distance, n.id) as rank
    from nearest n
    order by rank
    limit 120
  ),
  fused as (
    select
      coalesce(k.id, s.id) as id,
      (
        coalesce(1.0 / (25 + k.rank), 0) * 1.25 +
        coalesce(1.0 / (25 + s.rank), 0) +
        case when v_wants_overview and e.artifact_type = 'doc_overview' then 0.040 else 0 end +
        case
          when v_wants_figure and e.artifact_type = 'extracted_figure' then 0.032
          when v_wants_figure and e.artifact_type = 'structured_table' then 0.022
          else 0
        end +
        case
          when v_wants_bar and e.artifact_type = 'extracted_figure' and coalesce(e.cells::text, '') ~* '"kind"\s*:\s*"[^"]*bar' then 0.028
          when v_wants_pie and e.artifact_type = 'extracted_figure' and coalesce(e.cells::text, '') ~* '"kind"\s*:\s*"(pie|donut)' then 0.028
          else 0
        end +
        case
          when v_fig_num is not null and e.location ilike ('%Figure ' || v_fig_num || '%') then 0.12
          else 0
        end
      )::double precision as score
    from keyword k
    full join semantic s on k.id = s.id
    join public.vault_evidence e on e.id = coalesce(k.id, s.id)
  ),
  fact_lexical as (
    select f.id, row_number() over (order by (coalesce(ts_rank_cd(f.search_en, v_ts_en), 0) * 1.3 + coalesce(ts_rank_cd(f.search_simple, v_ts_simple), 0)) desc, f.id) as rank
    from public.vault_facts f
    where f.vault_id = vault_key
      and f.owner_id = owner_key
      and (document_keys is null or f.document_id = any(document_keys))
      and (artifact_types is null or 'atomic_fact' = any(artifact_types))
      and f.doc_status = 'ready'
      and (
        (v_ts_en is not null and f.search_en @@ v_ts_en)
        or (v_ts_simple is not null and f.search_simple @@ v_ts_simple)
      )
    order by rank limit 40
  ),
  fact_semantic as materialized (
    select f.id, row_number() over (order by f.embedding operator(extensions.<=>) query_vector, f.id) as rank
    from public.vault_facts f
    where f.vault_id = vault_key
      and f.owner_id = owner_key
      and (document_keys is null or f.document_id = any(document_keys))
      and (artifact_types is null or 'atomic_fact' = any(artifact_types))
      and (expected_embed_model is null or f.embedding_model = expected_embed_model or f.embedding_marker like ('% · embedding:' || expected_embed_model))
      and f.doc_status = 'ready'
      and query_vector is not null
      and f.embedding is not null
    order by f.embedding operator(extensions.<=>) query_vector
    limit 40
  ),
  fact_hits as (
    select
      -f.id as id,
      f.doc_name as name,
      ('Page ' || coalesce(f.page_num::text, '?') || ' · Fact' || coalesce(f.embedding_marker, '')) as location,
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
      ) as cells,
      f.document_id,
      'atomic_fact'::text as artifact_type,
      f.page_num,
      f.embedding_model,
      -- Normalize facts into the SAME RRF scale as passages/tables/figures
      (
        (coalesce(1.0 / (25 + fl.rank), 0) * 1.15 + coalesce(1.0 / (25 + fs.rank), 0)) *
        case when v_wants_fact then 1.15 else 0.72 end
      )::double precision as score
    from fact_lexical fl
    full join fact_semantic fs on fl.id = fs.id
    join public.vault_facts f on f.id = coalesce(fl.id, fs.id)
    order by score desc, f.id
    limit 20
  ),
  combined as (
    select
      e.id, e.doc_name as name, e.location, e.content, e.cells, e.document_id,
      e.artifact_type, e.page_num, e.embedding_model, f.score
    from fused f
    join public.vault_evidence e on e.id = f.id
    union all
    select
      fh.id, fh.name, fh.location, fh.content, fh.cells, fh.document_id,
      fh.artifact_type, fh.page_num, fh.embedding_model, fh.score
    from fact_hits fh
  ),
  scored as (
    select c.*, max(c.score) over () as max_score,
      row_number() over (partition by c.document_id order by c.score desc, c.id) as slot
    from combined c
  )
  select s.id, s.name, s.location, s.content, s.cells, s.document_id,
    d.effective_date, d.source_priority, s.artifact_type, s.page_num, s.embedding_model, s.score
  from scored s
  join public.vault_documents d on d.id = s.document_id and d.vault_id = vault_key and d.status = 'ready'
  -- Soft multi-doc diversity: reserve slot 1 only for docs genuinely competitive with the top hit
  order by (s.slot = 1 and s.score >= s.max_score * 0.6) desc, s.score desc, s.id
  limit least(greatest(take_count, 1), 60);
end $$;

-- 8. Parameterized read-only table row reader (safe, owner-scoped)
create or replace function public.read_vault_table_rows(
  owner_key text,
  vault_key uuid,
  table_key uuid,
  row_offset int default 0,
  row_limit int default 500
)
returns table (row_index integer, data jsonb, units jsonb)
language sql stable set search_path = '' as $$
  select r.row_index, r.data, r.units
  from public.vault_tables t
  join public.vault_table_rows r on r.table_id = t.id
  where t.id = table_key
    and t.vault_id = vault_key
    and t.owner_id = owner_key
    and t.doc_status = 'ready'
  order by r.row_index
  offset greatest(row_offset, 0)
  limit least(greatest(row_limit, 1), 2500);
$$;

revoke execute on function public.claim_refresh_v3(),
  public.finish_index_v3(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.search_vault_v2(text,uuid,text,extensions.vector,int,uuid[],text,text[]),
  public.read_vault_table_rows(text,uuid,uuid,int,int)
  from public, anon, authenticated;

grant execute on function public.claim_refresh_v3(),
  public.finish_index_v3(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.search_vault_v2(text,uuid,text,extensions.vector,int,uuid[],text,text[]),
  public.read_vault_table_rows(text,uuid,uuid,int,int)
  to service_role;

commit;
