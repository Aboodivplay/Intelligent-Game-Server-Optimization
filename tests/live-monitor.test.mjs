// Import hasHeartbeat, hasCurrentMap from BD heartbeat.js.
import { hasHeartbeat, hasCurrentMap } from '../supabase/functions/igso-api/BD heartbeat.js';
import test from 'node:test';  // Import test from node:test.
import assert from 'node:assert/strict';  // Import assert from strict.

// Use a fake transport to exercise mailing without sending an actual email.
// Sets globalThis.Deno to {env:{get:k=>({RESEND_API_KEY:'fixture',IGSO_ALERT_FROM:'fixture@example.invalid'})[k]}}.
globalThis.Deno={env:{get:k=>({RESEND_API_KEY:'fixture',IGSO_ALERT_FROM:'fixture@example.invalid'})[k]}};
// Exercise both ingestion and the privileged reader used by the two owner endpoints.
// Extract privateMap,recordCrash,saveReading,monitorView from the imported module.
const {privateMap,recordCrash,saveReading,monitorView}=await import('../supabase/functions/igso-api/BD monitoring.ts');
const id='00000000-0000-4000-8000-000000000001';  // Sets id to '00000000-0000-4000-8000-000000000001'.
// Sets server to {id,owner_id:'owner',threshold:80,minecraft_version:'26.3',loader:'Fabric'}.
const server={id,owner_id:'owner',threshold:80,minecraft_version:'26.3',loader:'Fabric'};

// Defines an isolated test for the live map passes only display fields and installed versions.
test('the live map passes only display fields and installed versions',()=>{
  // Sets p to {name:'Guest',x:-17,y:74,z:9,dimension:'minecraft:overworld',heights:Array(25).fill(null),privateField:'omit'}.
  const p={name:'Guest',x:-17,y:74,z:9,dimension:'minecraft:overworld',heights:Array(25).fill(null),privateField:'omit'};
  // Sets map to privateMap({addons:{xaerominimap:'26.6.2',other:'omit'},players:[p,{...p,name:'<bad>'}]}).
  const map=privateMap({addons:{xaerominimap:'26.6.2',other:'omit'},players:[p,{...p,name:'<bad>'}]});
  assert.deepEqual(map.addons,{xaerominimap:'26.6.2'});  // Compares the contents of both structures — map.addons,{xaerominimap:'26.6.2'}.
  assert.equal(map.players.length,1);  // Checks that these values are equal — map.players.length,1.
  assert.ok(!Object.hasOwn(map.players[0],'privateField'));  // Requires this condition to pass — !Object.hasOwn(map.players[0],'privateField'.
  // Compares the contents of both structures — privateMap({players:[],addons:{xaerominimap:'23.9.7'}}).addons,{xaerominimap:'23.9.7'}.
  assert.deepEqual(privateMap({players:[],addons:{xaerominimap:'23.9.7'}}).addons,{xaerominimap:'23.9.7'});
});  // End the callback in live monitor.test.

// Defines an isolated test for crash excerpts exclude free text and keep a repeatable report identifier.
test('crash excerpts exclude free text and keep a repeatable report identifier',async()=>{
  let calls=0;  // Sets calls to 0.
  // Sets db to {rpc:async(name,args)=>{assert.equal(name,'igso_record_crash');calls++;assert.ok(!JSON.stringify(args).includes('pr….
  const db={rpc:async(name,args)=>{assert.equal(name,'igso_record_crash');calls++;assert.ok(!JSON.stringify(args).includes('private text'));return {data:null};}};
  // Sets body to {reportId:'f'.repeat(64),timestamp:new Date().toISOString(),category:'ticking_entity',exceptions:['java.lang.Illega….
  const body={reportId:'f'.repeat(64),timestamp:new Date().toISOString(),category:'ticking_entity',exceptions:['java.lang.IllegalArgumentException'],frames:['example.mob.tick'],fullLog:'private text'};
  await recordCrash(db,server,body);  // Waits for recordCrash(db,server,body) before continuing live monitor.test.
  // Waits for assert.rejects(recordCrash(db,server,{...body,frames:['a token and /Users/private']}),/Invalid diagnostic/) before continuing live monitor.test.
  await assert.rejects(recordCrash(db,server,{...body,frames:['a token and /Users/private']}),/Invalid diagnostic/);
  assert.equal(calls,1);  // Checks that these values are equal — calls,1.
});  // End the callback in live monitor.test.

