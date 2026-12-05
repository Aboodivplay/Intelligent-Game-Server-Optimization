-- Forecasts stay next to the measurements that produced them. Locations use a separate latest-only table.
alter table public.igso_telemetry add column forecast jsonb;
alter table public.igso_servers add column risk_email boolean not null default true;
create table public.igso_live_maps (
  server_id uuid primary key references public.igso_servers on delete cascade,
  observed_at timestamptz not null, snapshot jsonb not null
);
create table public.igso_crash_reports (
  server_id uuid references public.igso_servers on delete cascade, report_id text not null,
  occurred_at timestamptz not null, excerpt jsonb not null, primary key(server_id,report_id)
);
create index igso_crash_time on public.igso_crash_reports(server_id,occurred_at desc);
create table public.igso_risk_warnings (
  id uuid primary key default gen_random_uuid(), server_id uuid not null references public.igso_servers on delete cascade,
  observed_at timestamptz not null, score numeric not null, lease_until timestamptz, lease_id uuid, sent_at timestamptz
);
create index igso_warning_time on public.igso_risk_warnings(server_id,observed_at desc);
alter table public.igso_live_maps enable row level security;
alter table public.igso_crash_reports enable row level security;
alter table public.igso_risk_warnings enable row level security;
revoke all on public.igso_live_maps,public.igso_crash_reports,public.igso_risk_warnings from public,anon,authenticated;
grant select,insert,update,delete on public.igso_live_maps,public.igso_crash_reports,public.igso_risk_warnings to service_role;

create function public.igso_save_risk(target uuid, sample uuid, risk jsonb, world_map jsonb, mail_ready boolean)
returns jsonb language plpgsql set search_path='' as $$
declare reading timestamptz; lease public.igso_risk_warnings%rowtype; enabled boolean;
begin
  select risk_email into enabled from public.igso_servers where id=target for update;
  if not found then return null; end if;
  update public.igso_telemetry set forecast=risk where server_id=target and sample_id=sample and forecast is null returning recorded_at into reading;
  if found and reading between now()-interval '15 seconds' and now()+interval '5 seconds' then
    insert into public.igso_live_maps values(target,reading,coalesce(world_map,'{}'::jsonb))
    on conflict(server_id) do update set observed_at=excluded.observed_at,snapshot=excluded.snapshot
      where igso_live_maps.observed_at<excluded.observed_at;
    if enabled and risk->>'state'='ready' and (risk->>'elevated')::boolean
       and not exists(select 1 from public.igso_risk_warnings where server_id=target and observed_at>reading-interval '30 minutes') then
      insert into public.igso_risk_warnings(server_id,observed_at,score) values(target,reading,(risk->>'score')::numeric);
    end if;
  end if;
  if not enabled or not mail_ready then return null; end if;
  update public.igso_risk_warnings set lease_id=gen_random_uuid(),lease_until=now()+interval '45 seconds'
   where server_id=target and observed_at>now()-interval '5 minutes' and sent_at is null and (lease_until is null or lease_until<=now())
   returning * into lease;
  if not found then return null; end if;
  return jsonb_build_object('id',lease.id,'lease',lease.lease_id,'observed',lease.observed_at,'score',lease.score);
end $$;

create function public.igso_record_crash(target uuid, report text, happened timestamptz, diagnostic jsonb)
returns void language plpgsql set search_path='' as $$
begin
  insert into public.igso_crash_reports values(target,report,happened,diagnostic) on conflict do nothing;
  if found then insert into public.igso_incidents(server_id,occurred_at,kind) values(target,happened,'crash'); end if;
end $$;

create function public.igso_crash_history(target uuid)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('time',r.occurred_at,'log',r.excerpt,'samples',e.samples,'scored',e.scored,
   'warnings',e.warned,'lastScore',e.last_score,'lastThreshold',e.last_threshold,'lastState',e.last_state) order by r.occurred_at desc),'[]'::jsonb)
 from (select occurred_at,excerpt from public.igso_crash_reports where server_id=target order by occurred_at desc limit 5) r
 cross join lateral (
   select count(*) samples,count(*) filter(where forecast->>'state'='ready') scored,
   count(*) filter(where forecast->>'elevated'='true') warned,
   (array_agg(forecast->'score' order by recorded_at desc) filter(where forecast->>'state'='ready'))[1] last_score,
   (array_agg(forecast->'threshold' order by recorded_at desc) filter(where forecast->>'state'='ready'))[1] last_threshold,
   (array_agg(forecast->>'state' order by recorded_at desc) filter(where forecast is not null))[1] last_state
   from public.igso_telemetry where server_id=target and recorded_at>=r.occurred_at-interval '5 minutes' and recorded_at<r.occurred_at
 ) e;
$$;
revoke all on function public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean),public.igso_record_crash(uuid,text,timestamptz,jsonb),public.igso_crash_history(uuid) from public,anon,authenticated;
grant execute on function public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean),public.igso_record_crash(uuid,text,timestamptz,jsonb),public.igso_crash_history(uuid) to service_role;
