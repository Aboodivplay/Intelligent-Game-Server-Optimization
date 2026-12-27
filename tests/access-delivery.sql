-- Run as the database owner on a migrated database. All fixtures are rolled back.
begin;  -- Starts the database transaction or procedural block for access delivery.

-- Defines the database object pg_temp.require in access delivery.
create function pg_temp.require(ok boolean, message text) returns void language plpgsql as $$
begin  -- Starts the database transaction or procedural block for access delivery.
  if ok is distinct from true then raise exception 'Regression: %', message; end if;  -- Reject this case with the message “Regression: %”.
end;  -- Ends the current SQL block in access delivery.
$$;  -- Close the dollar-quoted routine and end the statement.

-- This is the conditional UPDATE used by the Edge redemption endpoint after email verification.
create function pg_temp.claim(invite_hash text, verified_email text, member uuid)  -- Defines the database object pg_temp.claim in access delivery.
returns integer language plpgsql as $$  -- Returns s integer language plpgsql as $$.
declare affected integer;  -- Declares local variables used in the SQL block.
begin  -- Starts the database transaction or procedural block for access delivery.
  update public.igso_invitations set member_id = member, code_hash = null  -- Updates matching rows in public.igso_invitations in access delivery.
    -- Apply the additional SQL condition where code_hash = invite_hash and recipient_email = lower(verified_email).
    where code_hash = invite_hash and recipient_email = lower(verified_email)
      and member_id is null and expires_at > now();  -- Apply the additional SQL condition and member_id is null and expires_at > now();.
  get diagnostics affected = row_count;  -- Save the number of rows affected by the previous statement in affected.
  return affected;  -- Returns affected.
end;  -- Ends the current SQL block in access delivery.
$$;  -- Close the dollar-quoted routine and end the statement.

do $checks$  -- Starts a temporary SQL routine for the checks below.
declare  -- Declares local variables used in the SQL block.
  owner_a uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in owner_a uuid.
  member_b uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in member_b uuid.
  outsider_c uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in outsider_c uuid.
  member_session uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in member_session uuid.
  server_a uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in server_a uuid.
  server_c uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in server_c uuid.
  invitation uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in invitation uuid.
  oldest uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in oldest uuid.
  newest uuid := gen_random_uuid();  -- Stores the result of gen_random_uuid(); in newest uuid.
  sample_time timestamptz := now();  -- Stores the result of now(); in sample_time timestamptz.
  -- Stores the result of replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''); in key_hash text.
  key_hash text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  -- Stores the result of replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''); in code_hash text.
  code_hash text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  email_b text := member_b::text || '@example.invalid';  -- Stores the result of member_b::text || '@example.invalid'; in email_b text.
  -- Stores the result of '{"platform":"Forge","mspt":20,"tps":20,"cpu":12,"memory":30,"entities":4,"players":1,"pri… in reading jsonb.
  reading jsonb := '{"platform":"Forge","mspt":20,"tps":20,"cpu":12,"memory":30,"entities":4,"players":1,"privateSentinel":"hide"}';
  visible jsonb;  -- Declare visible as a local jsonb variable.
  n integer;  -- Declare n as a local integer variable.