// Defines an isolated test for a fresh sample is scored with the dashboard closed and a claimed warning goes only to the verified owner.
test('a fresh sample is scored with the dashboard closed and a claimed warning goes only to the verified owner',async t=>{
  const now=Date.now();  // Sets now to Date.now().
  // Sets rows to Array.from({length:300},(_,i)=>({payload:{timestamp:new Date(now-(299-i)*1000).toISOString(),intervalSeconds:1,mine….
  const rows=Array.from({length:300},(_,i)=>({payload:{timestamp:new Date(now-(299-i)*1000).toISOString(),intervalSeconds:1,minecraftVersion:'26.3',platform:'Fabric',cpu:65,memory:70,tps:14,mspt:68,entities:110,players:2}}));
  // Sets warning to {id:'test-alert',lease:'lease',observed:rows.at(-1).payload.timestamp,score:.87}.
  const warning={id:'test-alert',lease:'lease',observed:rows.at(-1).payload.timestamp,score:.87};
  let saved,claimed=true,delivery=0;  // Initialize the saved record, claim flag and delivery count.
  const db={  // Sets db to {.
    from(table){  // Calls from in live monitor.test with table){.
      // Sets q to {select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,maybeSingle:async()=>({data:null}),order:()=>q,limit:async()=>({data:row….
      const q={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,maybeSingle:async()=>({data:null}),order:()=>q,limit:async()=>({data:rows.slice().reverse()}),update:()=>q,then:resolve=>resolve({data:[]})};
      return q;  // Returns q.
    },  // End this block in live monitor.test.
    // Set rpc in the test data so the check can exercise this case.
    rpc:async(name,args)=>{assert.equal(name,'igso_save_risk');saved=args;const result=claimed?warning:null;claimed=false;return {data:result};},
    // Set auth in the test data so the check can exercise this case.
    auth:{admin:{getUserById:async(owner)=>{assert.equal(owner,'owner');return {data:{user:{email:'owner@example.invalid',email_confirmed_at:new Date().toISOString()}}};}}}
  };  // End this block in live monitor.test.
  t.mock.method(globalThis,'fetch',async(url,request)=>{  // Calls t.mock.method in live monitor.test with globalThis,'fetch',async(url,request)=>{.
    assert.equal(url,'https://api.resend.com/emails');  // Checks that these values are equal — url,'https://api.resend.com/emails'.
    // Compares the contents of both structures — JSON.parse(request.body).to,['owner@example.invalid'].
    assert.deepEqual(JSON.parse(request.body).to,['owner@example.invalid']);
    // Checks that these values are equal — request.headers['Idempotency-Key'],'igso-risk/test-alert'.
    assert.equal(request.headers['Idempotency-Key'],'igso-risk/test-alert');
    delivery++;return Response.json({id:'message'});  // Count this delivery and return a mock receipt.
  });  // End the callback in live monitor.test.
  const row={...rows.at(-1).payload,sampleId:id};  // Sets row to {...rows.at(-1).payload,sampleId:id}.
  await saveReading(db,server,row,null);  // Waits for saveReading(db,server,row,null) before continuing live monitor.test.
  assert.equal(saved.risk.state,'ready');  // Checks that these values are equal — saved.risk.state,'ready'.
  assert.ok(Number.isFinite(saved.risk.score));  // Requires this condition to pass — Number.isFinite(saved.risk.score.
  await saveReading(db,server,row,null);  // Waits for saveReading(db,server,row,null) before continuing live monitor.test.
  assert.equal(delivery,1);  // Checks that these values are equal — delivery,1.
});  // End the callback in live monitor.test.

