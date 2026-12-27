-- Existing connections keep their current agent until their owner chooses a release.
alter table public.igso_servers  -- Alter the table public.igso_servers. This concerns registered servers and their owner settings.
  add column minecraft_version text  -- Add the declared column minecraft_version text.
  check (minecraft_version in ('1.20.1', '26.3'));  -- Continue SQL using check, in with minecraft_version.
