-- The short code authorizes one claim. The world independently proves possession of its private seed.
create table public.igso_world_pairings (  -- Define the columns and constraints for public.igso_world_pairings.
    request_id uuid primary key default gen_random_uuid(),  -- Declare request_id uuid primary key default gen_random_uuid(),.
    -- Declare code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),. Enforce the shown value range or set of permitted values.
    code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
    -- Declare owner_id uuid not null references auth.users(id) on delete cascade,. A referenced parent deletion removes its dependent rows.
    owner_id uuid not null references auth.users(id) on delete cascade,
    server_id uuid not null,  -- Declare server_id uuid not null,.
    create_server boolean not null,  -- Declare create_server boolean not null,.
    server_name text not null,  -- Declare server_name text not null,.
    expires_at timestamptz not null,  -- Declare expires_at timestamptz not null,.
    completed_at timestamptz  -- Declare completed_at timestamptz.
);  -- Complete the argument list.
-- Define the index igso_world_pairings_expiry. Index public.igso_world_pairings for this access pattern.
create index igso_world_pairings_expiry on public.igso_world_pairings(expires_at);
-- Alter the table public.igso_world_pairings. Enable row-level security so matching policies govern access.
alter table public.igso_world_pairings enable row level security;
-- Withdraw all on public.igso_world_pairings from public, anon, authenticated.
revoke all on public.igso_world_pairings from public, anon, authenticated;
-- Give select, insert, update, delete on public.igso_world_pairings to service_role.
grant select, insert, update, delete on public.igso_world_pairings to service_role;

-- Define the function public.igso_pair_claim.
create function public.igso_pair_claim(actor uuid, digest text, expires timestamptz, label text, target uuid)
-- Declare the database return type and execution options jsonb language plpgsql security invoker set search_path = '' as $$.
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare p public.igso_world_pairings%rowtype;  -- Begin the local variable declarations for the database block.
begin  -- Open the transaction or the body of this database block.
    -- Test expires <= now() or expires > now()+interval '11 minutes'. Return from this branch using return '{"state":"expired"}'.
    if expires <= now() or expires > now()+interval '11 minutes' then return '{"state":"expired"}'; end if;
    -- Execute pg_catalog.pg_advisory_xact_lock for its effect, without keeping a result set.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 92));
    -- Delete matching rows from public.igso_world_pairings where expires_at <= now().
    delete from public.igso_world_pairings where expires_at <= now();
    -- Test target is not null and not exists (select 1 from public.igso_servers where id=target and owner_id=actor).
    if target is not null and not exists (select 1 from public.igso_servers where id=target and owner_id=actor) then
        return '{"state":"unavailable"}';  -- Return from the function with '{"state":"unavailable"}'.
    end if;  -- End the conditional branch.
    -- Read or compute * into p from public.igso_world_pairings where code_hash=digest.
    select * into p from public.igso_world_pairings where code_hash=digest;
    if found then  -- Test found.
        if p.owner_id=actor and p.completed_at is null and  -- Test p.owner_id=actor and p.completed_at is null and.
           -- Continue SQL using or with target, is, p.create_server, p.server_name, label and 3 more.
           ((target is null and p.create_server and p.server_name=label) or (target=p.server_id and not p.create_server)) then
            -- Return from the function with jsonb_build_object('state','pending','id',p.request_id).
            return jsonb_build_object('state','pending','id',p.request_id);
        end if;  -- End the conditional branch.
        return '{"state":"unavailable"}';  -- Return from the function with '{"state":"unavailable"}'.
    end if;  -- End the conditional branch.
    -- Test (select count(*) from public.igso_world_pairings where owner_id=actor and completed_at is null) >= 5.
    if (select count(*) from public.igso_world_pairings where owner_id=actor and completed_at is null) >= 5
       -- Accept the alternative condition (target is null and (select count(*) from public.igso_servers where owner_id=actor) >= 10) then.
       or (target is null and (select count(*) from public.igso_servers where owner_id=actor) >= 10) then
        return '{"state":"limit"}';  -- Return from the function with '{"state":"limit"}'.
    end if;  -- End the conditional branch.
    if target is not null then  -- Test target is not null.
        -- Delete matching rows from public.igso_world_pairings where owner_id=actor and server_id=target and completed_at is null.
        delete from public.igso_world_pairings where owner_id=actor and server_id=target and completed_at is null;
    end if;  -- End the conditional branch.
    -- Insert a record into public.igso_world_pairings with the listed destination columns.
    insert into public.igso_world_pairings(code_hash,owner_id,server_id,create_server,server_name,expires_at)
    values(digest,actor,coalesce(target,gen_random_uuid()),target is null,label,expires)  -- Supply the field values for the row being inserted.
    on conflict (code_hash) do nothing returning * into p;  -- Resolve a duplicate key using (code_hash) do nothing returning * into p.
    if not found then return '{"state":"unavailable"}'; end if;  -- Test not found. Return from this branch using return '{"state":"unavailable"}'.
    -- Return from the function with jsonb_build_object('state','pending','id',p.request_id).
    return jsonb_build_object('state','pending','id',p.request_id);
