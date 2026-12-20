begin;
-- Legacy payloads can be ranked even when their JSON was cut mid-value.
create or replace function public.vault_payload_is_invalid(payload text) returns boolean
language plpgsql immutable strict set search_path = '' as $$
begin
  perform payload::jsonb;
  return false;
exception when invalid_text_representation or untranslatable_character then
  return true;
end;
$$;

update public.vault_documents d set refresh_tries = 0
where d.status = 'ready' and d.index_revision < 2 and d.lease is null and d.refresh_tries > 0
  and exists (
    select 1 from public.vault_evidence e
    cross join lateral jsonb_array_elements(coalesce(e.cells, '[]'::jsonb)) cell
    where e.document_id = d.id and cell->>'heading' = '__vault_payload'
      and public.vault_payload_is_invalid(cell->>'text')
  );

create or replace function public.claim_refresh_v2() returns setof public.vault_documents
language sql set search_path = '' as $$
  update public.vault_documents
  set lease = gen_random_uuid(), refresh_tries = refresh_tries + 1, updated_at = now()
  where id = (
    select d.id from public.vault_documents d
    where d.status = 'ready' and d.index_revision < 2 and d.refresh_tries < 3
      and (d.lease is null or d.updated_at < now() - interval '10 minutes')
      and (d.refresh_tries = 0 or d.updated_at < now() - interval '5 minutes')
      and (d.index_revision = 0 or exists (
        select 1 from public.vault_evidence e
        cross join lateral jsonb_array_elements(coalesce(e.cells, '[]'::jsonb)) cell
        where e.document_id = d.id and cell->>'heading' = '__vault_payload'
          and public.vault_payload_is_invalid(cell->>'text')
      ))
    order by d.refresh_tries, d.updated_at
    limit 1 for update skip locked
  ) returning *;
$$;
create or replace function public.finish_index_v2(document_key uuid,job_lease uuid,entries jsonb,vectors jsonb) returns boolean language plpgsql set search_path='' as $$
begin
update public.vault_documents set status='indexing' where id=document_key and lease=job_lease and status in ('ready','indexing');
if not found then return false; end if;
if public.finish_vault_document(document_key,job_lease,entries,vectors) is not true then raise exception 'Index not committed'; end if;
update public.vault_documents set index_revision=2,refresh_tries=0 where id=document_key;
return true;
end $$;
revoke execute on function public.claim_refresh_v2(),public.finish_index_v2(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.claim_refresh_v2(),public.finish_index_v2(uuid,uuid,jsonb,jsonb) to service_role;
revoke execute on function public.vault_payload_is_invalid(text) from public,anon,authenticated;
grant execute on function public.vault_payload_is_invalid(text) to service_role;
commit;
