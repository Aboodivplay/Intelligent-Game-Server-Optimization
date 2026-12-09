do $check$
declare
 o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid();
 k text:=repeat('f',64); id1 uuid; p jsonb; f jsonb; r jsonb; arg jsonb;
 model jsonb:='{"version":"fixture"}'; denied boolean:=false;
begin
 insert into auth.users(id) values(o);
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash,manual_override)
   values(s,o,'Temporary automated check','Forge','1.20.1',k,false);
 arg:=jsonb_build_object('session',sess,'enabled',true,'automatic',true,'lo',4,'hi',10,'cooldown',300,'cadence',1);
 begin perform public.igso_control_step(s,o,null,'policy',arg);exception when others then denied:=true;end;
 if not denied then raise exception 'Premature automation';end if;
 perform public.igso_control_step(s,o,null,'candidate',model);
 r:=public.igso_control_step(s,o,null,'promote',model);
 if r#>'{policy,model}' is distinct from model then raise exception 'Promotion';end if;
 p:=jsonb_build_object('worldSession',sess,'distance',8,'verified',true,'cpu',20,'mspt',18,'platform','Forge','minecraftVersion','1.20.1');
 for i in 1..3 loop
   id1:=gen_random_uuid();
   f:=jsonb_build_object('slowdown',jsonb_build_object('modelVersion','fixture','threshold',0.8,'elevated',i>=2,'state','ready'));
   if i=3 then p:=p||jsonb_build_object('worldSession',gen_random_uuid());end if;
   perform public.igso_deliver_sample(s,k,id1,clock_timestamp(),1,p);
   perform public.igso_save_risk(s,id1,f,null,false);
   r:=public.igso_control_step(s,null,k,'sample',jsonb_build_object('sample',id1));
   if i=1 then perform public.igso_control_step(s,o,null,'policy',arg);end if;
   if i=2 and split_part(r->>'ticket',',',10) is distinct from 'auto' then raise exception 'Auto permit';end if;
 end loop;
 r:=public.igso_control_step(s,o,null,'baseline','{}');
 if (r#>>'{policy,automatic}')::boolean or (r#>>'{policy,enabled}')::boolean or r#>>'{policy,model}' is not null
   or r#>>'{actions,0,status}' is distinct from 'unconfirmed' then raise exception 'Session reset';end if;
 raise exception using errcode='ZX001';
exception when sqlstate 'ZX001' then null;
end $check$;
