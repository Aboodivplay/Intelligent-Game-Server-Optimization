import test from 'node:test';
import assert from 'node:assert/strict';

// Use a fake transport to exercise mailing without sending an actual email.
globalThis.Deno={env:{get:k=>({RESEND_API_KEY:'fixture',IGSO_ALERT_FROM:'fixture@example.invalid'})[k]}};
const {privateMap,recordCrash,saveReading}=await import('../supabase/functions/igso-api/monitoring.ts');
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
      const q={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,order:()=>q,limit:async()=>({data:rows.slice().reverse()}),update:()=>q,then:resolve=>resolve({data:[]})};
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
