-- Older Paper installations keep their existing freshness and delivery behavior.
-- Alter the table public.igso_servers. Add the loader column. This concerns registered servers and their owner settings.
alter table public.igso_servers add column loader text not null default 'Paper' check(loader in ('Paper','Forge','Fabric')),
  -- Add the declared column sample_interval integer check(sample_interval between 1 and 5).
  add column sample_interval integer check(sample_interval between 1 and 5);
-- Give select(loader,sample_interval), update(loader) on public.igso_servers to authenticated.
grant select(loader,sample_interval), update(loader) on public.igso_servers to authenticated;
-- Alter the table public.igso_telemetry. Add the sample_id column. This concerns timestamped server readings.
alter table public.igso_telemetry add column sample_id uuid;
-- Define the unique index igso_sample_once. Index public.igso_telemetry only for rows satisfying sample_id is not null;. This concerns timestamped server readings.
create unique index igso_sample_once on public.igso_telemetry(server_id,sample_id) where sample_id is not null;

-- Retries use the original sample ID. Older arrivals fill gaps without moving the heartbeat backwards.
-- Define the function public.igso_deliver_sample.
create function public.igso_deliver_sample(target uuid, credential text, sample uuid, observed timestamptz, seconds integer, reading jsonb)
-- Declare the database return type and execution options text language plpgsql security invoker set search_path='' as $$.
returns text language plpgsql security invoker set search_path='' as $$
begin  -- Open the transaction or the body of this database block.
  -- Execute 1 from public.igso_servers where id=target and agent_key_hash=credential and loader=reading->>'platform' for update; for its effect, without keeping a result set.
  perform 1 from public.igso_servers where id=target and agent_key_hash=credential and loader=reading->>'platform' for update;
  if not found then return 'unauthorized'; end if;  -- Test not found. Return from this branch using return 'unauthorized'.
  -- Insert a record into public.igso_telemetry using values (target,sample,observed,reading). This concerns timestamped server readings.
  insert into public.igso_telemetry(server_id,sample_id,recorded_at,payload) values(target,sample,observed,reading)
    -- Resolve a duplicate key using (server_id,sample_id) where sample_id is not null do nothing.
    on conflict (server_id,sample_id) where sample_id is not null do nothing;
  if not found then return 'duplicate'; end if;  -- Test not found. Return from this branch using return 'duplicate'.
  -- Update public.igso_servers; assign last_seen=observed,sample_interval=seconds,. This concerns registered servers and their owner settings.
  update public.igso_servers set last_seen=observed,sample_interval=seconds,
    -- Supply tracking_enabled=false,console_enabled=false,player_snapshot='[]'::jsonb as part of SQL.
    tracking_enabled=false,console_enabled=false,player_snapshot='[]'::jsonb
    -- Restrict affected rows to id=target and (last_seen is null or last_seen <= observed).
    where id=target and (last_seen is null or last_seen <= observed);
  return 'stored';  -- Return from the function with 'stored'.
