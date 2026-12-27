-- Owner controls and model selection are served through the authenticated Edge Function.
create table public.igso_control (  -- Define the columns and constraints for public.igso_control.
 -- Declare server_id uuid primary key references public.igso_servers on delete cascade,. A referenced parent deletion removes its dependent rows.
 server_id uuid primary key references public.igso_servers on delete cascade,
 -- Declare cadence int check(cadence between 1 and 5),. Enforce the shown value range or set of permitted values.
 cadence int check(cadence between 1 and 5),
 -- Declare lo int not null default 4, hi int not null default 10, check(lo>=4 and hi<=10 and lo<hi),. Enforce the shown value range or set of permitted values.
 lo int not null default 4, hi int not null default 10, check(lo>=4 and hi<=10 and lo<hi),
 -- Declare cooldown int not null default 300 check(cooldown between 30 and 3600),. Enforce the shown value range or set of permitted values.
 cooldown int not null default 300 check(cooldown between 30 and 3600),
 -- Declare enabled boolean not null default false, automatic boolean not null default false,.
 enabled boolean not null default false, automatic boolean not null default false,
 -- Declare session uuid, observed timestamptz, distance int, verified boolean not null default false,.
 session uuid, observed timestamptz, distance int, verified boolean not null default false,
 -- Declare restore int, changed timestamptz, gap_count bigint not null default 0, gap_at timestamptz,.
 restore int, changed timestamptz, gap_count bigint not null default 0, gap_at timestamptz,
 model jsonb, candidate jsonb  -- Declare model jsonb, candidate jsonb.
);  -- Complete the argument list.
create table public.igso_interventions (  -- Define the columns and constraints for public.igso_interventions.
 id bigint generated always as identity primary key,  -- Declare id bigint generated always as identity primary key,.
 -- Declare server_id uuid not null references public.igso_servers on delete cascade, session uuid not null,. A referenced parent deletion removes its dependent rows.
 server_id uuid not null references public.igso_servers on delete cascade, session uuid not null,
 -- Declare kind text not null check(kind in ('reduce','restore','auto')),. Enforce the shown value range or set of permitted values.
 kind text not null check(kind in ('reduce','restore','auto')),
 before_value int not null, requested int not null, actual int,  -- Declare before_value int not null, requested int not null, actual int,.
 -- Declare status text not null check(status in ('proposed','approved','sent','applied','unknown','refused','expired','rejected','cancelled'….
 status text not null check(status in ('proposed','approved','sent','applied','unknown','refused','expired','rejected','cancelled','unconfirmed')),
 -- Declare actor uuid, created timestamptz not null default now(), decided timestamptz, sent timestamptz, finished timestamptz,.
 actor uuid, created timestamptz not null default now(), decided timestamptz, sent timestamptz, finished timestamptz,
 expires timestamptz not null, evidence jsonb  -- Declare expires timestamptz not null, evidence jsonb.
);  -- Complete the argument list.
-- Define the unique index igso_one_active.
create unique index igso_one_active on public.igso_interventions(server_id) where status in ('proposed','approved','sent','unknown');
-- Define the index igso_intervention_history. Index public.igso_interventions for this access pattern. This concerns intervention requests and receipts.
create index igso_intervention_history on public.igso_interventions(server_id,created desc);
create table public.igso_episodes (  -- Define the columns and constraints for public.igso_episodes.
 id bigint generated always as identity primary key,  -- Declare id bigint generated always as identity primary key,.
 -- Declare server_id uuid not null references public.igso_servers on delete cascade,. A referenced parent deletion removes its dependent rows.
 server_id uuid not null references public.igso_servers on delete cascade,
 -- Declare session uuid, observed timestamptz not null, closed timestamptz, forecast jsonb not null.
 session uuid, observed timestamptz not null, closed timestamptz, forecast jsonb not null
);  -- Complete the argument list.
-- Define the index igso_episode_history. Index public.igso_episodes for this access pattern. This concerns slowdown alert episodes.
create index igso_episode_history on public.igso_episodes(server_id,observed desc);
-- Define the unique index igso_open_episode. Index public.igso_episodes only for rows satisfying closed is null;. This concerns slowdown alert episodes.
create unique index igso_open_episode on public.igso_episodes(server_id) where closed is null;
-- Alter the table public.igso_control. Enable row-level security so matching policies govern access. This concerns per-server control and model policy.
alter table public.igso_control enable row level security;
-- Alter the table public.igso_interventions. Enable row-level security so matching policies govern access. This concerns intervention requests and receipts.
alter table public.igso_interventions enable row level security;
-- Alter the table public.igso_episodes. Enable row-level security so matching policies govern access. This concerns slowdown alert episodes.
alter table public.igso_episodes enable row level security;
-- Withdraw all on public.igso_control,public.igso_interventions,public.igso_episodes from public, anon, authenticated.
revoke all on public.igso_control,public.igso_interventions,public.igso_episodes from public, anon, authenticated;
-- Give select,insert,update,delete on public.igso_control,public.igso_interventions,public.igso_episodes to service_role.
grant select,insert,update,delete on public.igso_control,public.igso_interventions,public.igso_episodes to service_role;
-- Give usage on sequence public.igso_interventions_id_seq,public.igso_episodes_id_seq to service_role.
grant usage on sequence public.igso_interventions_id_seq,public.igso_episodes_id_seq to service_role;

-- Serialize owner decisions, agent delivery and credential changes on the server row.
-- Define the function public.igso_control_step.
create function public.igso_control_step(target uuid,actor_id uuid,credential text,op text,arg jsonb)
-- Declare the database return type and execution options jsonb language plpgsql security invoker set search_path='' as $$.
returns jsonb language plpgsql security invoker set search_path='' as $$
declare  -- Begin the local variable declarations for the database block.
 -- Declare s public.igso_servers%rowtype; c public.igso_control%rowtype; a public.igso_interventions%rowtype.
 s public.igso_servers%rowtype; c public.igso_control%rowtype; a public.igso_interventions%rowtype;
 -- Declare r public.igso_telemetry%rowtype; t timestamptz; sess uuid; dist int; ticket text.
 r public.igso_telemetry%rowtype; t timestamptz; sess uuid; dist int; ticket text;
 -- Declare receipt text[]; outcome text; actual_value int; f jsonb; recent boolean; eligible boolean.
 receipt text[]; outcome text; actual_value int; f jsonb; recent boolean; eligible boolean;
 -- Assign false; kind_name text; dest int; automatic_action boolean; until_time timestamptz to the PL/pgSQL variable episode boolean.
 episode boolean:=false; kind_name text; dest int; automatic_action boolean; until_time timestamptz;
begin  -- Open the transaction or the body of this database block.
 -- Read or compute * into s from public.igso_servers where id=target for update.
 select * into s from public.igso_servers where id=target for update;
 if not found then raise exception 'Server unavailable';end if;  -- Reject this case with the message “Server unavailable”.
 if op='sample' then  -- Test op='sample'.
   -- Reject this case with the message “Invalid credential”.
   if credential is null or s.agent_key_hash is distinct from credential then raise exception 'Invalid credential';end if;
 -- Check actor_id is null or actor_id<>s.owner_id then raise exception 'Owner required';en if the earlier condition failed.
 elsif actor_id is null or actor_id<>s.owner_id then raise exception 'Owner required';end if;
 -- Insert a record into public.igso_control using values (target) on conflict do nothing. This concerns per-server control and model policy.
 insert into public.igso_control(server_id) values(target) on conflict do nothing;
 -- Read or compute * into c from public.igso_control where server_id=target. This concerns per-server control and model policy.
 select * into c from public.igso_control where server_id=target;
 t:=clock_timestamp();  -- Assign clock_timestamp() to the PL/pgSQL variable t.
 -- Update public.igso_interventions; assign status=case when status='sent' then 'unknown' else 'expired' end,finished=t.
 update public.igso_interventions set status=case when status='sent' then 'unknown' else 'expired' end,finished=t
   -- Restrict affected rows to server_id=target and status in ('sent','approved','proposed') and expires<=t.
   where server_id=target and status in ('sent','approved','proposed') and expires<=t;
 -- Read or compute * into a from public.igso_interventions where server_id=target and status in ('sent','approved','proposed','unknown').
 select * into a from public.igso_interventions where server_id=target and status in ('sent','approved','proposed','unknown');
 -- Read or compute * into r from public.igso_telemetry where server_id=target order by recorded_at desc,id desc limit 1. This concerns timestamped server readings.
 select * into r from public.igso_telemetry where server_id=target order by recorded_at desc,id desc limit 1;
 f:=r.forecast->'slowdown';  -- Assign r.forecast->'slowdown' to the PL/pgSQL variable f.
 sess:=(r.payload->>'worldSession')::uuid;  -- Assign (r.payload->>'worldSession')::uuid to the PL/pgSQL variable sess.
 -- Assign r.recorded_at+make_interval(secs=>3*s.sample_interval) to the PL/pgSQL variable until_time.
 until_time:=r.recorded_at+make_interval(secs=>3*s.sample_interval);
 -- Assign coalesce(t<until_time and r.recorded_at<=t+interval '1 second' and r.recorded_at=s.last_seen,false) to the PL/pgSQL variable recent.
 recent:=coalesce(t<until_time and r.recorded_at<=t+interval '1 second' and r.recorded_at=s.last_seen,false);
 if op='sample' then  -- Test op='sample'.
   -- Old deliveries cannot issue, replay or acknowledge a permit.
   -- Test not recent or r.sample_id is distinct from (arg->>'sample')::uuid or r.recorded_at<=c.observed.
   if not recent or r.sample_id is distinct from (arg->>'sample')::uuid or r.recorded_at<=c.observed then
     return jsonb_build_object('cadence',c.cadence);  -- Return from the function with jsonb_build_object('cadence',c.cadence).
   end if;  -- End the conditional branch.
   if sess is distinct from c.session then  -- Test sess is distinct from c.session.
     -- Update public.igso_interventions; assign status=case when status in ('sent','unknown') then 'unconfirmed' else 'cancelled' end,finished=t where id=a.id.
     update public.igso_interventions set status=case when status in ('sent','unknown') then 'unconfirmed' else 'cancelled' end,finished=t where id=a.id;
     -- Assign null;c.restore:=null;c.automatic:=false;c.enabled:=false to the PL/pgSQL variable a.id.
     a.id:=null;c.restore:=null;c.automatic:=false;c.enabled:=false;
     -- Update public.igso_episodes; assign closed=t where server_id=target and closed is null. This concerns slowdown alert episodes.
     update public.igso_episodes set closed=t where server_id=target and closed is null;
   end if;  -- End the conditional branch.
   dist:=(r.payload->>'distance')::int;  -- Assign (r.payload->>'distance')::int to the PL/pgSQL variable dist.
   -- Assign sess;c.distance:=dist;c.verified:=coalesce((r.payload->>'verified')::boolean,false) to the PL/pgSQL variable c.session.
   c.session:=sess;c.distance:=dist;c.verified:=coalesce((r.payload->>'verified')::boolean,false);
   -- Test r.recorded_at-c.observed>make_interval(secs=>1.6*s.sample_interval+.25).
   if r.recorded_at-c.observed>make_interval(secs=>1.6*s.sample_interval+.25) then
     c.gap_count:=c.gap_count+1;c.gap_at:=r.recorded_at;  -- Assign c.gap_count+1;c.gap_at:=r.recorded_at to the PL/pgSQL variable c.gap_count.
   end if;  -- End the conditional branch.
   c.observed:=r.recorded_at;  -- Assign r.recorded_at to the PL/pgSQL variable c.observed.
   receipt:=string_to_array(r.payload->>'receipt',',');  -- Assign string_to_array(r.payload->>'receipt',',') to the PL/pgSQL variable receipt.
   -- Test a.status in ('sent','unknown') and a.session=sess and a.id::text=receipt[1].
   if a.status in ('sent','unknown') and a.session=sess and a.id::text=receipt[1] then
     actual_value:=receipt[3]::int;  -- Assign receipt[3]::int to the PL/pgSQL variable actual_value.
     -- Assign case when receipt[2]='applied' and actual_value=a.requested and dist=a.requested then 'applied' to the PL/pgSQL variable outcome.
     outcome:=case when receipt[2]='applied' and actual_value=a.requested and dist=a.requested then 'applied'
       -- Supply when receipt[2]='refused' then 'refused' else 'unknown' end as part of SQL.
       when receipt[2]='refused' then 'refused' else 'unknown' end;
     -- Update public.igso_interventions; assign status=outcome,actual=actual_value,finished=t where id=a.id. This concerns intervention requests and receipts.
     update public.igso_interventions set status=outcome,actual=actual_value,finished=t where id=a.id;
     if outcome='applied' then  -- Test outcome='applied'.
       -- Assign t;c.restore:=case when a.kind='restore' then null else a.before_value end to the PL/pgSQL variable c.changed.
       c.changed:=t;c.restore:=case when a.kind='restore' then null else a.before_value end;
     end if;  -- End the conditional branch.
     if outcome<>'unknown' then a.id:=null;end if;  -- Test outcome<>'unknown'. On a match, a.id:=null.
   end if;  -- End the conditional branch.
   -- Update public.igso_control; assign session=c.session,observed=c.observed,distance=c.distance,verified=c.verified,. This concerns per-server control and model policy.
   update public.igso_control set session=c.session,observed=c.observed,distance=c.distance,verified=c.verified,
     -- Supply automatic=c.automatic,enabled=c.enabled,restore=c.restore,changed=c.changed,gap_count=c.gap_count,gap_at=c.gap_at where server_id… as part of SQL.
     automatic=c.automatic,enabled=c.enabled,restore=c.restore,changed=c.changed,gap_count=c.gap_count,gap_at=c.gap_at where server_id=target;
   -- Test f->>'state'='ready' and f->>'modelVersion'=coalesce(c.model->>'version','trend-1') and (f->>'threshold')::numeric=s.threshold/100.0.
   if f->>'state'='ready' and f->>'modelVersion'=coalesce(c.model->>'version','trend-1') and (f->>'threshold')::numeric=s.threshold/100.0 then
     if (f->>'elevated')::boolean then  -- Test (f->>'elevated')::boolean.
       -- Test not exists(select from public.igso_episodes where server_id=target and (closed is null or observed>t-interval '5 minutes')).
       if not exists(select from public.igso_episodes where server_id=target and (closed is null or observed>t-interval '5 minutes')) then
         -- Insert a record into public.igso_episodes using values (target,sess,r.recorded_at,f). This concerns slowdown alert episodes.
         insert into public.igso_episodes(server_id,session,observed,forecast) values(target,sess,r.recorded_at,f);
         episode:=true;  -- Assign true to the PL/pgSQL variable episode.
       end if;  -- End the conditional branch.
     else  -- Run this branch when the previous conditions failed.
       -- Update public.igso_episodes; assign closed=t where server_id=target and closed is null. This concerns slowdown alert episodes.
       update public.igso_episodes set closed=t where server_id=target and closed is null;
     end if;  -- End the conditional branch.
   end if;  -- End the conditional branch.
 end if;  -- End the conditional branch.
 -- Assign coalesce(recent and c.enabled and not s.manual_override and c.observed=r.recorded_at and c.session=sess to the PL/pgSQL variable eligible.
 eligible:=coalesce(recent and c.enabled and not s.manual_override and c.observed=r.recorded_at and c.session=sess
   -- Also require s.loader='Forge' and s.minecraft_version='1.20.1' and r.payload->>'platform'=s.loader and r.payload->>'minecraftVersion'=s.minecraft_version.
   and s.loader='Forge' and s.minecraft_version='1.20.1' and r.payload->>'platform'=s.loader and r.payload->>'minecraftVersion'=s.minecraft_version
   -- Also require c.distance between c.lo and c.hi and (c.changed is null or t>=c.changed+make_interval(secs=>c.cooldown)).
   and c.distance between c.lo and c.hi and (c.changed is null or t>=c.changed+make_interval(secs=>c.cooldown))
   -- Also require (c.cadence is null or c.cadence=s.sample_interval) and r.payload->>'cpu' is not null and r.payload->>'mspt' is not null,false).
   and (c.cadence is null or c.cadence=s.sample_interval) and r.payload->>'cpu' is not null and r.payload->>'mspt' is not null,false);
 if op='policy' then  -- Test op='policy'.
   -- Test (arg->>'automatic')::boolean and (not c.verified or c.model is null or not recent or not (arg->>'enabled')::boolean or s.manual_override).
   if (arg->>'automatic')::boolean and (not c.verified or c.model is null or not recent or not (arg->>'enabled')::boolean or s.manual_override) then
      -- Reject this case with the message “Verify reduction and restoration and promote an evaluated model first”.
      raise exception 'Verify reduction and restoration and promote an evaluated model first';
   end if;  -- End the conditional branch.
   -- Reject this case with the message “Reconnect a supported world”.
   if (arg->>'enabled')::boolean and (not recent or c.session is null or c.distance is null or c.session::text is distinct from arg->>'session') then raise exception 'Reconnect a supported world';end if;
   -- Update public.igso_control; assign cadence=(arg->>'cadence')::int,lo=(arg->>'lo')::int,hi=(arg->>'hi')::int,. This concerns per-server control and model policy.
   update public.igso_control set cadence=(arg->>'cadence')::int,lo=(arg->>'lo')::int,hi=(arg->>'hi')::int,
     -- Supply cooldown=(arg->>'cooldown')::int,automatic=(arg->>'automatic')::boolean,enabled=(arg->>'enabled')::boolean where server_id=target as part of SQL.
     cooldown=(arg->>'cooldown')::int,automatic=(arg->>'automatic')::boolean,enabled=(arg->>'enabled')::boolean where server_id=target;
 elsif op='candidate' then  -- Check op='candidate' if the earlier condition failed.
   -- Update public.igso_control; assign candidate=arg where server_id=target. This concerns per-server control and model policy.
   update public.igso_control set candidate=arg where server_id=target;
 elsif op='promote' then  -- Check op='promote' if the earlier condition failed.
   -- Reject this case with the message “Candidate changed”.
   if c.candidate is null or c.candidate->>'version' is distinct from arg->>'version' then raise exception 'Candidate changed';end if;
   -- Update public.igso_control; assign model=candidate,automatic=false where server_id=target. This concerns per-server control and model policy.
   update public.igso_control set model=candidate,automatic=false where server_id=target;
 elsif op='baseline' then  -- Check op='baseline' if the earlier condition failed.
   -- Update public.igso_control; assign model=null,automatic=false where server_id=target. This concerns per-server control and model policy.
   update public.igso_control set model=null,automatic=false where server_id=target;
 elsif op='approve' or op='reject' then  -- Check op='approve' or op='reject' if the earlier condition failed.
   -- Reject this case with the message “Proposal changed”.
   if a.id is null or a.id::text is distinct from arg->>'id' or a.status not in ('proposed','approved') then raise exception 'Proposal changed';end if;
   -- Reject this case with the message “Action blocked”.
   if op='approve' and (a.status<>'proposed' or not eligible or c.distance<>a.before_value or sess is distinct from a.session) then raise exception 'Action blocked';end if;
   -- Update public.igso_interventions; assign status=case when op='approve' then 'approved' else 'rejected' end,actor=actor_id,decided=t,expires=t+interval '10 seconds' where id=a.id.
   update public.igso_interventions set status=case when op='approve' then 'approved' else 'rejected' end,actor=actor_id,decided=t,expires=t+interval '10 seconds' where id=a.id;
 -- Check op not in ('reduce','restore','sample','view') then raise exception 'Invalid operation';en if the earlier condition failed.
 elsif op not in ('reduce','restore','sample','view') then raise exception 'Invalid operation';end if;
 if op in ('policy','promote','baseline') then  -- Test op in ('policy','promote','baseline').
   -- Update public.igso_interventions; assign status='cancelled',finished=t where id=a.id and status in ('approved','proposed').
   update public.igso_interventions set status='cancelled',finished=t where id=a.id and status in ('approved','proposed');
 end if;  -- End the conditional branch.
 -- Test op in ('reduce','restore') or (episode and eligible and c.restore is null and a.id is null and c.distance>c.lo).
 if op in ('reduce','restore') or (episode and eligible and c.restore is null and a.id is null and c.distance>c.lo) then
   -- Reject this case with the message “Action blocked”.
   if a.id is not null or not eligible or (op<>'sample' and arg->>'session' is distinct from sess::text) then raise exception 'Action blocked';end if;
   -- Assign episode and c.automatic and c.verified and c.model is not null and s.threshold=80 to the PL/pgSQL variable automatic_action.
   automatic_action:=episode and c.automatic and c.verified and c.model is not null and s.threshold=80;
   -- Assign case when op='restore' then 'restore' when automatic_action then 'auto' else 'reduce' end to the PL/pgSQL variable kind_name.
   kind_name:=case when op='restore' then 'restore' when automatic_action then 'auto' else 'reduce' end;
   -- Assign case when kind_name='restore' then c.restore else c.distance-1 end to the PL/pgSQL variable dest.
   dest:=case when kind_name='restore' then c.restore else c.distance-1 end;
   -- Reject this case with the message “Outside policy”.
   if dest is null or dest not between c.lo and c.hi or (kind_name='restore' and dest<>c.distance+1) or (kind_name<>'restore' and c.restore is not null) then raise exception 'Outside policy';end if;
   -- Insert a record into public.igso_interventions with the listed destination columns. This concerns intervention requests and receipts.
   insert into public.igso_interventions(server_id,session,kind,before_value,requested,status,actor,expires,decided,evidence)
     -- Supply the field values for the row being inserted.
     values(target,sess,kind_name,c.distance,dest,case when automatic_action then 'approved' else 'proposed' end,actor_id,
       -- Supply t+case when automatic_action then interval '10 seconds' else interval '2 minutes' end,case when automatic_action then t end as part of SQL.
       t+case when automatic_action then interval '10 seconds' else interval '2 minutes' end,case when automatic_action then t end,
       -- Continue SQL using jsonb_build_object with sample, r.sample_id, forecast, f, lo and 15 more.
       jsonb_build_object('sample',r.sample_id,'forecast',f,'lo',c.lo,'hi',c.hi,'cooldown',c.cooldown,'source',case when episode then 'episode' else 'owner' end)) returning * into a;
 end if;  -- End the conditional branch.
 if op='sample' then  -- Test op='sample'.
   -- Test a.id is not null and a.status='approved' and eligible and a.session=sess and a.before_value=c.distance and a.requested between c.lo and c.hi.
   if a.id is not null and a.status='approved' and eligible and a.session=sess and a.before_value=c.distance and a.requested between c.lo and c.hi
     -- Also require (a.evidence->>'source'<>'episode' or (f->>'state'='ready' and (f->>'elevated')::boolean)).
     and (a.evidence->>'source'<>'episode' or (f->>'state'='ready' and (f->>'elevated')::boolean))
     -- Also require (a.kind<>'auto' or (c.automatic and c.verified and c.model->>'version'=f->>'modelVersion' and s.threshold=80)) then.
     and (a.kind<>'auto' or (c.automatic and c.verified and c.model->>'version'=f->>'modelVersion' and s.threshold=80)) then
     -- Update public.igso_interventions; assign status='sent',sent=t where id=a.id. This concerns intervention requests and receipts.
     update public.igso_interventions set status='sent',sent=t where id=a.id;
     -- Assign concat_ws(',',sess,a.id,floor(extract(epoch from a.decided)*1000),floor(extract(epoch from a.expires)*1000), to the PL/pgSQL variable ticket.
     ticket:=concat_ws(',',sess,a.id,floor(extract(epoch from a.decided)*1000),floor(extract(epoch from a.expires)*1000),
        -- Continue SQL using floor, extract with a.before_value, a.requested, c.lo, c.hi, c.cooldown and 5 more.
        a.before_value,a.requested,c.lo,c.hi,c.cooldown,a.kind,floor(extract(epoch from until_time)*1000),'permit');
   end if;  -- End the conditional branch.
   -- Return from the function with jsonb_build_object('cadence',c.cadence,'ticket',ticket).
   return jsonb_build_object('cadence',c.cadence,'ticket',ticket);
 end if;  -- End the conditional branch.
 if op<>'view' then  -- Test op<>'view'.
   -- Insert a record into public.igso_audit using values (actor_id,'Control '||op,target::text||' '||coalesce(arg->>'version',a.id::text,'')).
   insert into public.igso_audit(owner_id,action,detail) values(actor_id,'Control '||op,target::text||' '||coalesce(arg->>'version',a.id::text,''));
 end if;  -- End the conditional branch.
 -- Read or compute * into c from public.igso_control where server_id=target. This concerns per-server control and model policy.
 select * into c from public.igso_control where server_id=target;
 -- Return from the function with jsonb_build_object('policy',to_jsonb(c),'fresh',recent,'eligible',eligible,'override',s.manual_override,.
 return jsonb_build_object('policy',to_jsonb(c),'fresh',recent,'eligible',eligible,'override',s.manual_override,
   -- Continue SQL using coalesce, jsonb_agg, from with actions, select, item, public.igso_interventions, where and 7 more.
   'actions',(select coalesce(jsonb_agg(item),'[]') from (select * from public.igso_interventions where server_id=target order by id desc limit 15) item),
   -- Continue SQL using coalesce, jsonb_agg, from with alerts, select, item, public.igso_episodes, where and 7 more.
   'alerts',(select coalesce(jsonb_agg(item),'[]') from (select * from public.igso_episodes where server_id=target order by observed desc limit 10) item));
end $$;  -- Finish the current PL/pgSQL block.
-- Withdraw all on function public.igso_control_step(uuid,uuid,text,text,jsonb) from public,anon,authenticated.
revoke all on function public.igso_control_step(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
-- Give execute on function public.igso_control_step(uuid,uuid,text,text,jsonb) to service_role.
grant execute on function public.igso_control_step(uuid,uuid,text,text,jsonb) to service_role;

-- Changes to the owner policy invalidate decisions that have not crossed the dispatch boundary.
create schema if not exists igso_internal;  -- Define the schema igso_internal.
revoke all on schema igso_internal from public,anon,authenticated;  -- Withdraw all on schema igso_internal from public,anon,authenticated.
-- Define the function igso_internal.pause_policy.
create function igso_internal.pause_policy() returns trigger language plpgsql security definer set search_path='' as $$
begin  -- Open the transaction or the body of this database block.
 -- Update public.igso_control; assign automatic=false,enabled=case when old.agent_key_hash is distinct from new.agent_key_hash or old.loader is distinct from new.loader or old.m….
 update public.igso_control set automatic=false,enabled=case when old.agent_key_hash is distinct from new.agent_key_hash or old.loader is distinct from new.loader or old.minecraft_version is distinct from new.minecraft_version then false else enabled end where server_id=new.id;
 -- Update public.igso_interventions; assign status='cancelled',finished=now() where server_id=new.id and status in ('approved','proposed').
 update public.igso_interventions set status='cancelled',finished=now() where server_id=new.id and status in ('approved','proposed');
 return new;  -- Return from the function with new.
end $$;  -- Finish the current PL/pgSQL block.
-- Withdraw all on function igso_internal.pause_policy() from public,anon,authenticated.
revoke all on function igso_internal.pause_policy() from public,anon,authenticated;
-- Define the trigger igso_pause_policy. This concerns registered servers and their owner settings.
create trigger igso_pause_policy after update on public.igso_servers for each row
-- Continue SQL using when, igso_internal.pause_policy with old.agent_key_hash, is, distinct, from, new.agent_key_hash and 10 more.
when (old.agent_key_hash is distinct from new.agent_key_hash or old.manual_override is distinct from new.manual_override or old.threshold is distinct from new.threshold or old.minecraft_version is distinct from new.minecraft_version or old.loader is distinct from new.loader) execute function igso_internal.pause_policy();

-- Predictions are stored on the sample. Their lifetime matches the sample's lifetime.
-- Define the index igso_telemetry_expiry. Index public.igso_telemetry for this access pattern. This concerns timestamped server readings.
create index if not exists igso_telemetry_expiry on public.igso_telemetry(recorded_at);
-- Define the function igso_internal.expire_records.
create function igso_internal.expire_records() returns void language plpgsql set search_path='' as $$
begin  -- Open the transaction or the body of this database block.
 -- Delete matching rows from public.igso_telemetry where id in (select id from public.igso_telemetry where recorded_at<now()-interval '30 days' order by recorded_at limit 20000).
 delete from public.igso_telemetry where id in (select id from public.igso_telemetry where recorded_at<now()-interval '30 days' order by recorded_at limit 20000);
 -- Delete matching rows from public.igso_episodes where observed<now()-interval '30 days'. This concerns slowdown alert episodes.
 delete from public.igso_episodes where observed<now()-interval '30 days';
 -- Delete matching rows from public.igso_risk_warnings where observed_at<now()-interval '30 days'. This concerns pending or recorded risk warnings.
 delete from public.igso_risk_warnings where observed_at<now()-interval '30 days';
 -- Delete matching rows from public.igso_crash_reports where occurred_at<now()-interval '30 days'. This concerns structured crash incident records.
 delete from public.igso_crash_reports where occurred_at<now()-interval '30 days';
 -- Delete matching rows from public.igso_live_maps where observed_at<now()-interval '5 minutes'. This concerns private latest-map snapshots.
 delete from public.igso_live_maps where observed_at<now()-interval '5 minutes';
 -- Delete matching rows from public.igso_audit where recorded_at<now()-interval '90 days'. This concerns account audit history.
 delete from public.igso_audit where recorded_at<now()-interval '90 days';
 -- Delete matching rows from public.igso_interventions where created<now()-interval '90 days'. This concerns intervention requests and receipts.
 delete from public.igso_interventions where created<now()-interval '90 days';
end $$;  -- Finish the current PL/pgSQL block.
-- Withdraw all on function igso_internal.expire_records() from public,anon,authenticated.
revoke all on function igso_internal.expire_records() from public,anon,authenticated;

create extension if not exists pg_cron;  -- Define the extension pg_cron.
-- Read or compute cron.schedule('igso-record-retention','* /10 * * * *','select igso_internal.expire_records()').
select cron.schedule('igso-record-retention','*/10 * * * *','select igso_internal.expire_records()');
do $test$  -- Run an anonymous database block.
-- Assign gen_random_uuid(); s uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); id1 uuid to the PL/pgSQL variable declare o uuid.
declare o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); id1 uuid;
 k text:=repeat('0',64); r jsonb; obs timestamptz;  -- Assign repeat('0',64); r jsonb; obs timestamptz to the PL/pgSQL variable k text.
 -- Assign '{"slowdown":{"modelVersion":"trend-1","state":"ready","elevated":true,"threshold":0.8,"score":0.9}}' to the PL/pgSQL variable risk jsonb.
 risk jsonb:='{"slowdown":{"modelVersion":"trend-1","state":"ready","elevated":true,"threshold":0.8,"score":0.9}}';
 -- Assign '{"platform":"Forge","minecraftVersion":"1.20.1","cpu":12,"mspt":8,"distance":8}' to the PL/pgSQL variable payload jsonb.
 payload jsonb:='{"platform":"Forge","minecraftVersion":"1.20.1","cpu":12,"mspt":8,"distance":8}';
 args jsonb; act jsonb; value int; denied boolean:=false;  -- Declare args as a local jsonb variable.
begin  -- Open the transaction or the body of this database block.
 insert into auth.users(id) values(o);  -- Insert a record into auth.users using values (o).
 -- Insert a record into public.igso_servers using values (s,o,'Temporary control check','Forge','1.20.1',k,false).
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash,manual_override) values(s,o,'Temporary control check','Forge','1.20.1',k,false);
 -- Reject this case with the message “Direct access”.
 if has_table_privilege('authenticated','public.igso_control','select') or has_function_privilege('anon','public.igso_control_step(uuid,uuid,text,text,jsonb)','execute') then raise exception 'Direct access';end if;
 -- Assign true;end to the PL/pgSQL variable begin perform public.igso_control_step(s,gen_random_uuid(),null,'view','{}');excepti….
 begin perform public.igso_control_step(s,gen_random_uuid(),null,'view','{}');exception when others then denied:=true;end;
 if not denied then raise exception 'Owner gate';end if;  -- Reject this case with the message “Owner gate”.
 -- Assign jsonb_build_object('session',sess,'enabled',true,'automatic',false,'lo',4,'hi',10,'cadence',1,'cooldown',300) to the PL/pgSQL variable args.
 args:=jsonb_build_object('session',sess,'enabled',true,'automatic',false,'lo',4,'hi',10,'cadence',1,'cooldown',300);
 -- Assign payload||jsonb_build_object('worldSession',sess) to the PL/pgSQL variable payload.
 payload:=payload||jsonb_build_object('worldSession',sess);
 for i in 1..5 loop  -- Supply for i in 1..5 loop as part of SQL.
   id1:=gen_random_uuid();obs:=clock_timestamp();  -- Assign gen_random_uuid();obs:=clock_timestamp() to the PL/pgSQL variable id1.
   perform public.igso_deliver_sample(s,k,id1,obs,1,payload);  -- Execute public.igso_deliver_sample for its effect, without keeping a result set.
   perform public.igso_save_risk(s,id1,risk,null,false);  -- Execute public.igso_save_risk for its effect, without keeping a result set.
   -- Assign public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1)) to the PL/pgSQL variable r.
   r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
   if i=1 then  -- Test i=1.
     perform public.igso_control_step(s,o,null,'policy',args);  -- Execute public.igso_control_step for its effect, without keeping a result set.
     -- Assign public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0 to the PL/pgSQL variable r.
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     if act->>'status' is distinct from 'proposed' then raise exception 'Proposal';end if;  -- Reject this case with the message “Proposal”.
     r:=public.igso_control_step(s,o,null,'reject',act);  -- Assign public.igso_control_step(s,o,null,'reject',act) to the PL/pgSQL variable r.
     if r#>>'{actions,0,status}' is distinct from 'rejected' then raise exception 'Reject';end if;  -- Reject this case with the message “Reject”.
     -- Assign public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0 to the PL/pgSQL variable r.
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     perform public.igso_control_step(s,o,null,'approve',act);  -- Execute public.igso_control_step for its effect, without keeping a result set.
     -- Update public.igso_servers; assign manual_override=true where id=s. This concerns registered servers and their owner settings.
     update public.igso_servers set manual_override=true where id=s;
     r:=public.igso_control_step(s,o,null,'view','{}');  -- Assign public.igso_control_step(s,o,null,'view','{}') to the PL/pgSQL variable r.
     if r#>>'{actions,0,status}' is distinct from 'cancelled' then raise exception 'Pause';end if;  -- Reject this case with the message “Pause”.
     -- Update public.igso_servers; assign manual_override=false where id=s. This concerns registered servers and their owner settings.
     update public.igso_servers set manual_override=false where id=s;
     -- Assign public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0 to the PL/pgSQL variable r.
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     perform public.igso_control_step(s,o,null,'approve',act);  -- Execute public.igso_control_step for its effect, without keeping a result set.
   elsif i in (2,4) then  -- Check i in (2,4) if the earlier condition failed.
     -- Reject this case with the message “Permit”.
     if r->>'ticket' is null or split_part(r->>'ticket',',',2)<>act->>'id' then raise exception 'Permit';end if;
     -- Assign public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1)) to the PL/pgSQL variable r.
     r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
     if r->>'ticket' is not null then raise exception 'Duplicate dispatch';end if;  -- Reject this case with the message “Duplicate dispatch”.
     value:=case when i=2 then 7 else 8 end;  -- Assign case when i=2 then 7 else 8 end to the PL/pgSQL variable value.
     -- Assign payload||jsonb_build_object('distance',value,'receipt',(act->>'id')||',applied,'||value) to the PL/pgSQL variable payload.
     payload:=payload||jsonb_build_object('distance',value,'receipt',(act->>'id')||',applied,'||value);
   else  -- Run this branch when the previous conditions failed.
     r:=public.igso_control_step(s,o,null,'view','{}');  -- Assign public.igso_control_step(s,o,null,'view','{}') to the PL/pgSQL variable r.
     -- Reject this case with the message “Receipt or cooldown”.
     if r#>>'{actions,0,status}' is distinct from 'applied' or (r->>'eligible')::boolean then raise exception 'Receipt or cooldown';end if;
     if i=3 then  -- Test i=3.
       -- Update public.igso_control; assign changed=now()-interval '6 minutes' where server_id=s. This concerns per-server control and model policy.
       update public.igso_control set changed=now()-interval '6 minutes' where server_id=s;
       -- Assign public.igso_control_step(s,o,null,'restore',args);act:=r->'actions'->0 to the PL/pgSQL variable r.
       r:=public.igso_control_step(s,o,null,'restore',args);act:=r->'actions'->0;
       perform public.igso_control_step(s,o,null,'approve',act);  -- Execute public.igso_control_step for its effect, without keeping a result set.
     end if;  -- End the conditional branch.
   end if;  -- End the conditional branch.
 end loop;  -- End the database loop.
 -- Reject this case with the message “Episode deduplication”.
 if (select count(*) from public.igso_episodes where server_id=s)<>1 then raise exception 'Episode deduplication';end if;
 -- Reject this case with the message “Restore”.
 if exists(select from public.igso_control where server_id=s and restore is not null) then raise exception 'Restore';end if;
 -- Update public.igso_telemetry; assign recorded_at=now()-interval '31 days' where sample_id=id1 and server_id=s. This concerns timestamped server readings.
 update public.igso_telemetry set recorded_at=now()-interval '31 days' where sample_id=id1 and server_id=s;
 -- Update public.igso_interventions; assign created=now()-interval '91 days' where server_id=s and status='rejected'. This concerns intervention requests and receipts.
 update public.igso_interventions set created=now()-interval '91 days' where server_id=s and status='rejected';
 perform igso_internal.expire_records();  -- Execute igso_internal.expire_records for its effect, without keeping a result set.
 -- Test (select count(*) from public.igso_telemetry where server_id=s)<>4 or exists(select from public.igso_interventions where server_id=s and status='rej….
 if (select count(*) from public.igso_telemetry where server_id=s)<>4 or exists(select from public.igso_interventions where server_id=s and status='rejected')
 -- Reject this case with the message “Retention”.
 or (select count(*) from public.igso_interventions where server_id=s and status='applied')<>2 then raise exception 'Retention';end if;
 -- Roll back this subtransaction including every change made by the expiry routine.
 raise exception using errcode='ZX001';  -- Raise the database diagnostic exception using errcode='ZX001'.
exception when sqlstate 'ZX001' then null;  -- Supply exception when sqlstate 'ZX001' then null as part of SQL.
end $test$;  -- Finish the current PL/pgSQL block.