begin  -- Starts the database transaction or procedural block for access delivery.
  insert into auth.users(id) values (owner_a), (member_b), (outsider_c);  -- Inserts a row into auth.users in access delivery.
  insert into auth.sessions(id,user_id) values (member_session,member_b);  -- Inserts a row into auth.sessions in access delivery.
  -- Inserts a row into public.igso_servers in access delivery.
  insert into public.igso_servers(id,owner_id,name,agent_key_hash,loader,minecraft_version)
    values (server_a,owner_a,'QA Forge',key_hash,'Forge','1.20.1'),  -- Supply the field values for the row being inserted.
           (server_c,outsider_c,'QA Fabric',reverse(key_hash),'Fabric','26.3');  -- Create a separate server owned by the outside account.
  -- Inserts a row into public.igso_invitations in access delivery.
  insert into public.igso_invitations(id,server_id,recipient_email,scopes,code_hash,expires_at)
    -- Supply the field values for the row being inserted.
    values(invitation,server_a,email_b,array['overview'],code_hash,now() - interval '1 second');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(pg_temp.claim(code_hash,email_b,member_b) = 0, 'expired code');
  -- Updates matching rows in public.igso_invitations in access delivery.
  update public.igso_invitations set expires_at=now() + interval '1 hour' where id=invitation;
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(pg_temp.claim(code_hash,'wrong-' || email_b,outsider_c) = 0, 'other email');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(pg_temp.claim(code_hash,upper(email_b),member_b) = 1, 'verified intended email');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(pg_temp.claim(code_hash,email_b,member_b) = 0, 'replayed code');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require((select i.code_hash is null from public.igso_invitations i where i.id=invitation), 'redeemed hash erased');

  -- Exercise the actual deployed delivery and shared-view functions as the API database role.
  execute 'set local role service_role';  -- Change the active database role for the next permission check.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_deliver_sample(server_a,'wrong',newest,sample_time,2,reading) = 'unauthorized', 'invalid agent key');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_deliver_sample(server_a,key_hash,newest,sample_time,2,reading || '{"platform":"Fabric"}'::jsonb) = 'unauthorized', 'wrong loader');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_deliver_sample(server_a,key_hash,newest,sample_time,2,reading) = 'stored', 'newest reading');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_deliver_sample(server_a,key_hash,newest,sample_time,2,reading) = 'duplicate', 'retry deduplicated');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_deliver_sample(server_a,key_hash,oldest,sample_time - interval '2 seconds',1,reading || '{"cpu":5}'::jsonb) = 'stored', 'older arrival retained');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require((select count(*)=2 from public.igso_telemetry where server_id=server_a), 'unique telemetry rows');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require((select last_seen=sample_time and sample_interval=2 from public.igso_servers where id=server_a), 'heartbeat and interval do not regress');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_deliver_sample(server_c,reverse(key_hash),newest,sample_time,2,reading || '{"platform":"Fabric"}'::jsonb) = 'stored', 'Fabric stores its own server-scoped sample');
  visible := public.igso_observer_view(member_b,server_a);  -- Stores the result of public.igso_observer_view(member_b,server_a); in visible.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(visible->'online' = 'true'::jsonb and jsonb_array_length(visible->'telemetry')=1 and visible->'playerCount'='null'::jsonb, 'overview only');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require((visible - array['id','name','online','scopes','telemetry','players','playerCount']) = '{}'::jsonb, 'shared response exposes only observer fields');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(((visible->'telemetry'->0) - array['timestamp','tps','cpu','memory','mspt','entities','players']) = '{}'::jsonb, 'unapproved metric fields withheld');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_observer_view(outsider_c,server_a) is null and public.igso_observer_view(member_b,server_c) is null, 'other accounts and servers isolated');

  -- Updates matching rows in public.igso_invitations in access delivery.
  update public.igso_invitations set scopes=array['history'] where id=invitation;
  visible := public.igso_observer_view(member_b,server_a);  -- Stores the result of public.igso_observer_view(member_b,server_a); in visible.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(visible->'scopes'='["history"]'::jsonb and jsonb_array_length(visible->'telemetry')=2 and (visible#>>'{telemetry,0,cpu}')::int=5, 'history scope uses chronological source time');
  -- Put an OP position in the private snapshot before granting the observer player access.
  -- Execute public.igso_save_risk for its effect, without keeping a result set.
  perform public.igso_save_risk(server_a,newest,'{"state":"collecting"}'::jsonb,'{"hostPaired":true,"players":[{"host":true,"operator":true,"name":"PrivateOp","x":18734,"y":75,"z":-802}]}'::jsonb,false);
  -- Check that the fixture exists so the exclusion check is meaningful.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require((select snapshot#>>'{players,0,name}'='PrivateOp' from public.igso_live_maps where server_id=server_a), 'private operator fixture stored');
  -- Updates matching rows in public.igso_invitations in access delivery.
  update public.igso_invitations set scopes=array['overview','history','players'] where id=invitation;
  visible := public.igso_observer_view(member_b,server_a);  -- Stores the result of public.igso_observer_view(member_b,server_a); in visible.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(not (visible ? 'playerMap') and visible::text not like '%PrivateOp%' and visible::text not like '%"x":%' and visible::text not like '%"terrain":%', 'full observer clearance withholds the host map');
  -- Updates matching rows in public.igso_invitations in access delivery.
  update public.igso_invitations set scopes=array['players'] where id=invitation;
  visible := public.igso_observer_view(member_b,server_a);  -- Stores the result of public.igso_observer_view(member_b,server_a); in visible.
  -- A players invitation may expose a count but never the private operator or its coordinates.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(not (visible ? 'playerMap') and visible::text not like '%PrivateOp%' and visible::text not like '%"x":%', 'operator position withheld from player scope');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(visible->'telemetry'='[]'::jsonb and visible->'playerCount'='1'::jsonb, 'player-only permission shows a count');
  -- Updates matching rows in public.igso_servers in access delivery.
  update public.igso_servers set last_seen=now()-interval '5.9 seconds' where id=server_a;
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_observer_view(member_b,server_a)->'online'='true'::jsonb, 'fresh before three intervals');
  -- Updates matching rows in public.igso_servers in access delivery.
  update public.igso_servers set last_seen=now()-interval '6 seconds' where id=server_a;
  visible := public.igso_observer_view(member_b,server_a);  -- Stores the result of public.igso_observer_view(member_b,server_a); in visible.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(visible->'online'='false'::jsonb and visible->'playerCount'='null'::jsonb, 'stale at three intervals');
  begin  -- Starts the database transaction or procedural block for access delivery.
    update public.igso_servers set loader='Paper' where id=server_a;  -- Updates matching rows in public.igso_servers in access delivery.
    raise exception 'Unsupported loader was accepted';  -- Reject this case with the message “Unsupported loader was accepted”.
  exception when check_violation then null;  -- Handles the expected database error so the test can check the rejected operation.
  end;  -- Ends the current SQL block in access delivery.
  update public.igso_servers set loader='Fabric' where id=server_a;  -- Updates matching rows in public.igso_servers in access delivery.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require((select last_seen is null and sample_interval is null and not tracking_enabled and not console_enabled
    -- Loads from public.igso_servers where id=server_a), 'switching loader clears the previous heartbeat and controls') for this module.
    from public.igso_servers where id=server_a), 'switching loader clears the previous heartbeat and controls');

  execute 'reset role';  -- Change the active database role for the next permission check.
  -- Execute set_config for its effect, without keeping a result set.
  perform set_config('request.jwt.claims',json_build_object('sub',member_b,'session_id',member_session,'aal','aal1','role','authenticated')::text,true);
  execute 'set local role authenticated';  -- Change the active database role for the next permission check.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_workspace_session_ready(), 'observer fixture has a current session');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(not exists(select 1 from public.igso_servers where id=server_a), 'no direct observer access to owner table');
  update public.igso_servers set name='QA forbidden' where id=server_a;  -- Updates matching rows in public.igso_servers in access delivery.
  get diagnostics n = row_count;  -- Save the number of rows affected by the previous statement in n.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(n=0, 'observer cannot change owner configuration');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(not has_function_privilege(current_user,'public.igso_observer_view(uuid,uuid)','EXECUTE'), 'observer cannot select the member passed to service RPC');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(not has_function_privilege(current_user,'public.igso_deliver_sample(uuid,text,uuid,timestamptz,integer,jsonb)','EXECUTE'), 'observer cannot invoke ingest RPC');
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(not has_table_privilege(current_user,'public.igso_invitations','SELECT') and not has_table_privilege(current_user,'public.igso_invitations','UPDATE'), 'no direct invitations table access');
  execute 'reset role';  -- Change the active database role for the next permission check.
  delete from public.igso_invitations where id=invitation;  -- Removes matching rows from public.igso_invitations in access delivery.
  -- Execute pg_temp.require for its effect, without keeping a result set.
  perform pg_temp.require(public.igso_observer_view(member_b,server_a) is null, 'revocation effective');
end $checks$;  -- Ends the current SQL block in access delivery.
rollback;  -- Undo the test changes so the fixture leaves no records.
