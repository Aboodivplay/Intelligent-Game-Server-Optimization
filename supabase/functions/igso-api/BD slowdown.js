// Shared by the live service and the offline trainer. Times are capture times.
export const schema='igso-slowdown-1';  // Set schema to “igso-slowdown-1”.
// Set signals to a list containing “TPS deficit”, “Tick duration”, “TPS decline”, “Tick duration increase”.
export const signals=['TPS deficit','Tick duration','TPS decline','Tick duration increase'];
// [Sync] Map a bounded model input to a score between zero and one.
export const sigmoid=x=>1/(1+Math.exp(-Math.max(-40,Math.min(40,x))));
// [Sync] Convert the sample timestamp to milliseconds.
export const time=r=>Date.parse(r.timestamp);
// [Sync] Check that adjacent samples belong to one launch and fit the allowed time gap.
export function continuous(a,b) {
  const dt=time(b)-time(a);  // Calculate their capture-time separation in milliseconds.
  return dt>0 && dt<=b.intervalSeconds*1600+250 &&  // Require forward time and enforce the cadence-based gap limit.
    // Require the same interval, world launch, loader and game version.
    ['intervalSeconds','worldSession','platform','minecraftVersion'].every(k=>a[k]===b[k]);
}  // End this block in continuous().
// [Sync] Check that timestamps and measurements are usable for inference.
export function valid(r) {
  // Return logical expression and list.every(…) and r.cpu is at most 100 and r.memory is at most 100 and r.tps is at most 20 to the caller.
  return Number.isFinite(time(r)) && Number.isInteger(r.intervalSeconds) && r.intervalSeconds>=1 && r.intervalSeconds<=5 &&
    // Check whether all entries pass on list using a callback receiving k.
    ['tps','mspt','cpu','memory','players','entities'].every(k=>Number.isFinite(r[k]) && r[k]>=0) &&
    r.cpu<=100 && r.memory<=100 && r.tps<=20;  // Combine the surrounding condition with r.cpu<=100 && r.memory<=100 && r.tps<=20.
}  // End this block in valid().
// Means use actual samples in the half-open interval (t-30s,t].
// [Sync] Average TPS and tick time over the previous 30 seconds of readings.
export function mean(rows,i,t=time(rows[i])) {
  let count=0,tps=0,mspt=0;  // Set count to 0. Set tps to 0. Set mspt to 0.
  for(let n=i;n>=0;n--) {  // Run the loop while n is at least 0. Set n to i.
    // Run this branch if t minus time(rows[n]) is at least 30000. Return an object with tps, mspt to the caller.
    if(t-time(rows[n])>=30000) return {tps:tps/count,mspt:mspt/count};
    tps+=rows[n].tps; mspt+=rows[n].mspt; count++;  // Add to tps using rows[n].tps. Add to mspt using rows[n].mspt. Increase count by one.
  }  // End this block in mean().
  return null;  // Signal that no usable result is available to the caller.
}  // End this block in mean().
// [Sync] Detect average TPS below 18 or average tick time above 50 ms.
export const bad=m=>!!m && (m.tps<18 || m.mspt>50);
// [Sync] Derive four slowdown signals from five continuous minutes of measurements.
export function features(rows) {
  const last=rows.at(-1);  // Set last to rows.at(the negative of 1). Read an entry at the index on rows using the negative of 1.
  // Without a launch identifier the service cannot establish a continuous training window.
  if (!last?.worldSession) return;  // Run this branch if the negation of last.worldSession. Exit this function immediately without a result.
  const end=time(last);  // Set end to time(last).
  let i=rows.length-1;  // Set i to rows.length minus 1.
  for(;i>=0;i--){  // Run the loop while i is at least 0.
    // Run this branch if the negation of valid(rows[i]) or i is below rows.length minus 1 and the negation of continuous(rows[i], rows[i+1]).
    if(!valid(rows[i]) || i<rows.length-1 && !continuous(rows[i],rows[i+1]))return;
    // Run this branch if end minus time(rows[i]) is at least 300000. Exit the current loop or switch at this point.
    if(end-time(rows[i])>=300000)break;
  }  // End this block in features().
  if(i<0)return;  // Run this branch if i is below 0. Exit this function immediately without a result.
  const current=mean(rows,rows.length-1);  // Set current to mean(rows, rows.length minus 1).
  let earlier=rows.length-1;  // Set earlier to rows.length minus 1.
  while(time(rows[earlier])>end-270000)earlier--;  // Repeat the loop while time(rows[earlier]) is above end minus 270000. Decrease earlier by one.
  const start=mean(rows,earlier,end-270000);  // Set start to mean(rows, earlier, end minus 270000).
  if(!start)return;  // Run this branch if the negation of start. Exit this function immediately without a result.
  const slopeScale=300000/270000;  // Set slopeScale to 300000 divided by 270000.
  // Return an object with current, x to the caller.
  return {current,x:[20-current.tps,current.mspt,(start.tps-current.tps)*slopeScale,(current.mspt-start.mspt)*slopeScale]};
}  // End this block in features().
// [Sync] Calculate slowdown risk using the learned weights or the trend baseline.
export function score(x,m){
  if(m){  // Run this branch if m.
    // Set parts to x.map(a callback receiving v, j). Transform each entry on x using a callback receiving v, j.
    const parts=x.map((v,j)=>(v-m.center[j])/m.scale[j]*m.weights[j]);
    return {score:sigmoid(m.bias+parts.reduce((a,b)=>a+b,0)),parts};  // Return an object with score, parts to the caller.
  }  // End this block in score().
  // Project a linear trend five minutes forward. A boundary crossing gives a score of 0.8.
  // Set tps to x[0] plus x[2] minus 2 divided by 0.5. Set mspt to x[1] plus x[3] minus 50 divided by 5.
  const tps=(x[0]+x[2]-2)/0.5, mspt=(x[1]+x[3]-50)/5;
  return {score:sigmoid(Math.log(4)+Math.max(tps,mspt)),  // Return an object with score, parts to the caller.
    // Set the parts field to a list containing x[0] divided by 0.5, 0, x[2] divided by 0.5 when tps is at least mspt, otherwise a list containing 0, x[1] divided by 5, x[3] divided by 5.
    parts:tps>=mspt?[x[0]/0.5,0,x[2]/0.5,0]:[0,x[1]/5,0,x[3]/5]};
}  // End this block in score().
// [Sync] Distinguish stale data and active degradation from an eligible five-minute forecast.
export function forecast(rows,s,model=null,now=Date.now()){
  const last=rows.at(-1),t=last&&time(last);  // Get the latest sample and its capture time.
  // Record the selected model, forecast horizon and observation time.
  const base={modelVersion:model?.version||'trend-1',horizonMinutes:5,observedAt:last?.timestamp,
    // Add the generation time, score description and configured threshold.
    generatedAt:new Date(now).toISOString(),interpretation:'Experimental slowdown score',threshold:s.threshold/100};
  // Return offline for missing, stale or implausibly future data.
  if(!last || now-t>=last.intervalSeconds*3000 || t>now+1000)return {...base,state:'offline'};
  // Stop if this server expects a different loader or game version.
  if(s.loader!==last.platform || s.minecraft_version!==last.minecraftVersion)return {...base,state:'version_mismatch'};
  const f=features(rows);  // Compute the input features from the eligible sample history.
  if(!f)return {...base,state:'collecting'};  // Show collecting until a usable feature window exists.
  if(bad(f.current)){  // Run this branch if bad(f.current).
    let n=rows.length-1;  // Set n to rows.length minus 1.
    // Repeat the loop while t minus time(rows[n]) is below 30000 and bad(mean(rows, n)). Decrease n by one.
    while(t-time(rows[n])<30000 && bad(mean(rows,n)))n--;
    return {...base,current:f.current,state:bad(mean(rows,n))?'degraded':'observing'};  // Return an object with base, current, state to the caller.
  }  // End this block in forecast().
  const r=score(f.x,model);  // Set r to score(f.x, model).
  // Return an object with base, state, current, score, elevated, signals to the caller.
  return {...base,state:'ready',current:f.current,score:r.score,elevated:r.score>=base.threshold,
    // Set the signals field to signals.map(a callback receiving name, i).
    signals:signals.map((name,i)=>({name,value:f.x[i],contribution:r.parts[i]}))};
}  // End this block in forecast().
// Onsets are determined retrospectively after 30 seconds of continuous threshold crossings.
// [Sync] Count each sustained slowdown once and record its starting time.
export function onsets(rows) {
  let since=null,confirmed=false;  // Set since to null. Set confirmed to false.
  const out=[];  // Set out to an empty array.
  for(let i=0;i<rows.length;i++) {  // Run the loop while i is below rows.length. Set i to 0.
    // Run this branch if the negation of bad(mean(rows, i)). Set since to null. Set confirmed to false. Skip the rest of this iteration and advance the loop.
    if(!bad(mean(rows,i))){since=null; confirmed=false;continue;}
    since??=time(rows[i]);  // Fill a missing value for since using time(rows[i]).
    // Run this branch if the negation of confirmed and time(rows[i]) minus since is at least 30000. Append to the array on out using since. Set confirmed to true.
    if(!confirmed && time(rows[i])-since>=30000){out.push(since);confirmed=true;}
  }  // End this block in onsets().
  return out;  // Return out to the caller.
}  // End this block in onsets().
// [Sync] Check the candidate schema, numeric parameters and model limits.
export function modelValid(m) {
  // [Sync] Reject nonfinite or excessively large model parameters.
  const small=x=>Number.isFinite(x)&&Math.abs(x)<=10000;
  // Return logical expression and small(…) and list.every(callback) and m.scale.every(a callback receiving v) and list.every(a callback receiving k) to the caller.
  return m?.schema===schema && /^[a-f0-9]{64}$/.test(m.dataset) && small(m.bias) &&
    // Check whether all entries pass on list using a callback receiving k.
    ['weights','center','scale'].every(k=>Array.isArray(m[k]) && m[k].length===4 && m[k].every(small)) &&
    m.scale.every(v=>v>=1e-6) && ['validation','test'].every(k=>{  // Check whether all entries pass on m.scale using a callback receiving v.
      const r=m[k];  // Set r to m[k].
      // Return logical expression and r.warnings>0 and r.matched is at most Math.min(…) and r.matched divided by r.events is at least 0.8 and r.matched divided by r… to the caller.
      return r && ['events','warnings','matched','sessions','windows','positives'].every(x=>Number.isSafeInteger(r[x]) && r[x]>=0) &&
        // Combine the surrounding condition with r.sessions>0 && r.positives>0 && r.positives<r.windows && r.events>0 && r.warnings>0 &&.
        r.sessions>0 && r.positives>0 && r.positives<r.windows && r.events>0 && r.warnings>0 &&
        // Take the smallest supplied value on Math using r.events, r.warnings.
        r.matched<=Math.min(r.events,r.warnings) && r.matched/r.events>=.8 && r.matched/r.warnings>=.8;
    });  // End the callback in modelValid().
}  // End this block in modelValid().

