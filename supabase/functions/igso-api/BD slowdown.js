// Shared by the live service and the offline trainer. Times are capture times.
export const schema='igso-slowdown-1';
export const signals=['TPS deficit','Tick duration','TPS decline','Tick duration increase'];
// [Sync] Map a bounded model input to a score between zero and one.
export const sigmoid=x=>1/(1+Math.exp(-Math.max(-40,Math.min(40,x))));
// [Sync] Convert the sample timestamp to milliseconds.
export const time=r=>Date.parse(r.timestamp);
// [Sync] Check that adjacent samples belong to one launch and fit the allowed time gap.
export function continuous(a,b) {
  const dt=time(b)-time(a);
  return dt>0 && dt<=b.intervalSeconds*1600+250 &&
    ['intervalSeconds','worldSession','platform','minecraftVersion'].every(k=>a[k]===b[k]);
}
// [Sync] Check that timestamps and measurements are usable for inference.
export function valid(r) {
  return Number.isFinite(time(r)) && Number.isInteger(r.intervalSeconds) && r.intervalSeconds>=1 && r.intervalSeconds<=5 &&
    ['tps','mspt','cpu','memory','players','entities'].every(k=>Number.isFinite(r[k]) && r[k]>=0) &&
    r.cpu<=100 && r.memory<=100 && r.tps<=20;
}
// Means use actual samples in the half-open interval (t-30s,t].
// [Sync] Average TPS and tick time over the previous 30 seconds of readings.
export function mean(rows,i,t=time(rows[i])) {
  let count=0,tps=0,mspt=0;
  for(let n=i;n>=0;n--) {
    if(t-time(rows[n])>=30000) return {tps:tps/count,mspt:mspt/count};
    tps+=rows[n].tps; mspt+=rows[n].mspt; count++;
  }
  return null;
}
// [Sync] Detect average TPS below 18 or average tick time above 50 ms.
export const bad=m=>!!m && (m.tps<18 || m.mspt>50);
// [Sync] Derive four slowdown signals from five continuous minutes of measurements.
export function features(rows) {
  const last=rows.at(-1);
  // Without a launch identifier the service cannot establish a continuous training window.
  if (!last?.worldSession) return;
  const end=time(last);
  let i=rows.length-1;
  for(;i>=0;i--){
    if(!valid(rows[i]) || i<rows.length-1 && !continuous(rows[i],rows[i+1]))return;
    if(end-time(rows[i])>=300000)break;
  }
  if(i<0)return;
  const current=mean(rows,rows.length-1);
  let earlier=rows.length-1;
  while(time(rows[earlier])>end-270000)earlier--;
  const start=mean(rows,earlier,end-270000);
  if(!start)return;
  const slopeScale=300000/270000;
  return {current,x:[20-current.tps,current.mspt,(start.tps-current.tps)*slopeScale,(current.mspt-start.mspt)*slopeScale]};
}
// [Sync] Calculate slowdown risk using the learned weights or the trend baseline.
export function score(x,m){
  if(m){
    const parts=x.map((v,j)=>(v-m.center[j])/m.scale[j]*m.weights[j]);
    return {score:sigmoid(m.bias+parts.reduce((a,b)=>a+b,0)),parts};
  }
  // Project a linear trend five minutes forward. A boundary crossing gives a score of 0.8.
  const tps=(x[0]+x[2]-2)/0.5, mspt=(x[1]+x[3]-50)/5;
  return {score:sigmoid(Math.log(4)+Math.max(tps,mspt)),
    parts:tps>=mspt?[x[0]/0.5,0,x[2]/0.5,0]:[0,x[1]/5,0,x[3]/5]};
}
// [Sync] Distinguish stale data and active degradation from an eligible five-minute forecast.
export function forecast(rows,s,model=null,now=Date.now()){
  const last=rows.at(-1),t=last&&time(last);
  const base={modelVersion:model?.version||'trend-1',horizonMinutes:5,observedAt:last?.timestamp,
    generatedAt:new Date(now).toISOString(),interpretation:'Experimental slowdown score',threshold:s.threshold/100};
  if(!last || now-t>=last.intervalSeconds*3000 || t>now+1000)return {...base,state:'offline'};
  if(s.loader!==last.platform || s.minecraft_version!==last.minecraftVersion)return {...base,state:'version_mismatch'};
  const f=features(rows);
  if(!f)return {...base,state:'collecting'};
  if(bad(f.current)){
    let n=rows.length-1;
    while(t-time(rows[n])<30000 && bad(mean(rows,n)))n--;
    return {...base,current:f.current,state:bad(mean(rows,n))?'degraded':'observing'};
  }
  const r=score(f.x,model);
  return {...base,state:'ready',current:f.current,score:r.score,elevated:r.score>=base.threshold,
    signals:signals.map((name,i)=>({name,value:f.x[i],contribution:r.parts[i]}))};
}
// Onsets are determined retrospectively after 30 seconds of continuous threshold crossings.
// [Sync] Count each sustained slowdown once and record its starting time.
export function onsets(rows) {
  let since=null,confirmed=false;
  const out=[];
  for(let i=0;i<rows.length;i++) {
    if(!bad(mean(rows,i))){since=null; confirmed=false;continue;}
    since??=time(rows[i]);
    if(!confirmed && time(rows[i])-since>=30000){out.push(since);confirmed=true;}
  }
  return out;
}
// [Sync] Check the candidate schema, numeric parameters and model limits.
export function modelValid(m) {
  // [Sync] Reject nonfinite or excessively large model parameters.
  const small=x=>Number.isFinite(x)&&Math.abs(x)<=10000;
  return m?.schema===schema && /^[a-f0-9]{64}$/.test(m.dataset) && small(m.bias) &&
    ['weights','center','scale'].every(k=>Array.isArray(m[k]) && m[k].length===4 && m[k].every(small)) &&
    m.scale.every(v=>v>=1e-6) && ['validation','test'].every(k=>{
      const r=m[k];
      return r && ['events','warnings','matched','sessions','windows','positives'].every(x=>Number.isSafeInteger(r[x]) && r[x]>=0) &&
        r.sessions>0 && r.positives>0 && r.positives<r.windows && r.events>0 && r.warnings>0 &&
        r.matched<=Math.min(r.events,r.warnings) && r.matched/r.events>=.8 && r.matched/r.warnings>=.8;
    });
}

