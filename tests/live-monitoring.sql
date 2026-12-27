-- Roll back every fixture after verifying the same routines used by the hosted API.
begin;  -- Starts the database transaction or procedural block for live monitoring.
do $test$  -- Starts a temporary SQL routine for the checks below.
-- Stores the result of gen_random_uuid(); s uuid in declare o uuid.
declare o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 -- Stores the result of clock_timestamp()-interval '3 seconds'; key_hash text in t timestamptz.
 t timestamptz:=clock_timestamp()-interval '3 seconds'; key_hash text:=repeat('0',64); job jsonb; history jsonb;
 -- Stores the result of '{"state":"ready","score":0.92,"threshold":0.8,"elevated":true}'; in risk jsonb.
 risk jsonb:='{"state":"ready","score":0.92,"threshold":0.8,"elevated":true}';
 -- Stores the result of '{"players":[],"addons":{"xaerominimap":"26.6.2"}}'; in m jsonb.
 m jsonb:='{"players":[],"addons":{"xaerominimap":"26.6.2"}}';
 -- Stores the result of '{"platform":"Fabric","players":2,"cpu":10,"memory":30,"tps":20,"mspt":8,"entities":5}'; in sample jsonb.
 sample jsonb:='{"platform":"Fabric","players":2,"cpu":10,"memory":30,"tps":20,"mspt":8,"entities":5}';
begin  -- Starts the database transaction or procedural block for live monitoring.
 insert into auth.users(id) values(o);  -- Inserts a row into auth.users in live monitoring.
 -- Inserts a row into public.igso_servers in live monitoring.
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash) values(s,o,'Temporary verification','Fabric','26.3',key_hash);
 -- Checks the SQL condition has_table_privilege('au.
 if has_table_privilege('authenticated','public.igso_live_maps','SELECT') or has_table_privilege('anon','public.igso_crash_reports','SELECT')
 -- Reject this case with the message “Private monitoring is accessible directly”.
 or has_function_privilege('authenticated','public.igso_save_risk(uuid,uuid,jsonb,jsonb,boolean)','EXECUTE') then raise exception 'Private monitoring is accessible directly'; end if;
 perform public.igso_deliver_sample(s,key_hash,a,t,1,sample);  -- Execute public.igso_deliver_sample for its effect, without keeping a result set.
 job:=public.igso_save_risk(s,a,risk,m,true);  -- Stores the result of public.igso_save_risk(s,a,risk,m,true); in job.
 if job->>'id' is null then raise exception 'Expected a warning job'; end if;  -- Reject this case with the message “Expected a warning job”.
 -- Reject this case with the message “Claimed a duplicate email”.
 if public.igso_save_risk(s,a,risk,m,true) is not null then raise exception 'Claimed a duplicate email'; end if;
 -- Execute public.igso_deliver_sample for its effect, without keeping a result set.
 perform public.igso_deliver_sample(s,key_hash,b,t+interval '1 second',1,sample);
 -- Execute public.igso_save_risk for its effect, without keeping a result set.
 perform public.igso_save_risk(s,b,risk,'{"players":[]}'::jsonb,true);
 -- Reject this case with the message “Repeated emails for one episode”.
 if (select count(*) from public.igso_risk_warnings where server_id=s) <> 1 then raise exception 'Repeated emails for one episode'; end if;
 -- Reject this case with the message “Historical location”.
 if exists(select 1 from public.igso_telemetry where server_id=s and payload ? 'playerMap') then raise exception 'Historical location'; end if;
 -- Execute public.igso_record_crash for its effect, without keeping a result set.
 perform public.igso_record_crash(s,repeat('a',64),t+interval '2 seconds','{"category":"server_tick","exceptions":["java.lang.IllegalStateException"],"frames":[]}'::jsonb);
 -- Execute public.igso_record_crash for its effect, without keeping a result set.
 perform public.igso_record_crash(s,repeat('a',64),t+interval '2 seconds','{}');
 history:=public.igso_crash_history(s);  -- Stores the result of public.igso_crash_history(s); in history.
 -- Reject this case with the message “Crash evidence mismatch”.
 if jsonb_array_length(history)<>1 or history->0->>'warnings'<>'2' or history->0->>'scored'<>'2' then raise exception 'Crash evidence mismatch'; end if;
 -- Reject this case with the message “Duplicate incident label”.
 if (select count(*) from public.igso_incidents where server_id=s)<>1 then raise exception 'Duplicate incident label'; end if;
end $test$;  -- Ends the current SQL block in live monitoring.
rollback;  -- Undo the test changes so the fixture leaves no records.
