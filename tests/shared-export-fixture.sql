-- Minimal foreign keys and column types used by the disposable PostgREST test.
create role export_reader nologin;  -- Create a database role for export reads without allowing direct login.
create table igso_servers (id uuid primary key);  -- Define the columns and constraints for igso_servers.
create table igso_invitations (id bigint generated always as identity primary key,  -- Define the columns and constraints for igso_invitations.
  server_id uuid references igso_servers, member_id uuid, scopes text[]);  -- Tie the record to a server by its unique identifier.
create table igso_telemetry (id bigint generated always as identity primary key,  -- Define the columns and constraints for igso_telemetry.
  server_id uuid references igso_servers, recorded_at timestamptz, payload jsonb);  -- Link each sample to the server that produced it.
grant select on igso_servers,igso_invitations,igso_telemetry to export_reader;  -- Grants the requested privilege on select in shared export fixture.
-- Inserts a row into igso_servers in shared export fixture.
insert into igso_servers values ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb');
insert into igso_invitations (server_id,member_id,scopes) values  -- Inserts a row into igso_invitations in shared export fixture.
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','{history}'),  -- Insert the first record for the export check.
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','{overview,players}');  -- Add a second record for comparison.
alter table igso_telemetry alter column id restart with 9007199254740993;  -- Changes the schema of igso_telemetry in shared export fixture.
insert into igso_telemetry(server_id,recorded_at,payload)  -- Inserts a row into igso_telemetry in shared export fixture.
-- Associate the generated samples with the first server.
select 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','2026-12-01 12:00:00Z'::timestamptz-interval '1 minute'*i,
 -- Provide known CPU, memory and tick measurements.
 '{"cpu":12,"memory":34,"tps":20,"mspt":null,"playerMap":{"players":["private-fixture"]},"receipt":"private-fixture"}'
from generate_series(1,305) i;  -- Loads from generate_series(1,305) i for this module.
insert into igso_telemetry(server_id,recorded_at,payload) values  -- Inserts a row into igso_telemetry in shared export fixture.
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','2026-12-02 12:00:00Z','{}'),  -- Add test data for the first server.
 ('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','2026-12-01 11:59:00Z','{"cpu":99}');  -- Add data from another server to check isolation.
