import test from 'node:test';  // Import test from node:test.
import assert from 'node:assert/strict';  // Import assert from strict.
import {execFileSync} from 'node:child_process';  // Import execFileSync from node:child_process.
import {randomUUID} from 'node:crypto';  // Import randomUUID from node:crypto.
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';  // Import mkdtempSync,writeFileSync,unlinkSync,rmdirSync from node:fs.
import {tmpdir} from 'node:os';  // Import tmpdir from node:os.
import {join} from 'node:path';  // Import join from node:path.
import {evaluateSplit} from '../ml/BD evaluate-slowdown.mjs';  // Import evaluateSplit from BD evaluate-slowdown.mjs.
// Import forecast,onsets,time,modelValid,reviewMetrics from BD slowdown.js.
import {forecast,onsets,time,modelValid,reviewMetrics} from '../supabase/functions/igso-api/BD slowdown.js';
const cfg={loader:'Forge',minecraft_version:'1.20.1',threshold:80};  // Sets cfg to {loader:'Forge',minecraft_version:'1.20.1',threshold:80}.
const t=Date.UTC(2026,0,1);  // Sets t to Date.UTC(2026,0,1).
// Sets row to (sec,intervalSeconds=1)=>({platform:'Forge',minecraftVersion:'1.20.1',worldSession:'launch',intervalSeconds,.
const row=(sec,intervalSeconds=1)=>({platform:'Forge',minecraftVersion:'1.20.1',worldSession:'launch',intervalSeconds,
  // Set cpu in the test data so the check can exercise this case.
  cpu:30,memory:40,entities:0,players:1,tps:20,mspt:10,timestamp:new Date(t+1000*sec).toISOString()});
