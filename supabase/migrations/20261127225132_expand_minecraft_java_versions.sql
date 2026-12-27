-- Owners can set the exact game version even before a monitoring build is published.
alter table public.igso_servers  -- Alter the table public.igso_servers. This concerns registered servers and their owner settings.
  drop constraint igso_servers_minecraft_version_check,  -- Remove the constraint igso_servers_minecraft_version_check.
  -- Add a constraint named igso_servers_minecraft_version_check check (minecraft_version in (.
  add constraint igso_servers_minecraft_version_check check (minecraft_version in (
    -- Supply the literal '1.20.1', '1.20.2', '1.20.3', '1.20.4', '1.20.5', '1.20.6' to the enclosing SQL expression.
    '1.20.1', '1.20.2', '1.20.3', '1.20.4', '1.20.5', '1.20.6',
    -- Supply the literal '1.21', '1.21.1', '1.21.2', '1.21.3', '1.21.4', '1.21.5' to the enclosing SQL expression.
    '1.21', '1.21.1', '1.21.2', '1.21.3', '1.21.4', '1.21.5',
    -- Supply the literal '1.21.6', '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11' to the enclosing SQL expression.
    '1.21.6', '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11',
    '26.1', '26.1.1', '26.1.2', '26.2', '26.3'  -- Supply the literal '26.1', '26.1.1', '26.1.2', '26.2', '26.3' to the enclosing SQL expression.
  ));  -- Complete the argument list.
