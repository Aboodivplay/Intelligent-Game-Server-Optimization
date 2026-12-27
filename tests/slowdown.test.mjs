import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {evaluateSplit} from '../ml/BD evaluate-slowdown.mjs';
import {forecast,onsets,time,modelValid,reviewMetrics} from '../supabase/functions/igso-api/BD slowdown.js';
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
    const model=JSON.parse(execFileSync(process.execPath,['ml/BD slowdown.mjs',file]));
    assert.equal(model.training.sessions,3);assert.equal(model.test.events,1);assert.ok(modelValid(model));
    assert.equal(pred(samples.slice(0,265),0,model).elevated,true);
    assert.equal(modelValid({...model,weights:[Infinity]}),false);
    const report=join(folder,'candidate.json'); // # Keep the report separate from the original telemetry.
    const verify=()=>execFileSync(process.execPath,['ml/BD verify-candidate.mjs',report,file],{stdio:'pipe'}); // # Replay the same five launches for each check.
    try{ // # Always remove the temporary candidate after testing.
      writeFileSync(report,JSON.stringify(model)); // # Write the unmodified trainer output.
      const review=JSON.parse(verify()); // # Read the independently reconstructed version and evaluation.
      assert.equal(review.dataset,model.dataset); // # Match the original dataset hash.
      assert.match(review.version,/^logistic-[a-f0-9]{64}$/); // # Confirm the API version format.
      writeFileSync(report,JSON.stringify({...model,bias:model.bias+1})); // # Alter a learned parameter without changing the report.
      assert.throws(verify,/Replay mismatch/); // # Reject a candidate with a forged bias.
      writeFileSync(report,JSON.stringify(model)); // # Restore the untouched candidate.
      writeFileSync(file,JSON.stringify({serverId,samples})+' '); // # Change the dataset bytes without changing its measurements.
      assert.throws(verify,/Replay mismatch/); // # Reject a different dataset version.
    }finally{unlinkSync(report);} // # Delete the test report even after a failed assertion.
    model.test.matched=0;assert.equal(modelValid(model),false);
  }finally{unlinkSync(file);rmdirSync(folder);}
});

test('slowdown windows use only validated measurements from an identified launch',()=>{
  const rows=Array.from({length:76},(_,i)=>row(i*4,4));
  assert.equal(pred(rows).state,'ready');
  assert.equal(pred(rows.map(r=>({...r,worldSession:undefined}))).state,'collecting');
  assert.equal(pred([{...row(-4,4),worldSession:'previous',mspt:10000},...rows]).score,pred(rows).score);
});

test('evaluation counts one warning per episode and compares baselines on identical exposure',()=>{
  const at = (second,future,high=true) => ({t:second*1000,seconds:5,y:+!!future.length,
    x:[0,45,0,high?10:0],future:future.map(n=>n*1000)});
  const part={events:[200000,850000],out:[at(100,[200]),at(105,[200]),at(300,[],false),
    at(450,[]),at(455,[],false),at(600,[850])]};
  const set=[{id:'first',parts:[part]},{id:'second',parts:[part]}];
  const model={threshold:.8,center:[0,0,0,0],scale:[1,1,1,1],weights:[0,0,0,1],bias:-2};
  const r=evaluateSplit(set,model);
  assert.equal(r.warnings,4);assert.equal(r.events,4);assert.equal(r.matched,2);
  assert.equal(reviewMetrics(r).normalHours,r.normalHours);
  assert.equal(reviewMetrics({...r,leadSeconds:{p10:-1,p50:20,p90:40}}),null);
  assert.equal(reviewMetrics({...r,uncertainty95:{...r.uncertainty95,precision:[1,.4]}}),null);
  assert.equal(r.f1,.5);assert.equal(r.precision,.5);assert.equal(r.recall,.5);
  assert.equal(r.normalHours,60/3600);assert.equal(r.falseAlertsPerNormalHour,120);
  assert.deepEqual(r.leadSeconds,{p10:100,p50:100,p90:100});
  assert.deepEqual(r.uncertainty95.recall,[.5,.5]);
  assert.equal(r.baselines.currentCondition.warnings,0);
  assert.equal(r.baselines.currentCondition.precision,null);
  assert.equal(r.baselines.currentCondition.recall,0);
  assert.equal(r.baselines.trend.windows,r.windows);
  assert.equal(evaluateSplit(set.slice(0,1),model).uncertainty95,null);
});
