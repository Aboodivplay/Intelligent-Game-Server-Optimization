-- Owner controls and model selection are served through the authenticated Edge Function.
create table public.igso_control (
 server_id uuid primary key references public.igso_servers on delete cascade,
 cadence int check(cadence between 1 and 5),
 lo int not null default 4, hi int not null default 10, check(lo>=4 and hi<=10 and lo<hi),
 cooldown int not null default 300 check(cooldown between 30 and 3600),
 enabled boolean not null default false, automatic boolean not null default false,
 session uuid, observed timestamptz, distance int, verified boolean not null default false,
 restore int, changed timestamptz, gap_count bigint not null default 0, gap_at timestamptz,
 model jsonb, candidate jsonb
);
create table public.igso_interventions (
 id bigint generated always as identity primary key,
 server_id uuid not null references public.igso_servers on delete cascade, session uuid not null,
 kind text not null check(kind in ('reduce','restore','auto')),
 before_value int not null, requested int not null, actual int,
 status text not null check(status in ('proposed','approved','sent','applied','unknown','refused','expired','rejected','cancelled','unconfirmed')),
 actor uuid, created timestamptz not null default now(), decided timestamptz, sent timestamptz, finished timestamptz,
 expires timestamptz not null, evidence jsonb
);
create unique index igso_one_active on public.igso_interventions(server_id) where status in ('proposed','approved','sent','unknown');
create index igso_intervention_history on public.igso_interventions(server_id,created desc);
create table public.igso_episodes (
 id bigint generated always as identity primary key,
 server_id uuid not null references public.igso_servers on delete cascade,
 session uuid, observed timestamptz not null, closed timestamptz, forecast jsonb not null
);
create index igso_episode_history on public.igso_episodes(server_id,observed desc);
create unique index igso_open_episode on public.igso_episodes(server_id) where closed is null;
alter table public.igso_control enable row level security;
alter table public.igso_interventions enable row level security;
alter table public.igso_episodes enable row level security;
revoke all on public.igso_control,public.igso_interventions,public.igso_episodes from public, anon, authenticated;
grant select,insert,update,delete on public.igso_control,public.igso_interventions,public.igso_episodes to service_role;
grant usage on sequence public.igso_interventions_id_seq,public.igso_episodes_id_seq to service_role;

