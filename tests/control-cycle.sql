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
