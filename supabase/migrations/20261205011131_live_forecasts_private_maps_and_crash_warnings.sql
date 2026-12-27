-- Forecasts stay next to the measurements that produced them. Locations use a separate latest-only table.
-- Alter the table public.igso_telemetry. Add the forecast column. This concerns timestamped server readings.
alter table public.igso_telemetry add column forecast jsonb;
-- Alter the table public.igso_servers. Add the risk_email column. This concerns registered servers and their owner settings.
alter table public.igso_servers add column risk_email boolean not null default true;
create table public.igso_live_maps (  -- Define the columns and constraints for public.igso_live_maps.
  -- Declare server_id uuid primary key references public.igso_servers on delete cascade,. A referenced parent deletion removes its dependent rows.
  server_id uuid primary key references public.igso_servers on delete cascade,
  observed_at timestamptz not null, snapshot jsonb not null  -- Declare observed_at timestamptz not null, snapshot jsonb not null.
);  -- Complete the argument list.
create table public.igso_crash_reports (  -- Define the columns and constraints for public.igso_crash_reports.
  -- Declare server_id uuid references public.igso_servers on delete cascade, report_id text not null,. A referenced parent deletion removes its dependent rows.
  server_id uuid references public.igso_servers on delete cascade, report_id text not null,
  -- Declare occurred_at timestamptz not null, excerpt jsonb not null, primary key(server_id,report_id).
  occurred_at timestamptz not null, excerpt jsonb not null, primary key(server_id,report_id)
);  -- Complete the argument list.
-- Define the index igso_crash_time. Index public.igso_crash_reports for this access pattern. This concerns structured crash incident records.
create index igso_crash_time on public.igso_crash_reports(server_id,occurred_at desc);
create table public.igso_risk_warnings (  -- Define the columns and constraints for public.igso_risk_warnings.
  -- Declare id uuid primary key default gen_random_uuid(), server_id uuid not null references public.igso_servers on delete cascade,.
  id uuid primary key default gen_random_uuid(), server_id uuid not null references public.igso_servers on delete cascade,
  -- Declare observed_at timestamptz not null, score numeric not null, lease_until timestamptz, lease_id uuid, sent_at timestamptz.
  observed_at timestamptz not null, score numeric not null, lease_until timestamptz, lease_id uuid, sent_at timestamptz
);  -- Complete the argument list.
-- Define the index igso_warning_time. Index public.igso_risk_warnings for this access pattern. This concerns pending or recorded risk warnings.
create index igso_warning_time on public.igso_risk_warnings(server_id,observed_at desc);
-- Alter the table public.igso_live_maps. Enable row-level security so matching policies govern access. This concerns private latest-map snapshots.
alter table public.igso_live_maps enable row level security;
-- Alter the table public.igso_crash_reports. Enable row-level security so matching policies govern access. This concerns structured crash incident records.
alter table public.igso_crash_reports enable row level security;
-- Alter the table public.igso_risk_warnings. Enable row-level security so matching policies govern access. This concerns pending or recorded risk warnings.
alter table public.igso_risk_warnings enable row level security;
-- Withdraw all on public.igso_live_maps,public.igso_crash_reports,public.igso_risk_warnings from public,anon,authenticated.
revoke all on public.igso_live_maps,public.igso_crash_reports,public.igso_risk_warnings from public,anon,authenticated;
-- Give select,insert,update,delete on public.igso_live_maps,public.igso_crash_reports,public.igso_risk_warnings to service_role.
grant select,insert,update,delete on public.igso_live_maps,public.igso_crash_reports,public.igso_risk_warnings to service_role;

-- Define the function public.igso_save_risk.
create function public.igso_save_risk(target uuid, sample uuid, risk jsonb, world_map jsonb, mail_ready boolean)
-- Declare the database return type and execution options jsonb language plpgsql set search_path='' as $$.
returns jsonb language plpgsql set search_path='' as $$
-- Begin the local variable declarations for the database block.
declare reading timestamptz; lease public.igso_risk_warnings%rowtype; enabled boolean;
begin  -- Open the transaction or the body of this database block.
  -- Read or compute risk_email into enabled from public.igso_servers where id=target for update.
  select risk_email into enabled from public.igso_servers where id=target for update;
  if not found then return null; end if;  -- Test not found. Return from this branch using return null.
  -- Update public.igso_telemetry; assign forecast=risk where server_id=target and sample_id=sample and forecast is null returning recorded_at into reading.
  update public.igso_telemetry set forecast=risk where server_id=target and sample_id=sample and forecast is null returning recorded_at into reading;
  -- Test found and reading between now()-interval '15 seconds' and now()+interval '5 seconds'.
  if found and reading between now()-interval '15 seconds' and now()+interval '5 seconds' then
    -- Insert a record into public.igso_live_maps using values (target,reading,coalesce(world_map,'{}'::jsonb)). This concerns private latest-map snapshots.
    insert into public.igso_live_maps values(target,reading,coalesce(world_map,'{}'::jsonb))
    -- Resolve a duplicate key using (server_id) do update set observed_at=excluded.observed_at,snapshot=excluded.snapshot.
    on conflict(server_id) do update set observed_at=excluded.observed_at,snapshot=excluded.snapshot
      where igso_live_maps.observed_at<excluded.observed_at;  -- Restrict affected rows to igso_live_maps.observed_at<excluded.observed_at.
    -- Test enabled and risk->>'state'='ready' and (risk->>'elevated')::boolean.
    if enabled and risk->>'state'='ready' and (risk->>'elevated')::boolean
       -- Also require not exists(select 1 from public.igso_risk_warnings where server_id=target and observed_at>reading-interval '30 minutes') then.
       and not exists(select 1 from public.igso_risk_warnings where server_id=target and observed_at>reading-interval '30 minutes') then
      -- Insert a record into public.igso_risk_warnings using values (target,reading,(risk->>'score')::numeric). This concerns pending or recorded risk warnings.
      insert into public.igso_risk_warnings(server_id,observed_at,score) values(target,reading,(risk->>'score')::numeric);
    end if;  -- End the conditional branch.
  end if;  -- End the conditional branch.
  if not enabled or not mail_ready then return null; end if;  -- Test not enabled or not mail_ready. Return from this branch using return null.
  -- Update public.igso_risk_warnings; assign lease_id=gen_random_uuid(),lease_until=now()+interval '45 seconds'. This concerns pending or recorded risk warnings.
  update public.igso_risk_warnings set lease_id=gen_random_uuid(),lease_until=now()+interval '45 seconds'
   -- Restrict affected rows to server_id=target and observed_at>now()-interval '5 minutes' and sent_at is null and (lease_until is null or lease_until<=now()).
   where server_id=target and observed_at>now()-interval '5 minutes' and sent_at is null and (lease_until is null or lease_until<=now())
   returning * into lease;  -- Supply returning * into lease as part of SQL.
  if not found then return null; end if;  -- Test not found. Return from this branch using return null.
  -- Return from the function with jsonb_build_object('id',lease.id,'lease',lease.lease_id,'observed',lease.observed_at,'score',lease.score).
  return jsonb_build_object('id',lease.id,'lease',lease.lease_id,'observed',lease.observed_at,'score',lease.score);
