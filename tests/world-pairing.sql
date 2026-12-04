-- All users, claims, servers and readings in this check exist only in this transaction.
begin;
do $test$
declare
  owner_id_test uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  ticket jsonb;
  id1 uuid;
  id2 uuid;
  code1 text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  code2 text := reverse(code1);
  key1 text := repeat('a',32) || replace(gen_random_uuid()::text,'-','');
  key2 text := reverse(key1);
  deadline timestamptz := now()+interval '9 minutes';
begin
  insert into auth.users(id) values(owner_id_test),(other_user);
  if has_table_privilege('authenticated','public.igso_world_pairings','SELECT')
     or has_function_privilege('anon','public.igso_pair_finish(text,text,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.igso_pair_claim(uuid,text,timestamptz,text,uuid)','EXECUTE')
     then raise exception 'Browser accounts can access private pairing data'; end if;
  execute 'set local role service_role';
  if public.igso_pair_finish(code1,key1,'Fabric','26.3') is not null then raise exception 'Unclaimed world connected'; end if;
  ticket := public.igso_pair_claim(owner_id_test,code1,deadline,'Test world',null);
  if ticket->>'state' is distinct from 'pending' or ticket->>'id' is null then raise exception 'Missing pending ticket'; end if;
  if public.igso_pair_claim(owner_id_test,code1,deadline,'Test world',null) is distinct from ticket then raise exception 'Duplicate submission changed ticket'; end if;
  if exists(select from public.igso_servers where owner_id=owner_id_test) then raise exception 'Created server before world proof'; end if;
  if public.igso_pair_claim(other_user,code1,deadline,'Test world',null)->>'state' is distinct from 'unavailable' then raise exception 'Code claimed twice'; end if;
  id1 := public.igso_pair_finish(code1,key1,'Fabric','26.3');
  if id1 is null or public.igso_pair_finish(code1,key1,'Fabric','26.3') is distinct from id1 then raise exception 'Lost response could not be recovered'; end if;
  if (select count(*) from public.igso_audit where owner_id=owner_id_test and action='World paired') <> 1 then raise exception 'Duplicate pairing audit'; end if;
  if public.igso_pair_claim(other_user,code2,deadline,'',id1)->>'state' is distinct from 'unavailable' then raise exception 'Another account could relink this server'; end if;
  if public.igso_pair_claim(owner_id_test,code2,now()-interval '1 minute','',id1)->>'state' is distinct from 'expired' then raise exception 'Expired approval was accepted'; end if;
  ticket := public.igso_pair_claim(owner_id_test,code2,deadline,'',id1);
  if ticket->>'state' is distinct from 'pending' then raise exception 'Owner could not relink'; end if;
  id2 := public.igso_pair_finish(code2,key2,'Forge','1.20.1');
  if id2 is distinct from id1 or not exists(select from public.igso_servers where id=id1 and agent_key_hash=key2 and loader='Forge' and minecraft_version='1.20.1')
     then raise exception 'Relink lost the server ID or saved incorrect settings'; end if;
  if public.igso_pair_finish(code1,key1,'Fabric','26.3') is not null then raise exception 'Replaced key was reactivated'; end if;
end $test$;
rollback;
