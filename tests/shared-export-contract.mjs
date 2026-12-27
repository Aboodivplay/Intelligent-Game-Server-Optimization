import assert from 'node:assert/strict';  // Import assert from strict.
import {execFileSync} from 'node:child_process';  // Import execFileSync from node:child_process.
import {PostgrestClient} from '@supabase/postgrest-js';  // Import PostgrestClient from postgrest-js.
import {sharedHistoryExport} from '../supabase/functions/igso-api/BD shared-history.js';  // Import sharedHistoryExport from BD shared-history.js.

const db=new PostgrestClient('http://127.0.0.1:3300');  // Sets db to new PostgrestClient('http://127.0.0.1:3300').
// Sets ownerServer to 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'.
const ownerServer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
// Sets member to '11111111-1111-4111-8111-111111111111',limited='22222222-2222-4222-8222-222222222222'.
const member='11111111-1111-4111-8111-111111111111',limited='22222222-2222-4222-8222-222222222222';
const now=Date.parse('2026-12-01T12:00:00Z');  // Sets now to Date.parse('2026-12-01T12:00:00Z').
// Sets read to (id,server,hours,at=now)=>sharedHistoryExport(db,id,server,hours,at).
const read=(id,server,hours,at=now)=>sharedHistoryExport(db,id,server,hours,at);
const recent=await read(member,ownerServer,1);  // Waits for and stores recent using read(member,ownerServer,1).
assert.equal(recent.rows.length,60);  // Checks that these values are equal — recent.rows.length,60.
// Compares the contents of both structures — recent.rows[0],{server_id:ownerServer,record_id:'9007199254740993',.
assert.deepEqual(recent.rows[0],{server_id:ownerServer,record_id:'9007199254740993',
  // Set captured_at in the test data so the check can exercise this case.
  captured_at:'2026-12-01T11:59:00+00:00',cpu_percent:12,jvm_heap_percent:34,ticks_per_second:20,ms_per_tick:null});
assert.equal(recent.truncated,false);  // Checks that these values are equal — recent.truncated,false.
// Compares the contents of both structures — await read(member,ownerServer,1,now-8*3600000),{rows:[],truncated:false}.
assert.deepEqual(await read(member,ownerServer,1,now-8*3600000),{rows:[],truncated:false});
const full=await read(member,ownerServer,24);  // Waits for and stores full using read(member,ownerServer,24).
assert.equal(full.truncated,true);  // Checks that these values are equal — full.truncated,true.
assert.equal(full.rows.length,300);  // Checks that these values are equal — full.rows.length,300.
// Checks that these values are equal — new Set(full.rows.map(r=>r.record_id)).size,300.
assert.equal(new Set(full.rows.map(r=>r.record_id)).size,300);
assert.ok(full.rows.every(row=>row.server_id===ownerServer));  // Requires this condition to pass — full.rows.every(row=>row.server_id===ownerServer.
assert.equal(await read(member,other,24),null);  // Checks that these values are equal — await read(member,other,24),null.
assert.equal(await read(limited,ownerServer,24),null);  // Checks that these values are equal — await read(limited,ownerServer,24),null.
// Calls execFileSync in shared export contract with 'psql',['-X','-v','ON_ERROR_STOP=1','-c',"delete from igso_invitations where member_id='"+member+"'"].
execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-c',"delete from igso_invitations where member_id='"+member+"'"]);
assert.equal(await read(member,ownerServer,24),null);  // Checks that these values are equal — await read(member,ownerServer,24),null.
// Reports the operation result — 'PostgreSQL and PostgREST verified scoped history, 64-bit IDs, field privacy, time bounds and revocation.'.
console.log('PostgreSQL and PostgREST verified scoped history, 64-bit IDs, field privacy, time bounds and revocation.');