end $$;  -- Finish the current PL/pgSQL block.

-- Define the function public.igso_record_crash.
create function public.igso_record_crash(target uuid, report text, happened timestamptz, diagnostic jsonb)
-- Declare the database return type and execution options void language plpgsql set search_path='' as $$.
returns void language plpgsql set search_path='' as $$
begin  -- Open the transaction or the body of this database block.
  -- Insert a record into public.igso_crash_reports using values (target,report,happened,diagnostic) on conflict do nothing.
  insert into public.igso_crash_reports values(target,report,happened,diagnostic) on conflict do nothing;
  -- Test found. On a match, insert into public.igso_incidents(server_id,occurred_at,kind) values(target,happened,'crash').
  if found then insert into public.igso_incidents(server_id,occurred_at,kind) values(target,happened,'crash'); end if;
end $$;  -- Finish the current PL/pgSQL block.

create function public.igso_crash_history(target uuid)  -- Define the function public.igso_crash_history.
-- Declare the database return type and execution options jsonb language sql stable set search_path='' as $$.
returns jsonb language sql stable set search_path='' as $$
 -- Read or compute coalesce(jsonb_agg(jsonb_build_object('time',r.occurred_at,'log',r.excerpt,'samples',e.samples,'scored',e.scored,.
 select coalesce(jsonb_agg(jsonb_build_object('time',r.occurred_at,'log',r.excerpt,'samples',e.samples,'scored',e.scored,
   -- Supply the literal 'warnings',e.warned,'lastScore',e.last_score,'lastThreshold',e.last_threshold,'lastState',e.last_state) order by r.occu… to the enclosing SQL expression.
   'warnings',e.warned,'lastScore',e.last_score,'lastThreshold',e.last_threshold,'lastState',e.last_state) order by r.occurred_at desc),'[]'::jsonb)
 -- Read rows from (select occurred_at,excerpt from public.igso_crash_reports where server_id=target order by occurred_at desc limit 5) r.
 from (select occurred_at,excerpt from public.igso_crash_reports where server_id=target order by occurred_at desc limit 5) r
 cross join lateral (  -- Continue SQL using lateral with cross, join.
   -- Read or compute count(*) samples,count(*) filter(where forecast->>'state'='ready') scored,.
   select count(*) samples,count(*) filter(where forecast->>'state'='ready') scored,
   count(*) filter(where forecast->>'elevated'='true') warned,  -- Continue SQL using count, filter with where, forecast, elevated, warned.
   -- Continue SQL using array_agg, filter with forecast, score, order, by, recorded_at and 5 more.
   (array_agg(forecast->'score' order by recorded_at desc) filter(where forecast->>'state'='ready'))[1] last_score,
   -- Continue SQL using array_agg, filter with forecast, threshold, order, by, recorded_at and 5 more.
   (array_agg(forecast->'threshold' order by recorded_at desc) filter(where forecast->>'state'='ready'))[1] last_threshold,
   -- Continue SQL using array_agg, filter with forecast, state, order, by, recorded_at and 5 more.
   (array_agg(forecast->>'state' order by recorded_at desc) filter(where forecast is not null))[1] last_state
   -- Read rows from public.igso_telemetry where server_id=target and recorded_at>=r.occurred_at-interval '5 minutes' and recorded_at<r.occurred_at.
   from public.igso_telemetry where server_id=target and recorded_at>=r.occurred_at-interval '5 minutes' and recorded_at<r.occurred_at
 ) e;  -- Supply ) e as part of SQL.
$$;  -- Close the dollar-quoted routine or anonymous block.
-- Withdraw all on function public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean),public.igso_record_crash(uuid,text,timestamptz,… from public,anon,authenticated.
revoke all on function public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean),public.igso_record_crash(uuid,text,timestamptz,jsonb),public.igso_crash_history(uuid) from public,anon,authenticated;
-- Give execute on function public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean),public.igso_record_crash(uuid,text,timestamptz,… to service_role.
grant execute on function public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean),public.igso_record_crash(uuid,text,timestamptz,jsonb),public.igso_crash_history(uuid) to service_role;
