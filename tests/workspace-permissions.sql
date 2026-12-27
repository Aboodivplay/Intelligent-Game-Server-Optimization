-- Run against the migrated database. Even an empty server list needs column grants.
begin;  -- Starts the database transaction or procedural block for workspace permissions.
set local role authenticated;  -- Apply the additional SQL condition set local role authenticated;.
select id, name, threshold, manual_override, last_seen,  -- Read the server identity and policy values available to this role.
       tracking_enabled, console_enabled, minecraft_version  -- Include the monitoring and console flags in the permission check.
  from public.igso_servers order by created_at limit 0;  -- Loads from public.igso_servers order by created_at limit 0 for this module.
update public.igso_servers set minecraft_version = '1.20.1' where false;  -- Updates matching rows in public.igso_servers in workspace permissions.
rollback;  -- Undo the test changes so the fixture leaves no records.
