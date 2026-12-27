do $check$  -- Starts a temporary SQL routine for the checks below.
declare  -- Declares local variables used in the SQL block.
 o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid();  -- Stores the result of gen_random_uuid(); s uuid in o uuid.
 -- Stores the result of repeat('f',64); id1 uuid; p jsonb; f jsonb; r jsonb; arg jsonb; in k text.
 k text:=repeat('f',64); id1 uuid; p jsonb; f jsonb; r jsonb; arg jsonb;
 model jsonb:='{"version":"fixture"}'; denied boolean:=false;  -- Stores the result of '{"version":"fixture"}'; denied boolean in model jsonb.
begin  -- Starts the database transaction or procedural block for automatic policy.
 insert into auth.users(id) values(o);  -- Inserts a row into auth.users in automatic policy.
 -- Inserts a row into public.igso_servers in automatic policy.
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash,manual_override)
   values(s,o,'Temporary automated check','Forge','1.20.1',k,false);  -- Supply the field values for the row being inserted.
 -- Stores the result of jsonb_build_object('session',sess,'enabled',true,'automatic',true,'lo',4,'hi',10,'cooldown… in arg.
 arg:=jsonb_build_object('session',sess,'enabled',true,'automatic',true,'lo',4,'hi',10,'cooldown',300,'cadence',1);
 -- Starts the database transaction or procedural block for automatic policy.
 begin perform public.igso_control_step(s,o,null,'policy',arg);exception when others then denied:=true;end;
 if not denied then raise exception 'Premature automation';end if;  -- Reject this case with the message “Premature automation”.
 perform public.igso_control_step(s,o,null,'candidate',model);  -- Execute public.igso_control_step for its effect, without keeping a result set.
 r:=public.igso_control_step(s,o,null,'promote',model);  -- Stores the result of public.igso_control_step(s,o,null,'promote',model); in r.
 if r#>'{policy,model}' is distinct from model then raise exception 'Promotion';end if;  -- Reject this case with the message “Promotion”.
 -- Stores the result of jsonb_build_object('worldSession',sess,'distance',8,'verified',true,'cpu',20,'mspt',18,'pl… in p.
 p:=jsonb_build_object('worldSession',sess,'distance',8,'verified',true,'cpu',20,'mspt',18,'platform','Forge','minecraftVersion','1.20.1');
 for i in 1..3 loop  -- Repeats the block for i in 1..3 loop.
   id1:=gen_random_uuid();  -- Stores the result of gen_random_uuid(); in id1.
   -- Stores the result of jsonb_build_object('slowdown',jsonb_build_object('modelVersion','fixture','threshold',0.8,… in f.
   f:=jsonb_build_object('slowdown',jsonb_build_object('modelVersion','fixture','threshold',0.8,'elevated',i>=2,'state','ready'));
   -- Stores the result of p||jsonb_build_object('worldSession',gen_random_uuid());end if; in if i=3 then p.
   if i=3 then p:=p||jsonb_build_object('worldSession',gen_random_uuid());end if;
   -- Execute public.igso_deliver_sample for its effect, without keeping a result set.
   perform public.igso_deliver_sample(s,k,id1,clock_timestamp(),1,p);
   perform public.igso_save_risk(s,id1,f,null,false);  -- Execute public.igso_save_risk for its effect, without keeping a result set.
   -- Stores the result of public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1)); in r.
   r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
   -- Runs the database operation public.igso_control_step in automatic policy.
   if i=1 then perform public.igso_control_step(s,o,null,'policy',arg);end if;
   -- Reject this case with the message “Auto permit”.
   if i=2 and split_part(r->>'ticket',',',10) is distinct from 'auto' then raise exception 'Auto permit';end if;
 end loop;  -- Ends the current SQL block in automatic policy.
 r:=public.igso_control_step(s,o,null,'baseline','{}');  -- Stores the result of public.igso_control_step(s,o,null,'baseline','{}'); in r.
 -- Checks the SQL condition (r#>>'{policy,automatic}')::boolean or (r#>>'{policy,enabled}')::boolean or r#>>'{policy,model}' is not null.
 if (r#>>'{policy,automatic}')::boolean or (r#>>'{policy,enabled}')::boolean or r#>>'{policy,model}' is not null
   -- Reject this case with the message “Session reset”.
   or r#>>'{actions,0,status}' is distinct from 'unconfirmed' then raise exception 'Session reset';end if;
 raise exception using errcode='ZX001';  -- Rejects the operation or fails the test when the condition occurs. using errcode='ZX001.
exception when sqlstate 'ZX001' then null;  -- Handles the expected database error so the test can check the rejected operation.
end $check$;  -- Ends the current SQL block in automatic policy.
