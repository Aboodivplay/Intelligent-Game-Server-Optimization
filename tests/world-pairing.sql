-- All users, claims, servers and readings in this check exist only in this transaction.
begin;  -- Starts the database transaction or procedural block for world pairing.
do $test$  -- Starts a temporary SQL routine for the checks below.
declare  -- Declares local variables used in the SQL block.
  owner_id_test uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in owner_id_test uuid.
  other_user uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in other_user uuid.
  ticket jsonb;  -- Declare ticket as a local jsonb variable.
  id1 uuid;  -- Store the unique identifier in id1.
  id2 uuid;  -- Store the unique identifier in id2.
  -- Stores the result of replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''); in code1 text.
  code1 text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  code2 text := reverse(code1);  -- Stores the result of reverse(code1); in code2 text.
  -- Stores the result of repeat('a',32) || replace(gen_random_uuid()::text,'-',''); in key1 text.
  key1 text := repeat('a',32) || replace(gen_random_uuid()::text,'-','');
  key2 text := reverse(key1);  -- Stores the result of reverse(key1); in key2 text.
  deadline timestamptz := now()+interval '9 minutes';  -- Stores the result of now()+interval '9 minutes'; in deadline timestamptz.
begin  -- Starts the database transaction or procedural block for world pairing.
  insert into auth.users(id) values(owner_id_test),(other_user);  -- Inserts a row into auth.users in world pairing.
  if has_table_privilege('authenticated','public.igso_world_pairings','SELECT')  -- Checks the SQL condition has_table_privilege('au.
     -- Apply the additional SQL condition or has_function_privilege('anon','public.igso_pair_finish(text,text,text,text)','EXECUTE').
     or has_function_privilege('anon','public.igso_pair_finish(text,text,text,text)','EXECUTE')
     -- Apply the additional SQL condition or has_function_privilege('authenticated','public.igso_pair_claim(uuid,text,timestamptz,text,uuid)','EXECUTE').
     or has_function_privilege('authenticated','public.igso_pair_claim(uuid,text,timestamptz,text,uuid)','EXECUTE')
     -- Reject this case with the message “Browser accounts can access private pairing data”.
     then raise exception 'Browser accounts can access private pairing data'; end if;
  execute 'set local role service_role';  -- Change the active database role for the next permission check.
  -- Reject this case with the message “Unclaimed world connected”.
  if public.igso_pair_finish(code1,key1,'Fabric','26.3') is not null then raise exception 'Unclaimed world connected'; end if;
  -- Stores the result of public.igso_pair_claim(owner_id_test,code1,deadline,'Test world',null); in ticket.
  ticket := public.igso_pair_claim(owner_id_test,code1,deadline,'Test world',null);
  -- Reject this case with the message “Missing pending ticket”.
  if ticket->>'state' is distinct from 'pending' or ticket->>'id' is null then raise exception 'Missing pending ticket'; end if;
  -- Reject this case with the message “Duplicate submission changed ticket”.
  if public.igso_pair_claim(owner_id_test,code1,deadline,'Test world',null) is distinct from ticket then raise exception 'Duplicate submission changed ticket'; end if;
  -- Reject this case with the message “Created server before world proof”.
  if exists(select from public.igso_servers where owner_id=owner_id_test) then raise exception 'Created server before world proof'; end if;
  -- Reject this case with the message “Code claimed twice”.
  if public.igso_pair_claim(other_user,code1,deadline,'Test world',null)->>'state' is distinct from 'unavailable' then raise exception 'Code claimed twice'; end if;
  id1 := public.igso_pair_finish(code1,key1,'Fabric','26.3');  -- Stores the result of public.igso_pair_finish(code1,key1,'Fabric','26.3'); in id1.
  -- Reject this case with the message “Lost response could not be recovered”.
  if id1 is null or public.igso_pair_finish(code1,key1,'Fabric','26.3') is distinct from id1 then raise exception 'Lost response could not be recovered'; end if;
  -- Reject this case with the message “Duplicate pairing audit”.
  if (select count(*) from public.igso_audit where owner_id=owner_id_test and action='World paired') <> 1 then raise exception 'Duplicate pairing audit'; end if;
  -- Reject this case with the message “Another account could relink this server”.
  if public.igso_pair_claim(other_user,code2,deadline,'',id1)->>'state' is distinct from 'unavailable' then raise exception 'Another account could relink this server'; end if;
  -- Reject this case with the message “Expired approval was accepted”.
  if public.igso_pair_claim(owner_id_test,code2,now()-interval '1 minute','',id1)->>'state' is distinct from 'expired' then raise exception 'Expired approval was accepted'; end if;
  -- Stores the result of public.igso_pair_claim(owner_id_test,code2,deadline,'',id1); in ticket.
  ticket := public.igso_pair_claim(owner_id_test,code2,deadline,'',id1);
  -- Reject this case with the message “Owner could not relink”.
  if ticket->>'state' is distinct from 'pending' then raise exception 'Owner could not relink'; end if;
  id2 := public.igso_pair_finish(code2,key2,'Forge','1.20.1');  -- Stores the result of public.igso_pair_finish(code2,key2,'Forge','1.20.1'); in id2.
  -- Checks the SQL condition id2 is distinct from id1 or not exists(select from public.igso_servers where id=id1 and agent_key_hash=key2 and loa….
  if id2 is distinct from id1 or not exists(select from public.igso_servers where id=id1 and agent_key_hash=key2 and loader='Forge' and minecraft_version='1.20.1')
     -- Reject this case with the message “Relink lost the server ID or saved incorrect settings”.
     then raise exception 'Relink lost the server ID or saved incorrect settings'; end if;
  -- Reject this case with the message “Replaced key was reactivated”.
  if public.igso_pair_finish(code1,key1,'Fabric','26.3') is not null then raise exception 'Replaced key was reactivated'; end if;
end $test$;  -- Ends the current SQL block in world pairing.
rollback;  -- Undo the test changes so the fixture leaves no records.