end;  -- Finish the current PL/pgSQL block.
$$;  -- Close the dollar-quoted routine or anonymous block.
-- Withdraw all on function public.igso_deliver_sample(uuid,text,uuid,timestamptz,integer,jsonb) from public,anon,authenticated.
revoke all on function public.igso_deliver_sample(uuid,text,uuid,timestamptz,integer,jsonb) from public,anon,authenticated;
-- Give execute on function public.igso_deliver_sample(uuid,text,uuid,timestamptz,integer,jsonb) to service_role.
grant execute on function public.igso_deliver_sample(uuid,text,uuid,timestamptz,integer,jsonb) to service_role;
-- Invitations belong to one server and one verified email. Only the API accesses these rows.
create table public.igso_invitations (  -- Define the columns and constraints for public.igso_invitations.
  id uuid primary key default gen_random_uuid(),  -- Declare id uuid primary key default gen_random_uuid(),.
  -- Declare server_id uuid not null references public.igso_servers(id) on delete cascade,. A referenced parent deletion removes its dependent rows.
  server_id uuid not null references public.igso_servers(id) on delete cascade,
  recipient_email text not null,  -- Declare recipient_email text not null,.
  -- Declare scopes text[] not null check (cardinality(scopes) between 1 and 3 and scopes <@ array['overview','history','players']::text[] and….
  scopes text[] not null check (cardinality(scopes) between 1 and 3 and scopes <@ array['overview','history','players']::text[] and array_position(scopes,null) is null),
  code_hash text unique,  -- Declare code_hash text unique,.
  -- Declare expires_at timestamptz not null default now() + interval '24 hours',.
  expires_at timestamptz not null default now() + interval '24 hours',
  -- Declare member_id uuid references auth.users(id) on delete cascade,. A referenced parent deletion removes its dependent rows.
  member_id uuid references auth.users(id) on delete cascade,
  unique(server_id,recipient_email),  -- Continue SQL using unique with server_id, recipient_email.
  check ((member_id is null) = (code_hash is not null))  -- Continue SQL using check with member_id, is, code_hash, not.
);  -- Complete the argument list.
-- Define the index igso_invitations_member. Index public.igso_invitations only for rows satisfying member_id is not null;. This concerns server invitations and grants.
create index igso_invitations_member on public.igso_invitations(member_id) where member_id is not null;
-- Alter the table public.igso_invitations. Enable row-level security so matching policies govern access. This concerns server invitations and grants.
alter table public.igso_invitations enable row level security;
revoke all on public.igso_invitations from public, anon, authenticated;  -- Withdraw all on public.igso_invitations from public, anon, authenticated.
-- Give select,insert,update,delete on public.igso_invitations to service_role.
grant select,insert,update,delete on public.igso_invitations to service_role;

-- The shared view reads permissions and data together. The API supplies the verified member.
create function public.igso_observer_view(member uuid, target uuid)  -- Define the function public.igso_observer_view.
-- Declare the database return type and execution options jsonb language sql stable security invoker set search_path='' as $$.
returns jsonb language sql stable security invoker set search_path='' as $$
  -- Read or compute jsonb_build_object('id',s.id,'name',s.name,'scopes',g.scopes,.
  select jsonb_build_object('id',s.id,'name',s.name,'scopes',g.scopes,
    -- Continue SQL using coalesce, now, make_interval with online, s.last_seen, secs, s.sample_interval.
    'online',coalesce(s.last_seen > now()-make_interval(secs => coalesce(s.sample_interval*3,30)),false),
    -- Supply the literal 'telemetry',case when g.scopes && array['overview','history'] then to the enclosing SQL expression.
    'telemetry',case when g.scopes && array['overview','history'] then
      -- Continue SQL using coalesce, jsonb_agg, from with select, row_data, order, by, stamp.
      coalesce((select jsonb_agg(row_data order by stamp) from (
        -- Read or compute t.recorded_at as stamp, jsonb_build_object('timestamp',t.recorded_at,.
        select t.recorded_at as stamp, jsonb_build_object('timestamp',t.recorded_at,
          -- Supply the literal 'tps',t.payload->'tps','cpu',t.payload->'cpu','memory',t.payload->'memory' to the enclosing SQL expression.
          'tps',t.payload->'tps','cpu',t.payload->'cpu','memory',t.payload->'memory',
          -- Supply the literal 'mspt',t.payload->'mspt','entities',t.payload->'entities','players',t.payload->'players') as row_data to the enclosing SQL expression.
          'mspt',t.payload->'mspt','entities',t.payload->'entities','players',t.payload->'players') as row_data
        -- Read rows from public.igso_telemetry t where t.server_id=s.id and t.recorded_at>=now()-interval '30 days'.
        from public.igso_telemetry t where t.server_id=s.id and t.recorded_at>=now()-interval '30 days'
        -- Order rows using t.recorded_at desc limit (case when 'history'=any(g.scopes) then 300 else 1 end).
        order by t.recorded_at desc limit (case when 'history'=any(g.scopes) then 300 else 1 end)
      ) readings),'[]'::jsonb) else '[]'::jsonb end,  -- Supply ) readings),'[]'::jsonb) else '[]'::jsonb end as part of SQL.
    -- Continue SQL using any, now, make_interval, coalesce with players, case, when, g.scopes, s.tracking_enabled and 3 more.
    'players',case when 'players'=any(g.scopes) and s.tracking_enabled and s.last_seen > now()-make_interval(secs => coalesce(s.sample_interval*3,30))
      -- Continue SQL using coalesce, jsonb_agg, jsonb_build_object, jsonb_array_elements with then, select, name, p, activity and 4 more.
      then coalesce((select jsonb_agg(jsonb_build_object('name',p->'name','activity',p->'activity')) from jsonb_array_elements(s.player_snapshot) p),'[]'::jsonb) else '[]'::jsonb end)
  -- Read rows from public.igso_invitations g join public.igso_servers s on s.id=g.server_id.
  from public.igso_invitations g join public.igso_servers s on s.id=g.server_id
  where g.member_id=member and s.id=target;  -- Restrict affected rows to g.member_id=member and s.id=target.
$$;  -- Close the dollar-quoted routine or anonymous block.
-- Withdraw all on function public.igso_observer_view(uuid,uuid) from public,anon,authenticated.
revoke all on function public.igso_observer_view(uuid,uuid) from public,anon,authenticated;
-- Give execute on function public.igso_observer_view(uuid,uuid) to service_role.
grant execute on function public.igso_observer_view(uuid,uuid) to service_role;
