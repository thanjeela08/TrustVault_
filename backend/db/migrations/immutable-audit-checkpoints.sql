
-- Prevent modification or deletion of TrustVault audit checkpoints.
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

drop trigger if exists trustvault_audit_checkpoint_immutable
on storage.objects;

create trigger trustvault_audit_checkpoint_immutable
before update or delete on storage.objects
for each row
execute function public.prevent_trustvault_audit_checkpoint_mutation();

-- Block direct browser reads from the private document bucket.
drop policy if exists trustvault_documents_server_only
on storage.objects;

create policy trustvault_documents_server_only
on storage.objects as restrictive
for select to anon, authenticated
using (bucket_id <> 'Encriva-Document');