// Run the operator marker through the same sanitizer used on incoming telemetry.
// Defines an isolated test for only a host-paired snapshot accepts operator coordinates.
test('only a host-paired snapshot accepts operator coordinates',()=>{
  // Use a recognizable location to detect a dropped or incorrectly accepted row.
  // Sets op to {name:'Operator',operator:true,x:-17,y:74,z:9,dimension:'minecraft:overworld',heights:Array(25).fill(null)}.
  const op={name:'Operator',operator:true,x:-17,y:74,z:9,dimension:'minecraft:overworld',heights:Array(25).fill(null)};
  // A legacy link has no host confirmation.
  assert.deepEqual(privateMap({players:[op]}).players,[]);  // Compares the contents of both structures — privateMap({players:[op]}).players,[].
  // Require a boolean flag even when the input looks truthy.
  // Compares the contents of both structures — privateMap({hostPaired:'true',players:[op]}).players,[].
  assert.deepEqual(privateMap({hostPaired:'true',players:[op]}).players,[]);
  // A malformed or missing role on a current link must not become a regular player.
  // Compares the contents of both structures — privateMap({hostPaired:true,players:[{...op,operator:'true'},{...op,operator:undefined}]}).players,[].
  assert.deepEqual(privateMap({hostPaired:true,players:[{...op,operator:'true'},{...op,operator:undefined}]}).players,[]);
  // The owner's approved map retains all three coordinates and the operator badge.
  const [row]=privateMap({hostPaired:true,players:[op]}).players;  // Extract row from the returned data.
  // Compare explicitly so a missing coordinate cannot silently pass.
  // Compares the contents of both structures — [row.operator,row.x,row.y,row.z],[true,-17,74,9].
  assert.deepEqual([row.operator,row.x,row.y,row.z],[true,-17,74,9]);
});  // End the callback in live monitor.test.

test('a host card survives only a host-paired snapshot',()=>{  // Defines an isolated test for a host card survives only a host-paired snapshot.
  // Sets host to {host:true,operator:false,name:'Host',x:14,y:70,z:-9,dimension:'minecraft:overworld',heights:Array(25).fill(null),t….
  const host={host:true,operator:false,name:'Host',x:14,y:70,z:-9,dimension:'minecraft:overworld',heights:Array(25).fill(null),terrain:'29a'.repeat(400)};
  // Compares the contents of both structures — privateMap({hostPaired:false,players:[host]}).players,[].
  assert.deepEqual(privateMap({hostPaired:false,players:[host]}).players,[]);
  const [card]=privateMap({hostPaired:true,players:[host]}).players;  // Extract card from the returned data.
  // Compares the contents of both structures — [card.host,card.x,card.y,card.z,card.terrain],[true,14,70,-9,host.terrain].
  assert.deepEqual([card.host,card.x,card.y,card.z,card.terrain],[true,14,70,-9,host.terrain]);
});  // End the callback in live monitor.test.

// Verify the owner boundary before any privileged queries are possible.
// Defines an isolated test for only the owner reads a current OP location, and a stale map disappears.
test('only the owner reads a current OP location, and a stale map disappears',async()=>{
  // A single observation time ties the snapshot to its heartbeat.
  let now=new Date().toISOString();  // Sets now to new Date().toISOString().
  // This marker must be visible only for the fresh owner request.
  // Sets snapshot to {hostPaired:true,players:[{name:'Host',host:true,operator:true,x:9,y:54,z:-7}]}.
  const snapshot={hostPaired:true,players:[{name:'Host',host:true,operator:true,x:9,y:54,z:-7}]};
  // Provide just the two tables queried by the live reader.
  const db={from(table){  // Sets db to {from(table){.
    // Simulate the latest map and its matching player count.
    // Sets data to table==='igso_live_maps'?{observed_at:now,snapshot}:{recorded_at:now,player_count:1}.
    const data=table==='igso_live_maps'?{observed_at:now,snapshot}:{recorded_at:now,player_count:1};
    // Keep this stub compatible with the chained Supabase query.
    // Sets q to {select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data})}.
    const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data})};
    // Return the query builder from the table lookup.
    return q;  // Returns q.
  }};  // End this block in live monitor.test.
  // Start with an online server owned by the account in the fixture.
  const online={...server,last_seen:now,sample_interval:1};  // Sets online to {...server,last_seen:now,sample_interval:1}.
  // Pass no database client so any premature read would fail with the wrong error.
  // Repeats the block for const viewer of ['',undefined,'observer','operator','other-owner']).
  for (const viewer of ['',undefined,'observer','operator','other-owner']) {
    // Neither reports mode nor a different viewer grants access.
    // Repeats the block for const reports of [true,false]) await assert.rejects(monitorView(null,online,viewer,reports),{status:404});.
    for (const reports of [true,false]) await assert.rejects(monitorView(null,online,viewer,reports),{status:404});
  }  // End this block in live monitor.test.
  // Check that the expected owner receives the actual snapshot.
  // Compares the contents of both structures — (await monitorView(db,online,'owner',false)).playerMap,snapshot.
  assert.deepEqual((await monitorView(db,online,'owner',false)).playerMap,snapshot);
  now=new Date(Date.now()-6000).toISOString();  // Sets now to new Date(Date.now()-6000).toISOString().
  // Compares the contents of both structures — (await monitorView(db,{...online,last_seen:now},'owner',false)).playerMap,snapshot.
  assert.deepEqual((await monitorView(db,{...online,last_seen:now},'owner',false)).playerMap,snapshot);
  now=new Date(Date.now()-16000).toISOString();  // Sets now to new Date(Date.now()-16000).toISOString().
  // Checks that these values are equal — (await monitorView(db,{...online,last_seen:now},'owner',false)).playerMap,null.
  assert.equal((await monitorView(db,{...online,last_seen:now},'owner',false)).playerMap,null);
  // A stopped server must not expose its last known coordinates.
  // Checks that these values are equal — (await monitorView(db,{...online,last_seen:null},'owner',false)).playerMap,null.
  assert.equal((await monitorView(db,{...online,last_seen:null},'owner',false)).playerMap,null);
});  // End the callback in live monitor.test.

