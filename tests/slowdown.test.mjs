import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {forecast,onsets,time,modelValid} from '../supabase/functions/igso-api/slowdown.js';
const cfg={loader:'Forge',minecraft_version:'1.20.1',threshold:80};
const t=Date.UTC(2026,0,1);
const row=(sec,intervalSeconds=1)=>({platform:'Forge',minecraftVersion:'1.20.1',worldSession:'launch',intervalSeconds,
  cpu:30,memory:40,entities:0,players:1,tps:20,mspt:10,timestamp:new Date(t+1000*sec).toISOString()});
const pred=(r,extra=0,m=null)=>forecast(r,cfg,m,time(r.at(-1))+extra);
test('boundary, sustained onset and a short spike',()=>{
  const r=Array.from({length:400},(_,i)=>({...row(i),mspt:i>=300?51:50,tps:18}));
  assert.deepEqual(onsets(r.slice(0,330)),[]);
  assert.deepEqual(onsets(r),[t+300000]);
  assert.equal(pred(r.slice(0,330)).state,'observing');
  assert.equal(pred(r).state,'degraded');
});
test('warnings project a slowing trend before threshold crossing',()=>{
  for(let n=1;n<=5;n++){
    const r=Array.from({length:Math.ceil(310/n)+1},(_,i)=>({...row(i*n,n),mspt:20+i*n*.08}));
    const f=pred(r);assert.equal(f.state,'ready');assert.ok(f.elevated);assert.equal(f.horizonMinutes,5);
    assert.ok(f.signals.some(s=>s.name.includes('increase')&&s.contribution>0));
    assert.equal(pred(r,n*3000).state,'offline');
    r.at(-2).worldSession='restarted';assert.equal(pred(r).state,'collecting');
    r.at(-2).worldSession='launch';r.at(-2).cpu=null;assert.equal(pred(r).state,'collecting');
    r.splice(-3,2);assert.equal(pred(r).state,'collecting');
  }
});
test('offline lifecycle uses disjoint launches and the serving transform',()=>{
  const samples=[],serverId=randomUUID();
  for(let i=0;i<5;i++){
    const worldSession=randomUUID();
    for(let s=0;s<=2100;s+=5)samples.push({...row(i*3000+s,5),worldSession,sampleId:randomUUID(),
      mspt:s<1100?10:s<1450?10+.14*(s-1100):s<1550?59:10});
  }
  const folder=mkdtempSync(join(tmpdir(),'igso-train-')),file=join(folder,'test.json');
  try{
    writeFileSync(file,JSON.stringify({serverId,samples}));
    const model=JSON.parse(execFileSync(process.execPath,['ml/slowdown.mjs',file]));
    assert.equal(model.training.sessions,3);assert.equal(model.test.events,1);assert.ok(modelValid(model));
    assert.equal(pred(samples.slice(0,265),0,model).elevated,true);
    assert.equal(modelValid({...model,weights:[Infinity]}),false);
    model.test.matched=0;assert.equal(modelValid(model),false);
  }finally{unlinkSync(file);rmdirSync(folder);}
});
