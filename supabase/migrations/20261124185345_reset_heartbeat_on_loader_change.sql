-- A newly selected loader must report its own heartbeat and optional capabilities.
create function igso_private.reset_loader_status()  -- Define the function igso_private.reset_loader_status.
-- Declare the database return type and execution options trigger language plpgsql security invoker set search_path='' as $$.
returns trigger language plpgsql security invoker set search_path='' as $$
begin  -- Open the transaction or the body of this database block.
  new.last_seen := null;  -- Assign the trigger row field last_seen := null.
  new.sample_interval := null;  -- Assign the trigger row field sample_interval := null.
  new.player_snapshot := '[]'::jsonb;  -- Assign the trigger row field player_snapshot := '[]'::jsonb.
  new.tracking_enabled := false;  -- Assign the trigger row field tracking_enabled := false.
  new.console_enabled := false;  -- Assign the trigger row field console_enabled := false.
  return new;  -- Return from the function with new.
end;  -- Finish the current PL/pgSQL block.
$$;  -- Close the dollar-quoted routine or anonymous block.
-- Withdraw all on function igso_private.reset_loader_status() from public, anon, authenticated.
revoke all on function igso_private.reset_loader_status() from public, anon, authenticated;
-- Define the trigger igso_reset_loader_status. This concerns registered servers and their owner settings.
create trigger igso_reset_loader_status before update of loader on public.igso_servers
  for each row when (old.loader is distinct from new.loader)  -- Continue SQL using when with for, each, row, old.loader, is and 3 more.
  execute function igso_private.reset_loader_status();  -- Change the active database role for the next permission check.