const pred=(r,extra=0,m=null)=>forecast(r,cfg,m,time(r.at(-1))+extra);  // Sets pred to (r,extra=0,m=null)=>forecast(r,cfg,m,time(r.at(-1))+extra).
test('boundary, sustained onset and a short spike',()=>{  // Defines an isolated test for boundary, sustained onset and a short spike.
  // Sets r to Array.from({length:400},(_,i)=>({...row(i),mspt:i>=300?51:50,tps:18})).
  const r=Array.from({length:400},(_,i)=>({...row(i),mspt:i>=300?51:50,tps:18}));
  assert.deepEqual(onsets(r.slice(0,330)),[]);  // Compares the contents of both structures — onsets(r.slice(0,330)),[].
  assert.deepEqual(onsets(r),[t+300000]);  // Compares the contents of both structures — onsets(r),[t+300000].
  assert.equal(pred(r.slice(0,330)).state,'observing');  // Checks that these values are equal — pred(r.slice(0,330)).state,'observing'.
  assert.equal(pred(r).state,'degraded');  // Checks that these values are equal — pred(r).state,'degraded'.
});  // End the callback in slowdown.test.
// Defines an isolated test for warnings project a slowing trend before threshold crossing.
test('warnings project a slowing trend before threshold crossing',()=>{
  for(let n=1;n<=5;n++){  // Repeats the block for let n=1;n<=5;n++).
    // Sets r to Array.from({length:Math.ceil(310/n)+1},(_,i)=>({...row(i*n,n),mspt:20+i*n*.08})).
    const r=Array.from({length:Math.ceil(310/n)+1},(_,i)=>({...row(i*n,n),mspt:20+i*n*.08}));
    // Sets f to pred(r);assert.equal(f.state,'ready');assert.ok(f.elevated);assert.equal(f.horizonMinutes,5).
    const f=pred(r);assert.equal(f.state,'ready');assert.ok(f.elevated);assert.equal(f.horizonMinutes,5);
    // Requires this condition to pass — f.signals.some(s=>s.name.includes('increase')&&s.contribution>0.
    assert.ok(f.signals.some(s=>s.name.includes('increase')&&s.contribution>0));
    assert.equal(pred(r,n*3000).state,'offline');  // Checks that these values are equal — pred(r,n*3000).state,'offline'.
    // Calls r.at in slowdown.test with -2).worldSession='restarted';assert.equal(pred(r).state,'collecting'.
    r.at(-2).worldSession='restarted';assert.equal(pred(r).state,'collecting');
    // Calls r.at in slowdown.test with -2).worldSession='launch';r.at(-2).cpu=null;assert.equal(pred(r).state,'collecting'.
    r.at(-2).worldSession='launch';r.at(-2).cpu=null;assert.equal(pred(r).state,'collecting');
    r.splice(-3,2);assert.equal(pred(r).state,'collecting');  // Calls r.splice in slowdown.test with -3,2);assert.equal(pred(r).state,'collecting'.
  }  // End this block in slowdown.test.
});  // End the callback in slowdown.test.
// Defines an isolated test for offline lifecycle uses disjoint launches and the serving transform.
test('offline lifecycle uses disjoint launches and the serving transform',()=>{
  const samples=[],serverId=randomUUID();  // Sets samples to [],serverId=randomUUID().
  for(let i=0;i<5;i++){  // Repeats the block for let i=0;i<5;i++).
    const worldSession=randomUUID();  // Sets worldSession to randomUUID().
    // Repeats the block for let s=0;s<=2100;s+=5)samples.push({...row(i*3000+s,5),worldSession,sampleId:randomUUID(),.
    for(let s=0;s<=2100;s+=5)samples.push({...row(i*3000+s,5),worldSession,sampleId:randomUUID(),
      mspt:s<1100?10:s<1450?10+.14*(s-1100):s<1550?59:10});  // Set mspt in the test data so the check can exercise this case.
  }  // End this block in slowdown.test.
  // Sets folder to mkdtempSync(join(tmpdir(),'igso-train-')),file=join(folder,'test.json').
  const folder=mkdtempSync(join(tmpdir(),'igso-train-')),file=join(folder,'test.json');
  try{  // Start the operation whose errors are handled below.
    writeFileSync(file,JSON.stringify({serverId,samples}));  // Calls writeFileSync in slowdown.test with file,JSON.stringify({serverId,samples}.
    // Sets model to JSON.parse(execFileSync(process.execPath,['ml/BD slowdown.mjs',file])).
    const model=JSON.parse(execFileSync(process.execPath,['ml/BD slowdown.mjs',file]));
    // Checks that these values are equal — model.training.sessions,3);assert.equal(model.test.events,1);assert.ok(modelValid(model.
    assert.equal(model.training.sessions,3);assert.equal(model.test.events,1);assert.ok(modelValid(model));
    // Checks that these values are equal — pred(samples.slice(0,265),0,model).elevated,true.
    assert.equal(pred(samples.slice(0,265),0,model).elevated,true);
    // Checks that these values are equal — modelValid({...model,weights:[Infinity]}),false.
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
    model.test.matched=0;assert.equal(modelValid(model),false);  // Sets model.test.matched to 0;assert.equal(modelValid(model),false).
  }finally{unlinkSync(file);rmdirSync(folder);}  // Starts cleanup that runs even if the preceding step failed.
});  // End the callback in slowdown.test.

// Defines an isolated test for slowdown windows use only validated measurements from an identified launch.
test('slowdown windows use only validated measurements from an identified launch',()=>{
  const rows=Array.from({length:76},(_,i)=>row(i*4,4));  // Sets rows to Array.from({length:76},(_,i)=>row(i*4,4)).
  assert.equal(pred(rows).state,'ready');  // Checks that these values are equal — pred(rows).state,'ready'.
  // Checks that these values are equal — pred(rows.map(r=>({...r,worldSession:undefined}))).state,'collecting'.
  assert.equal(pred(rows.map(r=>({...r,worldSession:undefined}))).state,'collecting');
  // Checks that these values are equal — pred([{...row(-4,4),worldSession:'previous',mspt:10000},...rows]).score,pred(rows).score.
  assert.equal(pred([{...row(-4,4),worldSession:'previous',mspt:10000},...rows]).score,pred(rows).score);
});  // End the callback in slowdown.test.