// Defines an isolated test for heartbeat and map deadlines handle clock skew, missing readings and slow connectors.
test('heartbeat and map deadlines handle clock skew, missing readings and slow connectors',()=>{
  const now=Date.UTC(2026,11,8);  // Sets now to Date.UTC(2026,11,8).
  const at=age=>new Date(now-age).toISOString();  // Sets at to age=>new Date(now-age).toISOString().
  assert.equal(hasHeartbeat(at(6000),1,now),true);  // Checks that these values are equal — hasHeartbeat(at(6000),1,now),true.
  assert.equal(hasHeartbeat(at(15000),1,now),false);  // Checks that these values are equal — hasHeartbeat(at(15000),1,now),false.
  assert.equal(hasHeartbeat(at(19000),10,now),true);  // Checks that these values are equal — hasHeartbeat(at(19000),10,now),true.
  assert.equal(hasCurrentMap(at(15000),now),false);  // Checks that these values are equal — hasCurrentMap(at(15000),now),false.
  assert.equal(hasCurrentMap(at(-5001),now),false);  // Checks that these values are equal — hasCurrentMap(at(-5001),now),false.
  assert.equal(hasCurrentMap(null,now),false);  // Checks that these values are equal — hasCurrentMap(null,now),false.
});  // End the callback in live monitor.test.

// Defines an isolated test for the owner map preserves a correctly sized Xaero tile and rejects malformed pixels.
test('the owner map preserves a correctly sized Xaero tile and rejects malformed pixels',()=>{
  const tile=Buffer.alloc(40*40*4,82).toString('base64');  // Sets tile to Buffer.alloc(40*40*4,82).toString('base64').
  // Sets player to {name:'Guest',operator:false,x:0,y:70,z:0,dimension:'minecraft:overworld',heights:Array(25).fill(null),.
  const player={name:'Guest',operator:false,x:0,y:70,z:0,dimension:'minecraft:overworld',heights:Array(25).fill(null),
    mapSource:'xaero-world-map',xaeroPixels:tile,xaeroSize:40,heading:359};  // Set mapSource in the test data so the check can exercise this case.
  const row=p=>privateMap({hostPaired:true,players:[p]}).players[0];  // Sets row to p=>privateMap({hostPaired:true,players:[p]}).players[0].
  assert.equal(row(player).xaeroPixels,tile);  // Checks that these values are equal — row(player).xaeroPixels,tile.
  // Checks that these values are equal — row({...player,xaeroSize:80}).xaeroPixels,undefined.
  assert.equal(row({...player,xaeroSize:80}).xaeroPixels,undefined);
  // Checks that these values are equal — row({...player,mapSource:'other'}).xaeroPixels,undefined.
  assert.equal(row({...player,mapSource:'other'}).xaeroPixels,undefined);
  // Checks that these values are equal — row({...player,heading:999}).heading,undefined.
  assert.equal(row({...player,heading:999}).heading,undefined);
});  // End the callback in live monitor.test.

