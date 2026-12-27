-- Each administrator chooses the loader actually running on their server.
alter table public.igso_servers  -- Alter the table public.igso_servers. This concerns registered servers and their owner settings.
  alter column loader drop default,  -- Supply alter column loader drop default as part of SQL.
  drop constraint igso_servers_loader_check,  -- Remove the constraint igso_servers_loader_check.
  -- Add a constraint named igso_servers_loader_check check (loader in ('Forge', 'Fabric')).
  add constraint igso_servers_loader_check check (loader in ('Forge', 'Fabric'));

-- A player-only invitation can see a current aggregate count without telemetry history.
create or replace function public.igso_observer_view(member uuid, target uuid)  -- Define the function public.igso_observer_view.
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
    'players','[]'::jsonb,  -- Supply the literal 'players','[]'::jsonb to the enclosing SQL expression.
    -- Continue SQL using any, now, make_interval with playerCount, case, when, players, g.scopes and 3 more.
    'playerCount',case when 'players'=any(g.scopes) and s.last_seen > now()-make_interval(secs => s.sample_interval*3)
      -- Continue SQL using then with select, t.payload, players, from, public.igso_telemetry and 1 more.
      then (select t.payload->'players' from public.igso_telemetry t
            -- Restrict affected rows to t.server_id=s.id and t.recorded_at=s.last_seen and t.payload->>'platform'=s.loader.
            where t.server_id=s.id and t.recorded_at=s.last_seen and t.payload->>'platform'=s.loader
            order by t.sample_id limit 1) end)  -- Order rows using t.sample_id limit 1) end).
  -- Read rows from public.igso_invitations g join public.igso_servers s on s.id=g.server_id.
  from public.igso_invitations g join public.igso_servers s on s.id=g.server_id
  where g.member_id=member and s.id=target;  -- Restrict affected rows to g.member_id=member and s.id=target.
$$;  -- Close the dollar-quoted routine or anonymous block.
