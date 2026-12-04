-- The short code authorizes one claim. The world independently proves possession of its private seed.
create table public.igso_world_pairings (
    request_id uuid primary key default gen_random_uuid(),
    code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
    owner_id uuid not null references auth.users(id) on delete cascade,
    server_id uuid not null,
    create_server boolean not null,
    server_name text not null,
    expires_at timestamptz not null,
    completed_at timestamptz
);
create index igso_world_pairings_expiry on public.igso_world_pairings(expires_at);
alter table public.igso_world_pairings enable row level security;
revoke all on public.igso_world_pairings from public, anon, authenticated;
grant select, insert, update, delete on public.igso_world_pairings to service_role;

create function public.igso_pair_claim(actor uuid, digest text, expires timestamptz, label text, target uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare p public.igso_world_pairings%rowtype;
begin
    if expires <= now() or expires > now()+interval '11 minutes' then return '{"state":"expired"}'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 92));
    delete from public.igso_world_pairings where expires_at <= now();
    if target is not null and not exists (select 1 from public.igso_servers where id=target and owner_id=actor) then
        return '{"state":"unavailable"}';
    end if;
    select * into p from public.igso_world_pairings where code_hash=digest;
    if found then
        if p.owner_id=actor and p.completed_at is null and
           ((target is null and p.create_server and p.server_name=label) or (target=p.server_id and not p.create_server)) then
            return jsonb_build_object('state','pending','id',p.request_id);
        end if;
        return '{"state":"unavailable"}';
    end if;
    if (select count(*) from public.igso_world_pairings where owner_id=actor and completed_at is null) >= 5
       or (target is null and (select count(*) from public.igso_servers where owner_id=actor) >= 10) then
        return '{"state":"limit"}';
    end if;
    if target is not null then
        delete from public.igso_world_pairings where owner_id=actor and server_id=target and completed_at is null;
    end if;
    insert into public.igso_world_pairings(code_hash,owner_id,server_id,create_server,server_name,expires_at)
    values(digest,actor,coalesce(target,gen_random_uuid()),target is null,label,expires)
    on conflict (code_hash) do nothing returning * into p;
    if not found then return '{"state":"unavailable"}'; end if;
    return jsonb_build_object('state','pending','id',p.request_id);
end $$;

create function public.igso_pair_finish(digest text, credential text, platform text, game text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare p public.igso_world_pairings%rowtype; result uuid;
begin
    -- Recover a dropped reply or interrupted file write, even after the short code expires.
    select id into result from public.igso_servers where agent_key_hash=credential and loader=platform limit 1;
    if found then return result; end if;
    select * into p from public.igso_world_pairings where code_hash=digest and expires_at>now();
    if not found then return null; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p.owner_id::text,92));
    select * into p from public.igso_world_pairings where code_hash=digest and expires_at>now() for update;
    if not found then return null; end if;
    if p.completed_at is not null then
        select id into result from public.igso_servers where id=p.server_id and agent_key_hash=credential;
        return result;
    end if;
    if p.create_server then
        if (select count(*) from public.igso_servers where owner_id=p.owner_id) >= 10 then return null; end if;
        insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash)
        values(p.server_id,p.owner_id,p.server_name,platform,game,credential);
    else
        update public.igso_servers set agent_key_hash=credential,loader=platform,minecraft_version=game,last_seen=null
         where id=p.server_id and owner_id=p.owner_id;
        if not found then return null; end if;
    end if;
    update public.igso_world_pairings set completed_at=now() where request_id=p.request_id;
    insert into public.igso_audit(owner_id,action,detail) values(p.owner_id,'World paired',platform || ' ' || game);
    return p.server_id;
end $$;

revoke all on function public.igso_pair_claim(uuid,text,timestamptz,text,uuid), public.igso_pair_finish(text,text,text,text) from public, anon, authenticated;
grant execute on function public.igso_pair_claim(uuid,text,timestamptz,text,uuid), public.igso_pair_finish(text,text,text,text) to service_role;
