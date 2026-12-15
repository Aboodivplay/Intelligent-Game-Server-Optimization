-- Minimal foreign keys and column types used by the disposable PostgREST test.
create role export_reader nologin;
create table igso_servers (id uuid primary key);
create table igso_invitations (id bigint generated always as identity primary key,
  server_id uuid references igso_servers, member_id uuid, scopes text[]);
create table igso_telemetry (id bigint generated always as identity primary key,
  server_id uuid references igso_servers, recorded_at timestamptz, payload jsonb);
grant select on igso_servers,igso_invitations,igso_telemetry to export_reader;
insert into igso_servers values ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb');
insert into igso_invitations (server_id,member_id,scopes) values
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','{history}'),
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','{overview,players}');
alter table igso_telemetry alter column id restart with 9007199254740993;
insert into igso_telemetry(server_id,recorded_at,payload)
select 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','2026-12-01 12:00:00Z'::timestamptz-interval '1 minute'*i,
 '{"cpu":12,"memory":34,"tps":20,"mspt":null,"playerMap":{"players":["private-fixture"]},"receipt":"private-fixture"}'
from generate_series(1,305) i;
insert into igso_telemetry(server_id,recorded_at,payload) values
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','2026-12-02 12:00:00Z','{}'),
 ('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','2026-12-01 11:59:00Z','{"cpu":99}');
