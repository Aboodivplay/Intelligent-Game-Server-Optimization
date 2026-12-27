import { hasHeartbeat, hasCurrentMap } from '../supabase/functions/igso-api/BD heartbeat.js';
import test from 'node:test';
import assert from 'node:assert/strict';

// Use a fake transport to exercise mailing without sending an actual email.
globalThis.Deno={env:{get:k=>({RESEND_API_KEY:'fixture',IGSO_ALERT_FROM:'fixture@example.invalid'})[k]}};
// Exercise both ingestion and the privileged reader used by the two owner endpoints.
const {privateMap,recordCrash,saveReading,monitorView}=await import('../supabase/functions/igso-api/BD monitoring.ts');
const id='00000000-0000-4000-8000-000000000001';
const server={id,owner_id:'owner',threshold:80,minecraft_version:'26.3',loader:'Fabric'};

test('the live map passes only display fields and installed versions',()=>{
  const p={name:'Guest',x:-17,y:74,z:9,dimension:'minecraft:overworld',heights:Array(25).fill(null),privateField:'omit'};
  const map=privateMap({addons:{xaerominimap:'26.6.2',other:'omit'},players:[p,{...p,name:'<bad>'}]});
  assert.deepEqual(map.addons,{xaerominimap:'26.6.2'});
  assert.equal(map.players.length,1);
  assert.ok(!Object.hasOwn(map.players[0],'privateField'));
  assert.deepEqual(privateMap({players:[],addons:{xaerominimap:'23.9.7'}}).addons,{xaerominimap:'23.9.7'});
});

test('crash excerpts exclude free text and keep a repeatable report identifier',async()=>{
  let calls=0;
  const db={rpc:async(name,args)=>{assert.equal(name,'igso_record_crash');calls++;assert.ok(!JSON.stringify(args).includes('private text'));return {data:null};}};
  const body={reportId:'f'.repeat(64),timestamp:new Date().toISOString(),category:'ticking_entity',exceptions:['java.lang.IllegalArgumentException'],frames:['example.mob.tick'],fullLog:'private text'};
  await recordCrash(db,server,body);
  await assert.rejects(recordCrash(db,server,{...body,frames:['a token and /Users/private']}),/Invalid diagnostic/);
  assert.equal(calls,1);
});

test('a fresh sample is scored with the dashboard closed and a claimed warning goes only to the verified owner',async t=>{
  const now=Date.now();
  const rows=Array.from({length:300},(_,i)=>({payload:{timestamp:new Date(now-(299-i)*1000).toISOString(),intervalSeconds:1,minecraftVersion:'26.3',platform:'Fabric',cpu:65,memory:70,tps:14,mspt:68,entities:110,players:2}}));
  const warning={id:'test-alert',lease:'lease',observed:rows.at(-1).payload.timestamp,score:.87};
  let saved,claimed=true,delivery=0;
  const db={
    from(table){
      const q={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,maybeSingle:async()=>({data:null}),order:()=>q,limit:async()=>({data:rows.slice().reverse()}),update:()=>q,then:resolve=>resolve({data:[]})};
      return q;
    },
    rpc:async(name,args)=>{assert.equal(name,'igso_save_risk');saved=args;const result=claimed?warning:null;claimed=false;return {data:result};},
    auth:{admin:{getUserById:async(owner)=>{assert.equal(owner,'owner');return {data:{user:{email:'owner@example.invalid',email_confirmed_at:new Date().toISOString()}}};}}}
  };
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    assert.equal(url,'https://api.resend.com/emails');
    assert.deepEqual(JSON.parse(request.body).to,['owner@example.invalid']);
    assert.equal(request.headers['Idempotency-Key'],'igso-risk/test-alert');
    delivery++;return Response.json({id:'message'});
  });
  const row={...rows.at(-1).payload,sampleId:id};
  await saveReading(db,server,row,null);
  assert.equal(saved.risk.state,'ready');
  assert.ok(Number.isFinite(saved.risk.score));
  await saveReading(db,server,row,null);
  assert.equal(delivery,1);
});

// Run the operator marker through the same sanitizer used on incoming telemetry.
test('only a host-paired snapshot accepts operator coordinates',()=>{
  // Use a recognizable location to detect a dropped or incorrectly accepted row.
  const op={name:'Operator',operator:true,x:-17,y:74,z:9,dimension:'minecraft:overworld',heights:Array(25).fill(null)};
  // A legacy link has no host confirmation.
  assert.deepEqual(privateMap({players:[op]}).players,[]);
  // Require a boolean flag even when the input looks truthy.
  assert.deepEqual(privateMap({hostPaired:'true',players:[op]}).players,[]);
  // A malformed or missing role on a current link must not become a regular player.
  assert.deepEqual(privateMap({hostPaired:true,players:[{...op,operator:'true'},{...op,operator:undefined}]}).players,[]);
  // The owner's approved map retains all three coordinates and the operator badge.
  const [row]=privateMap({hostPaired:true,players:[op]}).players;
  // Compare explicitly so a missing coordinate cannot silently pass.
  assert.deepEqual([row.operator,row.x,row.y,row.z],[true,-17,74,9]);
});

test('a host card survives only a host-paired snapshot',()=>{
  const host={host:true,operator:false,name:'Host',x:14,y:70,z:-9,dimension:'minecraft:overworld',heights:Array(25).fill(null),terrain:'29a'.repeat(400)};
  assert.deepEqual(privateMap({hostPaired:false,players:[host]}).players,[]);
  const [card]=privateMap({hostPaired:true,players:[host]}).players;
  assert.deepEqual([card.host,card.x,card.y,card.z,card.terrain],[true,14,70,-9,host.terrain]);
});

