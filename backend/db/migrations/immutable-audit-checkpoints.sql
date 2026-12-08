-- Checkpoints are written under __trustvault_audit/ in Supabase Storage.
-- Inserts remain allowed; replacements and removals are rejected at the DB layer.
create or replace function public.prevent_trustvault_audit_checkpoint_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if left(old.name, length('__trustvault_audit/')) = '__trustvault_audit/' then
    raise exception 'TrustVault audit checkpoints are append-only';
  end if;
  return old;
end;
$$;

drop trigger if exists trustvault_audit_checkpoint_immutable on storage.objects;
create trigger trustvault_audit_checkpoint_immutable
before update or delete on storage.objects
for each row
execute function public.prevent_trustvault_audit_checkpoint_mutation();

-- Replace the UUID below with the id of SUPABASE_BUCKET. This restrictive
-- policy blocks direct reads by browser roles even if a permissive SELECT
-- policy is accidentally added later. The backend service role bypasses RLS.
drop policy if exists trustvault_documents_server_only on storage.objects;
create policy trustvault_documents_server_only
on storage.objects as restrictive
for select to anon, authenticated
using (bucket_id <> '00000000-0000-0000-0000-000000000000'::uuid);