end $$;  -- Finish the current PL/pgSQL block.

create function public.igso_pair_finish(digest text, credential text, platform text, game text)  -- Define the function public.igso_pair_finish.
-- Declare the database return type and execution options uuid language plpgsql security invoker set search_path = '' as $$.
returns uuid language plpgsql security invoker set search_path = '' as $$
declare p public.igso_world_pairings%rowtype; result uuid;  -- Begin the local variable declarations for the database block.
begin  -- Open the transaction or the body of this database block.
    -- Recover a dropped reply or interrupted file write, even after the short code expires.
    -- Read or compute id into result from public.igso_servers where agent_key_hash=credential and loader=platform limit 1.
    select id into result from public.igso_servers where agent_key_hash=credential and loader=platform limit 1;
    if found then return result; end if;  -- Test found. Return from this branch using return result.
    -- Read or compute * into p from public.igso_world_pairings where code_hash=digest and expires_at>now().
    select * into p from public.igso_world_pairings where code_hash=digest and expires_at>now();
    if not found then return null; end if;  -- Test not found. Return from this branch using return null.
    -- Execute pg_catalog.pg_advisory_xact_lock for its effect, without keeping a result set.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p.owner_id::text,92));
    -- Read or compute * into p from public.igso_world_pairings where code_hash=digest and expires_at>now() for update.
    select * into p from public.igso_world_pairings where code_hash=digest and expires_at>now() for update;
    if not found then return null; end if;  -- Test not found. Return from this branch using return null.
    if p.completed_at is not null then  -- Test p.completed_at is not null.
        -- Read or compute id into result from public.igso_servers where id=p.server_id and agent_key_hash=credential.
        select id into result from public.igso_servers where id=p.server_id and agent_key_hash=credential;
        return result;  -- Return from the function with result.
    end if;  -- End the conditional branch.
    if p.create_server then  -- Test p.create_server.
        -- Test (select count(*) from public.igso_servers where owner_id=p.owner_id) >= 10. Return from this branch using return null.
        if (select count(*) from public.igso_servers where owner_id=p.owner_id) >= 10 then return null; end if;
        -- Insert a record into public.igso_servers with the listed destination columns. This concerns registered servers and their owner settings.
        insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash)
        values(p.server_id,p.owner_id,p.server_name,platform,game,credential);  -- Supply the field values for the row being inserted.
    else  -- Run this branch when the previous conditions failed.
        -- Update public.igso_servers; assign agent_key_hash=credential,loader=platform,minecraft_version=game,last_seen=null.
        update public.igso_servers set agent_key_hash=credential,loader=platform,minecraft_version=game,last_seen=null
         where id=p.server_id and owner_id=p.owner_id;  -- Restrict affected rows to id=p.server_id and owner_id=p.owner_id.
        if not found then return null; end if;  -- Test not found. Return from this branch using return null.
    end if;  -- End the conditional branch.
    -- Update public.igso_world_pairings; assign completed_at=now() where request_id=p.request_id.
    update public.igso_world_pairings set completed_at=now() where request_id=p.request_id;
    -- Insert a record into public.igso_audit using values (p.owner_id,'World paired',platform || ' ' || game). This concerns account audit history.
    insert into public.igso_audit(owner_id,action,detail) values(p.owner_id,'World paired',platform || ' ' || game);
    return p.server_id;  -- Return from the function with p.server_id.
end $$;  -- Finish the current PL/pgSQL block.

-- Withdraw all on function public.igso_pair_claim(uuid,text,timestamptz,text,uuid), public.igso_pair_finish(text,text,text,text) from public, anon, authenticated.
revoke all on function public.igso_pair_claim(uuid,text,timestamptz,text,uuid), public.igso_pair_finish(text,text,text,text) from public, anon, authenticated;
-- Give execute on function public.igso_pair_claim(uuid,text,timestamptz,text,uuid), public.igso_pair_finish(text,text,text,text) to service_role.
grant execute on function public.igso_pair_claim(uuid,text,timestamptz,text,uuid), public.igso_pair_finish(text,text,text,text) to service_role;
