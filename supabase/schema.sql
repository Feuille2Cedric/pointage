begin;

create table if not exists public.pointage_documents (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 10485760)
);

alter table public.pointage_documents enable row level security;
revoke all on public.pointage_documents from public, anon, authenticated;
grant select, insert, update on public.pointage_documents to authenticated;

drop policy if exists pointage_owner on public.pointage_documents;
create policy pointage_owner on public.pointage_documents for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create or replace function public.pointage_save(p_revision bigint, p_document jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_revision bigint;
begin
  if v_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_revision = 0 then
    insert into public.pointage_documents(owner_id, revision, document)
    values (v_owner, 1, p_document)
    on conflict (owner_id) do nothing
    returning revision into v_revision;
  else
    update public.pointage_documents
      set revision = revision + 1, document = p_document
      where owner_id = v_owner and revision = p_revision
      returning revision into v_revision;
  end if;
  return v_revision;
end;
$$;

revoke all on function public.pointage_save(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.pointage_save(bigint, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