// Defines an isolated test for evaluation counts one warning per episode and compares baselines on identical exposure.
test('evaluation counts one warning per episode and compares baselines on identical exposure',()=>{
  // Sets at to (second,future,high=true) => ({t:second*1000,seconds:5,y:+!!future.length,.
  const at = (second,future,high=true) => ({t:second*1000,seconds:5,y:+!!future.length,
    x:[0,45,0,high?10:0],future:future.map(n=>n*1000)});  // Set x in the test data so the check can exercise this case.
  // Sets part to {events:[200000,850000],out:[at(100,[200]),at(105,[200]),at(300,[],false),.
  const part={events:[200000,850000],out:[at(100,[200]),at(105,[200]),at(300,[],false),
    at(450,[]),at(455,[],false),at(600,[850])]};  // Calls at in slowdown.test with 450,[]),at(455,[],false),at(600,[850])]}.
  const set=[{id:'first',parts:[part]},{id:'second',parts:[part]}];  // Sets set to [{id:'first',parts:[part]},{id:'second',parts:[part]}].
  // Sets model to {threshold:.8,center:[0,0,0,0],scale:[1,1,1,1],weights:[0,0,0,1],bias:-2}.
  const model={threshold:.8,center:[0,0,0,0],scale:[1,1,1,1],weights:[0,0,0,1],bias:-2};
  const r=evaluateSplit(set,model);  // Sets r to evaluateSplit(set,model).
  // Checks that these values are equal — r.warnings,4);assert.equal(r.events,4);assert.equal(r.matched,2.
  assert.equal(r.warnings,4);assert.equal(r.events,4);assert.equal(r.matched,2);
  assert.equal(reviewMetrics(r).normalHours,r.normalHours);  // Checks that these values are equal — reviewMetrics(r).normalHours,r.normalHours.
  // Checks that these values are equal — reviewMetrics({...r,leadSeconds:{p10:-1,p50:20,p90:40}}),null.
  assert.equal(reviewMetrics({...r,leadSeconds:{p10:-1,p50:20,p90:40}}),null);
  // Checks that these values are equal — reviewMetrics({...r,uncertainty95:{...r.uncertainty95,precision:[1,.4]}}),null.
  assert.equal(reviewMetrics({...r,uncertainty95:{...r.uncertainty95,precision:[1,.4]}}),null);
  // Checks that these values are equal — r.f1,.5);assert.equal(r.precision,.5);assert.equal(r.recall,.5.
  assert.equal(r.f1,.5);assert.equal(r.precision,.5);assert.equal(r.recall,.5);
  // Checks that these values are equal — r.normalHours,60/3600);assert.equal(r.falseAlertsPerNormalHour,120.
  assert.equal(r.normalHours,60/3600);assert.equal(r.falseAlertsPerNormalHour,120);
  assert.deepEqual(r.leadSeconds,{p10:100,p50:100,p90:100});  // Compares the contents of both structures — r.leadSeconds,{p10:100,p50:100,p90:100}.
  assert.deepEqual(r.uncertainty95.recall,[.5,.5]);  // Compares the contents of both structures — r.uncertainty95.recall,[.5,.5].
  assert.equal(r.baselines.currentCondition.warnings,0);  // Checks that these values are equal — r.baselines.currentCondition.warnings,0.
  assert.equal(r.baselines.currentCondition.precision,null);  // Checks that these values are equal — r.baselines.currentCondition.precision,null.
  assert.equal(r.baselines.currentCondition.recall,0);  // Checks that these values are equal — r.baselines.currentCondition.recall,0.
  assert.equal(r.baselines.trend.windows,r.windows);  // Checks that these values are equal — r.baselines.trend.windows,r.windows.
  // Checks that these values are equal — evaluateSplit(set.slice(0,1),model).uncertainty95,null.
  assert.equal(evaluateSplit(set.slice(0,1),model).uncertainty95,null);
});  // End the callback in slowdown.test.