// Keep only the evaluation fields the owner can review. Earlier reports contain counts alone.
// [Sync] Check the reported evaluation metrics and confidence intervals.
export function reviewMetrics(r) {
  // Set counts to a list containing “events”, “warnings”, “matched”, “sessions” and 2 more.
  const counts=['events','warnings','matched','sessions','windows','positives'];
  // Run this branch if logical expression or unary expression or r.matched is above Math.min(…) or r.positives is above r.windows or r.warnings is above r.windows.
  if (!r || !counts.every(key=>Number.isSafeInteger(r[key]) && r[key]>=0) ||
      // Take the smallest supplied value on Math using r.events, r.warnings.
      !r.sessions || r.matched>Math.min(r.events,r.warnings) || r.positives>r.windows ||
      r.warnings>r.windows) return null;  // Return null to the caller.
  const summary=Object.fromEntries(counts.map(key=>[key,r[key]]));  // Set summary to Object.fromEntries(counts.map(a callback receiving key)).
  if (r.normalHours!==undefined) {  // Run this branch if r.normalHours differs in type or value from undefined.
    // Run this branch if the negation of Number.isFinite(r.normalHours) or r.normalHours is at most 0. Return null to the caller.
    if (!Number.isFinite(r.normalHours) || r.normalHours<=0) return null;
    summary.normalHours=r.normalHours;  // Set summary.normalHours to r.normalHours.
  }  // End this block in reviewMetrics().
  const lead=r.leadSeconds;  // Set lead to r.leadSeconds.
  if (lead && r.matched) {  // Run this branch if lead and r.matched.
    // Run this branch if the negation of list.every(callback) or lead.p10 is above lead.p50 or lead.p50 is above lead.p90.
    if (![lead.p10,lead.p50,lead.p90].every(v=>Number.isFinite(v) && v>0 && v<=300) ||
        lead.p10>lead.p50 || lead.p50>lead.p90) return null;  // Return null to the caller.
    summary.leadSeconds={p10:lead.p10,p50:lead.p50,p90:lead.p90};  // Set summary.leadSeconds to an object with p10, p50, p90.
  }  // End this block in reviewMetrics().
  const ci=r.uncertainty95;  // Set ci to r.uncertainty95.
  if (ci) {  // Run this branch if ci.
    // [Sync] Check the format of an optional confidence interval.
    const interval = a => a===null || (Array.isArray(a) && a.length===2 &&
      a.every(v=>Number.isFinite(v) && v>=0 && v<=1) && a[0]<=a[1]);  // Check whether all entries pass on a using a callback receiving v.
    // Run this branch if r.sessions<2 or ci.method!==launch-percentile-bootstrap or ci.draws differs in type or value from 1000 or the negation of interval(ci.precision) or t….
    if (r.sessions<2 || ci.method!=='launch-percentile-bootstrap' || ci.draws!==1000 ||
        !interval(ci.precision) || !interval(ci.recall)) return null;  // Return null to the caller.
    // Set summary.uncertainty95 to an object with method, draws, precision, recall.
    summary.uncertainty95={method:ci.method,draws:ci.draws,precision:ci.precision,recall:ci.recall};
  }  // End this block in reviewMetrics().
  return summary;  // Return summary to the caller.
}  // End this block in reviewMetrics().
// ★ Core | Check continuous samples, derive four features and score five-minute slowdown risk.