// Verify the owner boundary before any privileged queries are possible.
test('only the owner reads a current OP location, and a stale map disappears',async()=>{
  // A single observation time ties the snapshot to its heartbeat.
  let now=new Date().toISOString();
  // This marker must be visible only for the fresh owner request.
  const snapshot={hostPaired:true,players:[{name:'Host',host:true,operator:true,x:9,y:54,z:-7}]};
  // Provide just the two tables queried by the live reader.
  const db={from(table){
    // Simulate the latest map and its matching player count.
    const data=table==='igso_live_maps'?{observed_at:now,snapshot}:{recorded_at:now,player_count:1};
    // Keep this stub compatible with the chained Supabase query.
    const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data})};
    // Return the query builder from the table lookup.
    return q;
  }};
  // Start with an online server owned by the account in the fixture.
  const online={...server,last_seen:now,sample_interval:1};
  // Pass no database client so any premature read would fail with the wrong error.
  for (const viewer of ['',undefined,'observer','operator','other-owner']) {
    // Neither reports mode nor a different viewer grants access.
    for (const reports of [true,false]) await assert.rejects(monitorView(null,online,viewer,reports),{status:404});
  }
  // Check that the expected owner receives the actual snapshot.
  assert.deepEqual((await monitorView(db,online,'owner',false)).playerMap,snapshot);
  now=new Date(Date.now()-6000).toISOString();
  assert.deepEqual((await monitorView(db,{...online,last_seen:now},'owner',false)).playerMap,snapshot);
  now=new Date(Date.now()-16000).toISOString();
  assert.equal((await monitorView(db,{...online,last_seen:now},'owner',false)).playerMap,null);
  // A stopped server must not expose its last known coordinates.
  assert.equal((await monitorView(db,{...online,last_seen:null},'owner',false)).playerMap,null);
});

test('heartbeat and map deadlines handle clock skew, missing readings and slow connectors',()=>{
  const now=Date.UTC(2026,11,8);
  const at=age=>new Date(now-age).toISOString();
  assert.equal(hasHeartbeat(at(6000),1,now),true);
  assert.equal(hasHeartbeat(at(15000),1,now),false);
  assert.equal(hasHeartbeat(at(19000),10,now),true);
  assert.equal(hasCurrentMap(at(15000),now),false);
  assert.equal(hasCurrentMap(at(-5001),now),false);
  assert.equal(hasCurrentMap(null,now),false);
});

test('the owner map preserves a correctly sized Xaero tile and rejects malformed pixels',()=>{
  const tile=Buffer.alloc(40*40*4,82).toString('base64');
  const player={name:'Guest',operator:false,x:0,y:70,z:0,dimension:'minecraft:overworld',heights:Array(25).fill(null),
    mapSource:'xaero-world-map',xaeroPixels:tile,xaeroSize:40,heading:359};
  const row=p=>privateMap({hostPaired:true,players:[p]}).players[0];
  assert.equal(row(player).xaeroPixels,tile);
  assert.equal(row({...player,xaeroSize:80}).xaeroPixels,undefined);
  assert.equal(row({...player,mapSource:'other'}).xaeroPixels,undefined);
  assert.equal(row({...player,heading:999}).heading,undefined);
});

test('telemetry stores the connector launch ID and accepts legacy untagged requests', async t => {
  const {registerHooks} = await import('node:module');
  const saved = [];
  let handler;
  const lookup = {select(){return this},eq(){return this},maybeSingle(){return {data:server}}};
  const db = {
    from(){return lookup},
    rpc(name,args){
      if (name==='igso_deliver_sample') { saved.push(JSON.parse(JSON.stringify(args.reading))); return {data:'accepted'}; }
      if (name==='igso_save_risk') return {data:null};
      if (name==='igso_control_step') return {data:{}};
      throw Error('Unexpected RPC '+name);
    }
  };
  t.mock.method(globalThis.Deno.env,'get',()=>undefined);
  globalThis.Deno.serve = listener => { handler=listener; };
  globalThis.fixtureSupabaseClient = () => db;
  const hooks=registerHooks({resolve(specifier,context,next){
    if(specifier.startsWith('npm:@supabase/supabase-js@')) {
      return {shortCircuit:true,url:'data:text/javascript,export const createClient=globalThis.fixtureSupabaseClient'};
    }
    return next(specifier,context);
  }});
  try {
    await import('../supabase/functions/igso-api/BD index.ts');
    const send = extra => handler(new Request('https://fixture.invalid/igso-api/telemetry',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+ 'a'.repeat(64)},
      body:JSON.stringify({serverId:id,sampleId:crypto.randomUUID(),timestamp:new Date(Date.now()-60000).toISOString(),
        intervalSeconds:2,cpu:25,memory:40,tps:20,mspt:12,entities:10,players:1,minecraftVersion:'26.3',platform:'Fabric',...extra})
    }));
    const launch=crypto.randomUUID();
    assert.equal((await send({worldSession:launch.toUpperCase()})).status,201);
    assert.equal(saved[0].worldSession,launch);
    assert.equal((await send({})).status,201);
    assert.ok(!Object.hasOwn(saved[1],'worldSession'));
    assert.equal((await send({worldSession:'not-a-launch'})).status,400);
    assert.equal(saved.length,2);
  } finally {
    hooks.deregister();
    delete globalThis.Deno.serve;
    delete globalThis.fixtureSupabaseClient;
  }
});
