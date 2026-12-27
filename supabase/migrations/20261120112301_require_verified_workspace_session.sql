create schema if not exists igso_private;  -- Define the schema igso_private.
revoke all on schema igso_private from public, anon;  -- Withdraw all on schema igso_private from public, anon.
grant usage on schema igso_private to authenticated;  -- Give usage on schema igso_private to authenticated.

-- Use the signed-in user's identity only. The browser cannot choose whose factors to check.
create function igso_private.workspace_session_ready()  -- Define the function igso_private.workspace_session_ready.
returns boolean  -- Declare the database return type and execution options boolean.
language sql stable security definer  -- Set the stored routine language and options sql stable security definer.
set search_path = ''  -- Set the database or row fields search_path = ''.
as $$  -- Begin the dollar-quoted routine body.
  select auth.uid() is not null  -- Read or compute auth.uid() is not null.
    and exists (  -- Also require exists (.
      select 1 from auth.sessions s  -- Read or compute 1 from auth.sessions s.
      -- Restrict affected rows to s.id = (auth.jwt()->>'session_id')::uuid and s.user_id = auth.uid().
      where s.id = (auth.jwt()->>'session_id')::uuid and s.user_id = auth.uid()
    )  -- Complete the argument list.
    and (  -- Also require (.
      coalesce(auth.jwt()->>'aal', '') = 'aal2'  -- Continue SQL using coalesce, auth.jwt with aal, aal2.
      or not exists (  -- Accept the alternative condition not exists (.
        select 1 from auth.mfa_factors f  -- Read or compute 1 from auth.mfa_factors f.
        where f.user_id = auth.uid() and f.status = 'verified'  -- Restrict affected rows to f.user_id = auth.uid() and f.status = 'verified'.
      )  -- Complete the argument list.
    );  -- Complete the argument list.
$$;  -- Close the dollar-quoted routine or anonymous block.
-- Withdraw all on function igso_private.workspace_session_ready() from public, anon.
revoke all on function igso_private.workspace_session_ready() from public, anon;
-- Give execute on function igso_private.workspace_session_ready() to authenticated.
grant execute on function igso_private.workspace_session_ready() to authenticated;

-- The Edge Function checks the same rule before making changes on behalf of a user.
create function public.igso_workspace_session_ready()  -- Define the function public.igso_workspace_session_ready.
returns boolean  -- Declare the database return type and execution options boolean.
language sql stable security invoker  -- Set the stored routine language and options sql stable security invoker.
set search_path = ''  -- Set the database or row fields search_path = ''.
as $$ select igso_private.workspace_session_ready(); $$;  -- Begin the dollar-quoted routine body.
-- Withdraw all on function public.igso_workspace_session_ready() from public, anon.
revoke all on function public.igso_workspace_session_ready() from public, anon;
-- Give execute on function public.igso_workspace_session_ready() to authenticated.
grant execute on function public.igso_workspace_session_ready() to authenticated;

-- Restrictive policies add this check to the existing owner policies for each table.
-- Supply create policy "Require verified workspace session" on public.igso_servers as part of SQL.
create policy "Require verified workspace session" on public.igso_servers
  as restrictive for all to authenticated  -- Supply as restrictive for all to authenticated as part of SQL.
  -- Apply this row visibility condition or data source ((select igso_private.workspace_session_ready())).
  using ((select igso_private.workspace_session_ready()))
  -- Require new row values to satisfy ((select igso_private.workspace_session_ready())).
  with check ((select igso_private.workspace_session_ready()));

-- Supply create policy "Require verified workspace session" on public.igso_telemetry as part of SQL.
create policy "Require verified workspace session" on public.igso_telemetry
  as restrictive for all to authenticated  -- Supply as restrictive for all to authenticated as part of SQL.
  -- Apply this row visibility condition or data source ((select igso_private.workspace_session_ready())).
  using ((select igso_private.workspace_session_ready()))
  -- Require new row values to satisfy ((select igso_private.workspace_session_ready())).
  with check ((select igso_private.workspace_session_ready()));

-- Supply create policy "Require verified workspace session" on public.igso_audit as part of SQL.
create policy "Require verified workspace session" on public.igso_audit
  as restrictive for all to authenticated  -- Supply as restrictive for all to authenticated as part of SQL.
  -- Apply this row visibility condition or data source ((select igso_private.workspace_session_ready())).
  using ((select igso_private.workspace_session_ready()))
  -- Require new row values to satisfy ((select igso_private.workspace_session_ready())).
  with check ((select igso_private.workspace_session_ready()));

-- Supply create policy "Require verified workspace session" on public.igso_incidents as part of SQL.
create policy "Require verified workspace session" on public.igso_incidents
  as restrictive for all to authenticated  -- Supply as restrictive for all to authenticated as part of SQL.
  -- Apply this row visibility condition or data source ((select igso_private.workspace_session_ready())).
  using ((select igso_private.workspace_session_ready()))
  -- Require new row values to satisfy ((select igso_private.workspace_session_ready())).
  with check ((select igso_private.workspace_session_ready()));

-- Supply create policy "Require verified workspace session" on public.igso_commands as part of SQL.
create policy "Require verified workspace session" on public.igso_commands
  as restrictive for all to authenticated  -- Supply as restrictive for all to authenticated as part of SQL.
  -- Apply this row visibility condition or data source ((select igso_private.workspace_session_ready())).
  using ((select igso_private.workspace_session_ready()))
  -- Require new row values to satisfy ((select igso_private.workspace_session_ready())).
  with check ((select igso_private.workspace_session_ready()));