// Keep only the evaluation fields the owner can review. Earlier reports contain counts alone.
// [Sync] Check the reported evaluation metrics and confidence intervals.
export function reviewMetrics(r) {
  const counts=['events','warnings','matched','sessions','windows','positives'];
  if (!r || !counts.every(key=>Number.isSafeInteger(r[key]) && r[key]>=0) ||
      !r.sessions || r.matched>Math.min(r.events,r.warnings) || r.positives>r.windows ||
      r.warnings>r.windows) return null;
  const summary=Object.fromEntries(counts.map(key=>[key,r[key]]));
  if (r.normalHours!==undefined) {
    if (!Number.isFinite(r.normalHours) || r.normalHours<=0) return null;
    summary.normalHours=r.normalHours;
  }
  const lead=r.leadSeconds;
  if (lead && r.matched) {
    if (![lead.p10,lead.p50,lead.p90].every(v=>Number.isFinite(v) && v>0 && v<=300) ||
        lead.p10>lead.p50 || lead.p50>lead.p90) return null;
    summary.leadSeconds={p10:lead.p10,p50:lead.p50,p90:lead.p90};
  }
  const ci=r.uncertainty95;
  if (ci) {
    // [Sync] Check the format of an optional confidence interval.
    const interval = a => a===null || (Array.isArray(a) && a.length===2 &&
      a.every(v=>Number.isFinite(v) && v>=0 && v<=1) && a[0]<=a[1]);
    if (r.sessions<2 || ci.method!=='launch-percentile-bootstrap' || ci.draws!==1000 ||
        !interval(ci.precision) || !interval(ci.recall)) return null;
    summary.uncertainty95={method:ci.method,draws:ci.draws,precision:ci.precision,recall:ci.recall};
  }
  return summary;
}
// ★ Core | Check continuous samples, derive four features and score five-minute slowdown risk.
