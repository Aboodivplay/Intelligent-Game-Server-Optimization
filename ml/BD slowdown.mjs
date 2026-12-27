// node "ml/BD slowdown.mjs" export1.json export2.json ... > candidate.json
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {evaluateSplit,reviewThresholds} from './BD evaluate-slowdown.mjs'; // # Share the episode scoring rules between evaluation and threshold review.
import {schema,valid,time,continuous,onsets,features,bad,score} from '../supabase/functions/igso-api/BD slowdown.js';
const sessions=new Map(),hash=createHash('sha256');
let server;
const review=process.argv[2]==='--thresholds'; // # Choose an advisory report or the standard model export.
for(const name of process.argv.slice(review?3:2)){ // # Skip the optional flag and read only the supplied files.
  const bytes=readFileSync(name),d=JSON.parse(bytes);
  hash.update(bytes).update('\0');
  server??=d.serverId;
  if(!server || server!==d.serverId || d.simulation)throw Error('Use exports from one live server');
  for(const row of d.samples){
    if(!row.worldSession || !row.sampleId)continue;
    if(!sessions.has(row.worldSession))sessions.set(row.worldSession,new Map());
    const group=sessions.get(row.worldSession);
    if(group.has(row.sampleId) && JSON.stringify(group.get(row.sampleId))!==JSON.stringify(row))throw Error('Conflicting samples');
    group.set(row.sampleId,row);
  }
}
// [Sync] Pair past-only features with future confirmed slowdown labels.
function windows(rows) {
  const events=onsets(rows), out=[];
  for(let i=0;i<rows.length;i++){
    const t=time(rows[i]);
    // Require enough future data to confirm an onset even at the horizon boundary.
    if(t-time(rows[0])<300000 || time(rows.at(-1))-t<330000+rows[i].intervalSeconds*2000)continue;
    const f=features(rows.slice(Math.max(0,i-360),i+1));
    if(!f || bad(f.current))continue;
    const future=events.filter(e=>e>t && e<=t+300000);
    out.push({t,x:f.x,y:+!!future.length,future,seconds:(t-time(rows[i-1]))/1000});
  }
  return {out,events};
}
let groups=Array.from(sessions,([id,map])=>{
  const rows=[...map.values()].sort((a,b)=>time(a)-time(b)),parts=[];
  let part=[];
  for(const row of rows){
    if(part.length && (!valid(row) || !continuous(part.at(-1),row))){parts.push(windows(part));part=[];}
    if(valid(row))part.push(row);
  }
  parts.push(windows(part));
  return {id,start:time(rows[0]),end:time(rows.at(-1)),parts};
}).filter(g=>g.parts.some(p=>p.out.length)).sort((a,b)=>a.start-b.start);
if(groups.length<3)throw Error('Need at least three independent world launches with complete windows');
for(let i=1;i<groups.length;i++)if(groups[i].start<=groups[i-1].end)throw Error('Overlapping launches');
const n=Math.max(1,Math.floor(groups.length/5));
const test=groups.splice(-n),validation=groups.splice(-n);
// [Sync] Combine eligible examples and require both labels in this split.
function rows(set){
  const a=set.flatMap(g=>g.parts.flatMap(p=>p.out));
  if(!a.some(r=>r.y) || !a.some(r=>!r.y))throw Error('Each split needs positive and negative windows');
  return a;
}
const train=rows(groups),avg=f=>train.reduce((a,r)=>a+f(r),0)/train.length,j=[0,1,2,3];
const center=j.map(i=>avg(r=>r.x[i])),scale=j.map(i=>Math.max(.001,Math.sqrt(avg(r=>(r.x[i]-center[i])**2))));
const m={schema,serverId:server,dataset:hash.digest('hex'),center,scale,weights:[0,0,0,0],bias:0,threshold:.8};
for(let epoch=0;epoch<200;epoch++){
  const grad=[0,0,0,0];let b=0;
  for(const r of train){
    const err=score(r.x,m).score-r.y;b+=err;
    for(const i of j)grad[i]+=err*(r.x[i]-center[i])/scale[i];
  }
  m.bias-=.1*b/train.length;
  for(const i of j)m.weights[i]-=.1*(grad[i]/train.length+.001*m.weights[i]);
}
// Check held-out class coverage before reporting results or exporting a promotable candidate.
rows(validation);
if(review){ // # Produce an advisory report without inspecting test metrics.
  const comparison=reviewThresholds(validation,m); // # Select the alert level from validation launches only.
  const heldOut=comparison.suggestedPercent===null?null:evaluateSplit(test,{...m,threshold:comparison.suggestedPercent/100}); // # Evaluate the locked choice once on the untouched launches.
  console.log(JSON.stringify({dataset:m.dataset,serverId:server,validationLaunches:validation.map(g=>g.id),...comparison,heldOut},null,2)); // # Identify the dataset and show the independent result.
}else{ // # Keep deployment at the original fixed 80% setting.
  rows(test); // # Check both classes are represented before exporting a candidate.
  console.log(JSON.stringify({...m,training:evaluateSplit(groups,m),validation:evaluateSplit(validation,m), // # Export the training and validation evidence.
    test:evaluateSplit(test,m)},null,2)); // # Include test performance at the fixed deployment threshold.
} // # End the standard model export.
// ★ Core | Train the slowdown model from exported launches. Keep validation and test launches separate.