-- Serialize owner decisions, agent delivery and credential changes on the server row.
create function public.igso_control_step(target uuid,actor_id uuid,credential text,op text,arg jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 s public.igso_servers%rowtype; c public.igso_control%rowtype; a public.igso_interventions%rowtype;
 r public.igso_telemetry%rowtype; t timestamptz; sess uuid; dist int; ticket text;
 receipt text[]; outcome text; actual_value int; f jsonb; recent boolean; eligible boolean;
 episode boolean:=false; kind_name text; dest int; automatic_action boolean; until_time timestamptz;
begin
 select * into s from public.igso_servers where id=target for update;
 if not found then raise exception 'Server unavailable';end if;
 if op='sample' then
   if credential is null or s.agent_key_hash is distinct from credential then raise exception 'Invalid credential';end if;
 elsif actor_id is null or actor_id<>s.owner_id then raise exception 'Owner required';end if;
 insert into public.igso_control(server_id) values(target) on conflict do nothing;
 select * into c from public.igso_control where server_id=target;
 t:=clock_timestamp();
 update public.igso_interventions set status=case when status='sent' then 'unknown' else 'expired' end,finished=t
   where server_id=target and status in ('sent','approved','proposed') and expires<=t;
 select * into a from public.igso_interventions where server_id=target and status in ('sent','approved','proposed','unknown');
 select * into r from public.igso_telemetry where server_id=target order by recorded_at desc,id desc limit 1;
 f:=r.forecast->'slowdown';
 sess:=(r.payload->>'worldSession')::uuid;
 until_time:=r.recorded_at+make_interval(secs=>3*s.sample_interval);
 recent:=coalesce(t<until_time and r.recorded_at<=t+interval '1 second' and r.recorded_at=s.last_seen,false);
 if op='sample' then
   -- Old deliveries cannot issue, replay or acknowledge a permit.
   if not recent or r.sample_id is distinct from (arg->>'sample')::uuid or r.recorded_at<=c.observed then
     return jsonb_build_object('cadence',c.cadence);
   end if;
   if sess is distinct from c.session then
     update public.igso_interventions set status=case when status in ('sent','unknown') then 'unconfirmed' else 'cancelled' end,finished=t where id=a.id;
     a.id:=null;c.restore:=null;c.automatic:=false;c.enabled:=false;
     update public.igso_episodes set closed=t where server_id=target and closed is null;
   end if;
   dist:=(r.payload->>'distance')::int;
   c.session:=sess;c.distance:=dist;c.verified:=coalesce((r.payload->>'verified')::boolean,false);
   if r.recorded_at-c.observed>make_interval(secs=>1.6*s.sample_interval+.25) then
     c.gap_count:=c.gap_count+1;c.gap_at:=r.recorded_at;
   end if;
   c.observed:=r.recorded_at;
   receipt:=string_to_array(r.payload->>'receipt',',');
   if a.status in ('sent','unknown') and a.session=sess and a.id::text=receipt[1] then
     actual_value:=receipt[3]::int;
     outcome:=case when receipt[2]='applied' and actual_value=a.requested and dist=a.requested then 'applied'
       when receipt[2]='refused' then 'refused' else 'unknown' end;
     update public.igso_interventions set status=outcome,actual=actual_value,finished=t where id=a.id;
     if outcome='applied' then
       c.changed:=t;c.restore:=case when a.kind='restore' then null else a.before_value end;
     end if;
     if outcome<>'unknown' then a.id:=null;end if;
   end if;
   update public.igso_control set session=c.session,observed=c.observed,distance=c.distance,verified=c.verified,
     automatic=c.automatic,enabled=c.enabled,restore=c.restore,changed=c.changed,gap_count=c.gap_count,gap_at=c.gap_at where server_id=target;
   if f->>'state'='ready' and f->>'modelVersion'=coalesce(c.model->>'version','trend-1') and (f->>'threshold')::numeric=s.threshold/100.0 then
     if (f->>'elevated')::boolean then
       if not exists(select from public.igso_episodes where server_id=target and (closed is null or observed>t-interval '5 minutes')) then
         insert into public.igso_episodes(server_id,session,observed,forecast) values(target,sess,r.recorded_at,f);
         episode:=true;
       end if;
     else
       update public.igso_episodes set closed=t where server_id=target and closed is null;
     end if;
   end if;
 end if;
 eligible:=coalesce(recent and c.enabled and not s.manual_override and c.observed=r.recorded_at and c.session=sess
   and s.loader='Forge' and s.minecraft_version='1.20.1' and r.payload->>'platform'=s.loader and r.payload->>'minecraftVersion'=s.minecraft_version
   and c.distance between c.lo and c.hi and (c.changed is null or t>=c.changed+make_interval(secs=>c.cooldown))
   and (c.cadence is null or c.cadence=s.sample_interval) and r.payload->>'cpu' is not null and r.payload->>'mspt' is not null,false);
 if op='policy' then
   if (arg->>'automatic')::boolean and (not c.verified or c.model is null or not recent or not (arg->>'enabled')::boolean or s.manual_override) then
      raise exception 'Verify reduction and restoration and promote an evaluated model first';
   end if;
   if (arg->>'enabled')::boolean and (not recent or c.session is null or c.distance is null or c.session::text is distinct from arg->>'session') then raise exception 'Reconnect a supported world';end if;
   update public.igso_control set cadence=(arg->>'cadence')::int,lo=(arg->>'lo')::int,hi=(arg->>'hi')::int,
     cooldown=(arg->>'cooldown')::int,automatic=(arg->>'automatic')::boolean,enabled=(arg->>'enabled')::boolean where server_id=target;
 elsif op='candidate' then
   update public.igso_control set candidate=arg where server_id=target;
 elsif op='promote' then
   if c.candidate is null or c.candidate->>'version' is distinct from arg->>'version' then raise exception 'Candidate changed';end if;
   update public.igso_control set model=candidate,automatic=false where server_id=target;
 elsif op='baseline' then
   update public.igso_control set model=null,automatic=false where server_id=target;
 elsif op='approve' or op='reject' then
   if a.id is null or a.id::text is distinct from arg->>'id' or a.status not in ('proposed','approved') then raise exception 'Proposal changed';end if;
   if op='approve' and (a.status<>'proposed' or not eligible or c.distance<>a.before_value or sess is distinct from a.session) then raise exception 'Action blocked';end if;
   update public.igso_interventions set status=case when op='approve' then 'approved' else 'rejected' end,actor=actor_id,decided=t,expires=t+interval '10 seconds' where id=a.id;
 elsif op not in ('reduce','restore','sample','view') then raise exception 'Invalid operation';end if;
 if op in ('policy','promote','baseline') then
   update public.igso_interventions set status='cancelled',finished=t where id=a.id and status in ('approved','proposed');
 end if;
 if op in ('reduce','restore') or (episode and eligible and c.restore is null and a.id is null and c.distance>c.lo) then
   if a.id is not null or not eligible or (op<>'sample' and arg->>'session' is distinct from sess::text) then raise exception 'Action blocked';end if;
   automatic_action:=episode and c.automatic and c.verified and c.model is not null and s.threshold=80;
   kind_name:=case when op='restore' then 'restore' when automatic_action then 'auto' else 'reduce' end;
   dest:=case when kind_name='restore' then c.restore else c.distance-1 end;
   if dest is null or dest not between c.lo and c.hi or (kind_name='restore' and dest<>c.distance+1) or (kind_name<>'restore' and c.restore is not null) then raise exception 'Outside policy';end if;
   insert into public.igso_interventions(server_id,session,kind,before_value,requested,status,actor,expires,decided,evidence)
     values(target,sess,kind_name,c.distance,dest,case when automatic_action then 'approved' else 'proposed' end,actor_id,
       t+case when automatic_action then interval '10 seconds' else interval '2 minutes' end,case when automatic_action then t end,
       jsonb_build_object('sample',r.sample_id,'forecast',f,'lo',c.lo,'hi',c.hi,'cooldown',c.cooldown,'source',case when episode then 'episode' else 'owner' end)) returning * into a;
 end if;
 if op='sample' then
   if a.id is not null and a.status='approved' and eligible and a.session=sess and a.before_value=c.distance and a.requested between c.lo and c.hi
     and (a.evidence->>'source'<>'episode' or (f->>'state'='ready' and (f->>'elevated')::boolean))
     and (a.kind<>'auto' or (c.automatic and c.verified and c.model->>'version'=f->>'modelVersion' and s.threshold=80)) then
     update public.igso_interventions set status='sent',sent=t where id=a.id;
     ticket:=concat_ws(',',sess,a.id,floor(extract(epoch from a.decided)*1000),floor(extract(epoch from a.expires)*1000),
        a.before_value,a.requested,c.lo,c.hi,c.cooldown,a.kind,floor(extract(epoch from until_time)*1000),'permit');
   end if;
   return jsonb_build_object('cadence',c.cadence,'ticket',ticket);
 end if;
 if op<>'view' then
   insert into public.igso_audit(owner_id,action,detail) values(actor_id,'Control '||op,target::text||' '||coalesce(arg->>'version',a.id::text,''));
 end if;
 select * into c from public.igso_control where server_id=target;
 return jsonb_build_object('policy',to_jsonb(c),'fresh',recent,'eligible',eligible,'override',s.manual_override,
   'actions',(select coalesce(jsonb_agg(item),'[]') from (select * from public.igso_interventions where server_id=target order by id desc limit 15) item),
   'alerts',(select coalesce(jsonb_agg(item),'[]') from (select * from public.igso_episodes where server_id=target order by observed desc limit 10) item));
end $$;
revoke all on function public.igso_control_step(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.igso_control_step(uuid,uuid,text,text,jsonb) to service_role;

-- Changes to the owner policy invalidate decisions that have not crossed the dispatch boundary.
create schema if not exists igso_internal;
revoke all on schema igso_internal from public,anon,authenticated;
create function igso_internal.pause_policy() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.igso_control set automatic=false,enabled=case when old.agent_key_hash is distinct from new.agent_key_hash or old.loader is distinct from new.loader or old.minecraft_version is distinct from new.minecraft_version then false else enabled end where server_id=new.id;
 update public.igso_interventions set status='cancelled',finished=now() where server_id=new.id and status in ('approved','proposed');
 return new;
end $$;
revoke all on function igso_internal.pause_policy() from public,anon,authenticated;
create trigger igso_pause_policy after update on public.igso_servers for each row
when (old.agent_key_hash is distinct from new.agent_key_hash or old.manual_override is distinct from new.manual_override or old.threshold is distinct from new.threshold or old.minecraft_version is distinct from new.minecraft_version or old.loader is distinct from new.loader) execute function igso_internal.pause_policy();

-- Predictions are stored on the sample. Their lifetime matches the sample's lifetime.
create index if not exists igso_telemetry_expiry on public.igso_telemetry(recorded_at);
create function igso_internal.expire_records() returns void language plpgsql set search_path='' as $$
begin
 delete from public.igso_telemetry where id in (select id from public.igso_telemetry where recorded_at<now()-interval '30 days' order by recorded_at limit 20000);
 delete from public.igso_episodes where observed<now()-interval '30 days';
 delete from public.igso_risk_warnings where observed_at<now()-interval '30 days';
 delete from public.igso_crash_reports where occurred_at<now()-interval '30 days';
 delete from public.igso_live_maps where observed_at<now()-interval '5 minutes';
 delete from public.igso_audit where recorded_at<now()-interval '90 days';
 delete from public.igso_interventions where created<now()-interval '90 days';
end $$;
revoke all on function igso_internal.expire_records() from public,anon,authenticated;

create extension if not exists pg_cron;
select cron.schedule('igso-record-retention','*/10 * * * *','select igso_internal.expire_records()');
do $test$
declare o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); id1 uuid;
 k text:=repeat('0',64); r jsonb; obs timestamptz;
 risk jsonb:='{"slowdown":{"modelVersion":"trend-1","state":"ready","elevated":true,"threshold":0.8,"score":0.9}}';
 payload jsonb:='{"platform":"Forge","minecraftVersion":"1.20.1","cpu":12,"mspt":8,"distance":8}';
 args jsonb; act jsonb; value int; denied boolean:=false;
begin
 insert into auth.users(id) values(o);
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash,manual_override) values(s,o,'Temporary control check','Forge','1.20.1',k,false);
 if has_table_privilege('authenticated','public.igso_control','select') or has_function_privilege('anon','public.igso_control_step(uuid,uuid,text,text,jsonb)','execute') then raise exception 'Direct access';end if;
 begin perform public.igso_control_step(s,gen_random_uuid(),null,'view','{}');exception when others then denied:=true;end;
 if not denied then raise exception 'Owner gate';end if;
 args:=jsonb_build_object('session',sess,'enabled',true,'automatic',false,'lo',4,'hi',10,'cadence',1,'cooldown',300);
 payload:=payload||jsonb_build_object('worldSession',sess);
 for i in 1..5 loop
   id1:=gen_random_uuid();obs:=clock_timestamp();
   perform public.igso_deliver_sample(s,k,id1,obs,1,payload);
   perform public.igso_save_risk(s,id1,risk,null,false);
   r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
   if i=1 then
     perform public.igso_control_step(s,o,null,'policy',args);
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     if act->>'status' is distinct from 'proposed' then raise exception 'Proposal';end if;
     r:=public.igso_control_step(s,o,null,'reject',act);
     if r#>>'{actions,0,status}' is distinct from 'rejected' then raise exception 'Reject';end if;
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     perform public.igso_control_step(s,o,null,'approve',act);
     update public.igso_servers set manual_override=true where id=s;
     r:=public.igso_control_step(s,o,null,'view','{}');
     if r#>>'{actions,0,status}' is distinct from 'cancelled' then raise exception 'Pause';end if;
     update public.igso_servers set manual_override=false where id=s;
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     perform public.igso_control_step(s,o,null,'approve',act);
   elsif i in (2,4) then
     if r->>'ticket' is null or split_part(r->>'ticket',',',2)<>act->>'id' then raise exception 'Permit';end if;
     r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
     if r->>'ticket' is not null then raise exception 'Duplicate dispatch';end if;
     value:=case when i=2 then 7 else 8 end;
     payload:=payload||jsonb_build_object('distance',value,'receipt',(act->>'id')||',applied,'||value);
   else
     r:=public.igso_control_step(s,o,null,'view','{}');
     if r#>>'{actions,0,status}' is distinct from 'applied' or (r->>'eligible')::boolean then raise exception 'Receipt or cooldown';end if;
     if i=3 then
       update public.igso_control set changed=now()-interval '6 minutes' where server_id=s;
       r:=public.igso_control_step(s,o,null,'restore',args);act:=r->'actions'->0;
       perform public.igso_control_step(s,o,null,'approve',act);
     end if;
   end if;
 end loop;
 if (select count(*) from public.igso_episodes where server_id=s)<>1 then raise exception 'Episode deduplication';end if;
 if exists(select from public.igso_control where server_id=s and restore is not null) then raise exception 'Restore';end if;
 update public.igso_telemetry set recorded_at=now()-interval '31 days' where sample_id=id1 and server_id=s;
 update public.igso_interventions set created=now()-interval '91 days' where server_id=s and status='rejected';
 perform igso_internal.expire_records();
 if (select count(*) from public.igso_telemetry where server_id=s)<>4 or exists(select from public.igso_interventions where server_id=s and status='rejected')
 or (select count(*) from public.igso_interventions where server_id=s and status='applied')<>2 then raise exception 'Retention';end if;
 -- Roll back this subtransaction including every change made by the expiry routine.
 raise exception using errcode='ZX001';
exception when sqlstate 'ZX001' then null;
end $test$;
