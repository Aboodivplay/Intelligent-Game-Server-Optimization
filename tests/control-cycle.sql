do $test$  -- Starts a temporary SQL routine for the checks below.
-- Stores the result of gen_random_uuid(); s uuid in declare o uuid.
declare o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); id1 uuid;
 k text:=repeat('0',64); r jsonb; obs timestamptz;  -- Stores the result of repeat('0',64); r jsonb; obs timestamptz; in k text.
 -- Stores the result of '{"slowdown":{"modelVersion":"trend-1","state":"ready","elevated":true,"threshold":0.8,"sc… in risk jsonb.
 risk jsonb:='{"slowdown":{"modelVersion":"trend-1","state":"ready","elevated":true,"threshold":0.8,"score":0.9}}';
 -- Stores the result of '{"platform":"Forge","minecraftVersion":"1.20.1","cpu":12,"mspt":8,"distance":8}'; in payload jsonb.
 payload jsonb:='{"platform":"Forge","minecraftVersion":"1.20.1","cpu":12,"mspt":8,"distance":8}';
 args jsonb; act jsonb; value int; denied boolean:=false;  -- Declare args as a local jsonb variable.
begin  -- Starts the database transaction or procedural block for control cycle.
 insert into auth.users(id) values(o);  -- Inserts a row into auth.users in control cycle.
 -- Inserts a row into public.igso_servers in control cycle.
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash,manual_override) values(s,o,'Temporary control check','Forge','1.20.1',k,false);
 -- Reject this case with the message “Direct access”.
 if has_table_privilege('authenticated','public.igso_control','select') or has_function_privilege('anon','public.igso_control_step(uuid,uuid,text,text,jsonb)','execute') then raise exception 'Direct access';end if;
 -- Starts the database transaction or procedural block for control cycle.
 begin perform public.igso_control_step(s,gen_random_uuid(),null,'view','{}');exception when others then denied:=true;end;
 if not denied then raise exception 'Owner gate';end if;  -- Reject this case with the message “Owner gate”.
 -- Stores the result of jsonb_build_object('session',sess,'enabled',true,'automatic',false,'lo',4,'hi',10,'cadence… in args.
 args:=jsonb_build_object('session',sess,'enabled',true,'automatic',false,'lo',4,'hi',10,'cadence',1,'cooldown',300);
 payload:=payload||jsonb_build_object('worldSession',sess);  -- Stores the result of payload||jsonb_build_object('worldSession',sess); in payload.
 for i in 1..5 loop  -- Repeats the block for i in 1..5 loop.
   id1:=gen_random_uuid();obs:=clock_timestamp();  -- Stores the result of gen_random_uuid();obs in id1.
   perform public.igso_deliver_sample(s,k,id1,obs,1,payload);  -- Execute public.igso_deliver_sample for its effect, without keeping a result set.
   perform public.igso_save_risk(s,id1,risk,null,false);  -- Execute public.igso_save_risk for its effect, without keeping a result set.
   -- Stores the result of public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1)); in r.
   r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
   if i=1 then  -- Checks the SQL condition i=1.
     perform public.igso_control_step(s,o,null,'policy',args);  -- Execute public.igso_control_step for its effect, without keeping a result set.
     -- Stores the result of public.igso_control_step(s,o,null,'reduce',args);act in r.
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     if act->>'status' is distinct from 'proposed' then raise exception 'Proposal';end if;  -- Reject this case with the message “Proposal”.
     r:=public.igso_control_step(s,o,null,'reject',act);  -- Stores the result of public.igso_control_step(s,o,null,'reject',act); in r.
     if r#>>'{actions,0,status}' is distinct from 'rejected' then raise exception 'Reject';end if;  -- Reject this case with the message “Reject”.
     -- Stores the result of public.igso_control_step(s,o,null,'reduce',args);act in r.
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     perform public.igso_control_step(s,o,null,'approve',act);  -- Execute public.igso_control_step for its effect, without keeping a result set.
     update public.igso_servers set manual_override=true where id=s;  -- Updates matching rows in public.igso_servers in control cycle.
     r:=public.igso_control_step(s,o,null,'view','{}');  -- Stores the result of public.igso_control_step(s,o,null,'view','{}'); in r.
     if r#>>'{actions,0,status}' is distinct from 'cancelled' then raise exception 'Pause';end if;  -- Reject this case with the message “Pause”.
     update public.igso_servers set manual_override=false where id=s;  -- Updates matching rows in public.igso_servers in control cycle.
     -- Stores the result of public.igso_control_step(s,o,null,'reduce',args);act in r.
     r:=public.igso_control_step(s,o,null,'reduce',args);act:=r->'actions'->0;
     perform public.igso_control_step(s,o,null,'approve',act);  -- Execute public.igso_control_step for its effect, without keeping a result set.
   elsif i in (2,4) then  -- Check i in (2,4) if the earlier condition failed.
     -- Reject this case with the message “Permit”.
     if r->>'ticket' is null or split_part(r->>'ticket',',',2)<>act->>'id' then raise exception 'Permit';end if;
     -- Stores the result of public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1)); in r.
     r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
     if r->>'ticket' is not null then raise exception 'Duplicate dispatch';end if;  -- Reject this case with the message “Duplicate dispatch”.
     value:=case when i=2 then 7 else 8 end;  -- Stores the result of case when i=2 then 7 else 8 end; in value.
     -- Stores the result of payload||jsonb_build_object('distance',value,'receipt',(act->>'id')||',applied,'||value); in payload.
     payload:=payload||jsonb_build_object('distance',value,'receipt',(act->>'id')||',applied,'||value);
   else  -- Run this branch when the previous conditions failed.
     r:=public.igso_control_step(s,o,null,'view','{}');  -- Stores the result of public.igso_control_step(s,o,null,'view','{}'); in r.
     -- Reject this case with the message “Receipt or cooldown”.
     if r#>>'{actions,0,status}' is distinct from 'applied' or (r->>'eligible')::boolean then raise exception 'Receipt or cooldown';end if;
     if i=3 then  -- Checks the SQL condition i=3.
       -- Updates matching rows in public.igso_control in control cycle.
       update public.igso_control set changed=now()-interval '6 minutes' where server_id=s;
       -- Stores the result of public.igso_control_step(s,o,null,'restore',args);act in r.
       r:=public.igso_control_step(s,o,null,'restore',args);act:=r->'actions'->0;
       perform public.igso_control_step(s,o,null,'approve',act);  -- Execute public.igso_control_step for its effect, without keeping a result set.
     end if;  -- Ends the current SQL block in control cycle.
   end if;  -- Ends the current SQL block in control cycle.
 end loop;  -- Ends the current SQL block in control cycle.
 -- Reject this case with the message “Episode deduplication”.
 if (select count(*) from public.igso_episodes where server_id=s)<>1 then raise exception 'Episode deduplication';end if;
 -- Reject this case with the message “Restore”.
 if exists(select from public.igso_control where server_id=s and restore is not null) then raise exception 'Restore';end if;
 -- Updates matching rows in public.igso_telemetry in control cycle.
 update public.igso_telemetry set recorded_at=now()-interval '31 days' where sample_id=id1 and server_id=s;
 -- Updates matching rows in public.igso_interventions in control cycle.
 update public.igso_interventions set created=now()-interval '91 days' where server_id=s and status='rejected';
 perform igso_internal.expire_records();  -- Execute igso_internal.expire_records for its effect, without keeping a result set.
 -- Reads the requested values from public.igso_telemetry in control cycle.
 if (select count(*) from public.igso_telemetry where server_id=s)<>4 or exists(select from public.igso_interventions where server_id=s and status='rejected')
 -- Reject this case with the message “Retention”.
 or (select count(*) from public.igso_interventions where server_id=s and status='applied')<>2 then raise exception 'Retention';end if;
 -- Roll back this subtransaction including every change made by the expiry routine.
 raise exception using errcode='ZX001';  -- Rejects the operation or fails the test when the condition occurs. using errcode='ZX001.
exception when sqlstate 'ZX001' then null;  -- Handles the expected database error so the test can check the rejected operation.
end $test$;  -- Ends the current SQL block in control cycle.
