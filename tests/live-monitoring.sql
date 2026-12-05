-- Roll back every fixture after verifying the same routines used by the hosted API.
begin;
do $test$
declare o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 t timestamptz:=clock_timestamp()-interval '3 seconds'; key_hash text:=repeat('0',64); job jsonb; history jsonb;
 risk jsonb:='{"state":"ready","score":0.92,"threshold":0.8,"elevated":true}';
 m jsonb:='{"players":[],"addons":{"xaerominimap":"26.6.2"}}';
 sample jsonb:='{"platform":"Fabric","players":2,"cpu":10,"memory":30,"tps":20,"mspt":8,"entities":5}';
begin
 insert into auth.users(id) values(o);
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash) values(s,o,'Temporary verification','Fabric','26.3',key_hash);
 if has_table_privilege('authenticated','public.igso_live_maps','SELECT') or has_table_privilege('anon','public.igso_crash_reports','SELECT')
 or has_function_privilege('authenticated','public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean)','EXECUTE') then raise exception 'Private monitoring is accessible directly'; end if;
 perform public.igso_deliver_sample(s,key_hash,a,t,1,sample);
 job:=public.igso_save_risk(s,a,risk,m,true);
 if job->>'id' is null then raise exception 'Expected a warning job'; end if;
 if public.igso_save_risk(s,a,risk,m,true) is not null then raise exception 'Claimed a duplicate email'; end if;
 perform public.igso_deliver_sample(s,key_hash,b,t+interval '1 second',1,sample);
 perform public.igso_save_risk(s,b,risk,'{"players":[]}'::jsonb,true);
 if (select count(*) from public.igso_risk_warnings where server_id=s) <> 1 then raise exception 'Repeated emails for one episode'; end if;
 if exists(select 1 from public.igso_telemetry where server_id=s and payload ? 'playerMap') then raise exception 'Historical location'; end if;
 perform public.igso_record_crash(s,repeat('a',64),t+interval '2 seconds','{"category":"server_tick","exceptions":["java.lang.IllegalStateException"],"frames":[]}'::jsonb);
 perform public.igso_record_crash(s,repeat('a',64),t+interval '2 seconds','{}');
 history:=public.igso_crash_history(s);
 if jsonb_array_length(history)<>1 or history->0->>'warnings'<>'2' or history->0->>'scored'<>'2' then raise exception 'Crash evidence mismatch'; end if;
 if (select count(*) from public.igso_incidents where server_id=s)<>1 then raise exception 'Duplicate incident label'; end if;
end $test$;
rollback;
