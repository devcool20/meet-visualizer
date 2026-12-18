alter table public.vault_documents
  add column effective_date date,
  add column source_priority integer not null default 0;

-- The result type now includes document identity and version metadata.
drop function public.search_vault(text,uuid,text,extensions.vector,int);
create function public.search_vault(
  owner_key text,
  vault_key uuid,
  question text,
  query_vector extensions.vector,
  take_count int default 24
)
returns table (id bigint, name text, location text, content text, cells jsonb, document_id uuid, effective_date date, source_priority integer)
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
      and e.doc_status = 'ready'
      and not e.is_footnote
      and (
        (v_ts_en is not null and v_ts_en::text <> '' and e.search_en @@ v_ts_en)
        or (v_ts_simple is not null and v_ts_simple::text <> '' and (e.search @@ v_ts_simple or e.search_loc @@ v_ts_simple))
        or (v_fig_num is not null and e.location ilike ('%Figure ' || v_fig_num || '%'))
      )
  ),
  keyword as (
    select l.id, l.rank
    from (
      select x.*, row_number() over (partition by x.document_id order by x.rank) as slot
      from lexical x
    ) l
    order by (l.slot = 1) desc, l.rank
    limit 100
  ),
  -- Keep the nearest-neighbor scan indexable. Diversify a bounded pool
  -- before the semantic cutoff, preserving original ranks for fusion.
  nearest as materialized (
    select e.id, e.document_id, e.embedding operator(extensions.<=>) query_vector as distance
    from public.vault_evidence e
    where e.vault_id = vault_key
      and e.owner_id = owner_key
      and e.doc_status = 'ready'
      and not e.is_footnote
      and query_vector is not null
      and e.embedding is not null
    order by e.embedding operator(extensions.<=>) query_vector
    limit 400
  ),
  semantic as (
    select s.id, s.rank
    from (
      select n.id, row_number() over (order by n.distance, n.id) as rank,
        row_number() over (partition by n.document_id order by n.distance, n.id) as slot
      from nearest n
    ) s
    order by (s.slot = 1) desc, s.rank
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
      -f.id as id, f.document_id,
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
  ),
  top_facts as (
    select h.*, row_number() over (partition by h.document_id order by h.score desc, h.id) as slot
    from fact_hits h
  ),
  combined as (
    select
      e.id,
      e.doc_name as name,
      e.location,
      e.content,
      e.cells,
      f.score, e.document_id
    from fused f
    join public.vault_evidence e on e.id = f.id
    union all
    (select fh.id, fh.name, fh.location, fh.content, fh.cells, fh.score, fh.document_id
     from top_facts fh
     order by (fh.slot = 1) desc, fh.score desc, fh.id
     limit 16)
  ),
  ranked as (
    select c.*, row_number() over (partition by c.document_id order by c.score desc, c.id) as slot
    from combined c
  )
  select r.id, r.name, r.location, r.content, r.cells, r.document_id, d.effective_date, d.source_priority
  from ranked r
  join public.vault_documents d on d.id = r.document_id and d.vault_id = vault_key and d.status = 'ready'
  order by (r.slot = 1) desc, r.score desc, r.id
  limit least(greatest(take_count, 1), 48);
end $$;

revoke execute on function public.search_vault(text,uuid,text,extensions.vector,int) from public, anon, authenticated;
grant execute on function public.search_vault(text,uuid,text,extensions.vector,int) to service_role;