// Defines an isolated test for telemetry stores the connector launch ID and accepts legacy untagged requests.
test('telemetry stores the connector launch ID and accepts legacy untagged requests', async t => {
  const {registerHooks} = await import('node:module');  // Extract registerHooks from the imported module.
  const saved = [];  // Sets saved to [].
  let handler;  // Reserve handler for a value assigned later.
  // Sets lookup to {select(){return this},eq(){return this},maybeSingle(){return {data:server}}}.
  const lookup = {select(){return this},eq(){return this},maybeSingle(){return {data:server}}};
  const db = {  // Sets db to {.
    from(){return lookup},  // Calls from in live monitor.test with ){return lookup},.
    rpc(name,args){  // Calls rpc in live monitor.test with name,args){.
      // Checks (name==='igso_deliver_sample') { saved.push(JSON.parse(JSON.stringify(args.reading))); before continuing this branch.
      if (name==='igso_deliver_sample') { saved.push(JSON.parse(JSON.stringify(args.reading))); return {data:'accepted'}; }
      if (name==='igso_save_risk') return {data:null};  // Checks (name==='igso_save_risk') before continuing this branch.
      if (name==='igso_control_step') return {data:{}};  // Checks (name==='igso_control_step') before continuing this branch.
      throw Error('Unexpected RPC '+name);  // Stops this path with throw Error('Unexpected RPC '+name).
    }  // End this block in live monitor.test.
  };  // End this block in live monitor.test.
  t.mock.method(globalThis.Deno.env,'get',()=>undefined);  // Calls t.mock.method in live monitor.test with globalThis.Deno.env,'get',()=>undefined.
  globalThis.Deno.serve = listener => { handler=listener; };  // Sets globalThis.Deno.serve to listener => { handler=listener; }.
  globalThis.fixtureSupabaseClient = () => db;  // Sets globalThis.fixtureSupabaseClient to () => db.
  const hooks=registerHooks({resolve(specifier,context,next){  // Sets hooks to registerHooks({resolve(specifier,context,next){.
    // Checks (specifier.startsWith('npm:@supabase/supabase-js@')) before continuing this branch.
    if(specifier.startsWith('npm:@supabase/supabase-js@')) {
      // Returns {shortCircuit:true,url:'data:text/javascript,export const createClient=globalThis.fixtureSupabaseClient'}.
      return {shortCircuit:true,url:'data:text/javascript,export const createClient=globalThis.fixtureSupabaseClient'};
    }  // End this block in live monitor.test.
    return next(specifier,context);  // Returns next(specifier,context).
  }});  // End the callback in live monitor.test.
  try {  // Start the operation whose errors are handled below.
    // Waits for import('../supabase/functions/igso-api/BD index.ts') before continuing live monitor.test.
    await import('../supabase/functions/igso-api/BD index.ts');
    // Sets send to extra => handler(new Request('https://fixture.invalid/igso-api/telemetry',{.
    const send = extra => handler(new Request('https://fixture.invalid/igso-api/telemetry',{
      // Set method in the test data so the check can exercise this case.
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+ 'a'.repeat(64)},
      // Set body in the test data so the check can exercise this case.
      body:JSON.stringify({serverId:id,sampleId:crypto.randomUUID(),timestamp:new Date(Date.now()-60000).toISOString(),
        // Set intervalSeconds in the test data so the check can exercise this case.
        intervalSeconds:2,cpu:25,memory:40,tps:20,mspt:12,entities:10,players:1,minecraftVersion:'26.3',platform:'Fabric',...extra})
    }));  // End the callback in live monitor.test.
    const launch=crypto.randomUUID();  // Sets launch to crypto.randomUUID().
    // Checks that these values are equal — (await send({worldSession:launch.toUpperCase()})).status,201.
    assert.equal((await send({worldSession:launch.toUpperCase()})).status,201);
    assert.equal(saved[0].worldSession,launch);  // Checks that these values are equal — saved[0].worldSession,launch.
    assert.equal((await send({})).status,201);  // Checks that these values are equal — (await send({})).status,201.
    assert.ok(!Object.hasOwn(saved[1],'worldSession'));  // Requires this condition to pass — !Object.hasOwn(saved[1],'worldSession'.
    // Checks that these values are equal — (await send({worldSession:'not-a-launch'})).status,400.
    assert.equal((await send({worldSession:'not-a-launch'})).status,400);
    assert.equal(saved.length,2);  // Checks that these values are equal — saved.length,2.
  } finally {  // Starts cleanup that runs even if the preceding step failed.
    hooks.deregister();  // Calls hooks.deregister in live monitor.test with no arguments.
    delete globalThis.Deno.serve;  // Remove globalThis.Deno.serve after the test.
    delete globalThis.fixtureSupabaseClient;  // Remove globalThis.fixtureSupabaseClient after the test.
  }  // End this block in live monitor.test.
});  // End the callback in live monitor.test.
