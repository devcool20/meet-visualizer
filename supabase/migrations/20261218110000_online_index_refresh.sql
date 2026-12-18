begin;
alter table public.vault_documents add column if not exists index_revision int not null default 0, add column if not exists refresh_tries int not null default 0;
create or replace function public.claim_refresh_v1() returns setof public.vault_documents language sql set search_path='' as $$
update public.vault_documents set lease=gen_random_uuid(),refresh_tries=refresh_tries+1,updated_at=now()
where id=(select id from public.vault_documents where status='ready' and index_revision<1 and refresh_tries<3 and (lease is null or updated_at<now()-interval '10 minutes') and (refresh_tries=0 or updated_at<now()-interval '5 minutes') order by refresh_tries,updated_at limit 1 for update skip locked) returning *;
$$;
create or replace function public.finish_index_v1(document_key uuid,job_lease uuid,entries jsonb,vectors jsonb) returns boolean language plpgsql set search_path='' as $$
begin
update public.vault_documents set status='indexing' where id=document_key and lease=job_lease and status in ('ready','indexing');
if not found then return false; end if;
if public.finish_vault_document(document_key,job_lease,entries,vectors) is not true then raise exception 'Index not committed'; end if;
update public.vault_documents set index_revision=1,refresh_tries=0 where id=document_key;
return true;
end $$;
revoke execute on function public.claim_refresh_v1(),public.finish_index_v1(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.claim_refresh_v1(),public.finish_index_v1(uuid,uuid,jsonb,jsonb) to service_role;
commit;
select status,count(*) from public.vault_documents group by status;
