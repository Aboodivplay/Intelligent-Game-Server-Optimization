-- Store one bookmark per account. Clearing the screen never rewrites action records.
create table public.igso_audit_views (  -- Define the columns and constraints for public.igso_audit_views.
  -- Declare owner_id uuid primary key references auth.users(id) on delete cascade,. A referenced parent deletion removes its dependent rows.
  owner_id uuid primary key references auth.users(id) on delete cascade,
  -- Declare through_id bigint not null check (through_id > 0). Enforce the shown value range or set of permitted values.
  through_id bigint not null check (through_id > 0)
);  -- Complete the argument list.
-- Alter the table public.igso_audit_views. Enable row-level security so matching policies govern access.
alter table public.igso_audit_views enable row level security;
revoke all on public.igso_audit_views from public, anon, authenticated;  -- Withdraw all on public.igso_audit_views from public, anon, authenticated.
grant select, insert, update on public.igso_audit_views to service_role;  -- Give select, insert, update on public.igso_audit_views to service_role.

-- The API supplies the verified owner and the newest row seen in the confirmation dialog.
create function public.igso_clear_audit_view(target_owner uuid, last_entry bigint)  -- Define the function public.igso_clear_audit_view.
-- Declare the database return type and execution options boolean language plpgsql security invoker set search_path = '' as $$.
returns boolean language plpgsql security invoker set search_path = '' as $$
begin  -- Open the transaction or the body of this database block.
  insert into public.igso_audit_views (owner_id, through_id)  -- Insert a record into public.igso_audit_views with the listed destination columns.
  -- Read or compute owner_id, id from public.igso_audit where owner_id = target_owner and id = last_entry. This concerns account audit history.
  select owner_id, id from public.igso_audit where owner_id = target_owner and id = last_entry
  on conflict (owner_id) do update  -- Resolve a duplicate key using (owner_id) do update.
    -- Set the database or row fields through_id = greatest(igso_audit_views.through_id, excluded.through_id).
    set through_id = greatest(igso_audit_views.through_id, excluded.through_id);
  return found;  -- Return from the function with found.
end;  -- Finish the current PL/pgSQL block.
$$;  -- Close the dollar-quoted routine or anonymous block.
-- Withdraw all on function public.igso_clear_audit_view(uuid, bigint) from public, anon, authenticated.
revoke all on function public.igso_clear_audit_view(uuid, bigint) from public, anon, authenticated;
-- Give execute on function public.igso_clear_audit_view(uuid, bigint) to service_role.
grant execute on function public.igso_clear_audit_view(uuid, bigint) to service_role;
