import {receiptMessage} from './FD live-checks.js'; // # Give the owner a readable explanation of the latest result.
import { recordsCsv } from './FD record-export.js';
import {api,escapeHtml as safe,download} from './FD api.js?v=accounts-live-22';

// [Sync] Format a timestamp for the local display.
const stamp=t=>t?safe(new Date(t).toLocaleString()):'—';
// [Sync] Convert a finite fractional score to a percentage.
const pct=s=>Number.isFinite(s)?(s*100).toFixed(1)+'%':'—';
const states={degraded:'Sustained slowdown in progress',observing:'Threshold crossed · checking duration',
  offline:'Waiting for live data',collecting:'Collecting five continuous minutes',version_mismatch:'Check the selected game version'};

// [Sync] Describe the measured inputs associated with the slowdown score.
export function signals(f){
  if(!f?.signals?.length)return '';
  const rows=f.signals.filter(x=>x.contribution>0).sort((a,b)=>b.contribution-a.contribution).slice(0,3);
  return rows.length?'<p>Signals raising the score · '+rows.map(x=>safe(x.name)+' ('+x.value.toFixed(2)+')').join(' · ')+'</p>'+
    '<small>These model contributions describe associations. Confirm the cause in the game.</small>':'';
}
// [Sync] Render the forecast state, threshold and available slowdown signals.
export function slowdown(f){
  const ready=f?.state==='ready';
  return '<section class="panel panel-pad"><span class="tag '+(f?.elevated?'amber':'')+'">SLOWDOWN · 5 MIN</span><h2>'+
    (ready?(f.elevated?'Warning · ':'')+pct(f.score)+' experimental score':states[f?.state]||'Waiting for the slowdown forecast')+
    '</h2><p>IGSO checks whether the 30-second average falls below 18 TPS or exceeds 50 ms per tick for 30 continuous seconds.</p>'+
    (f?.current?'<p>Current averages · '+f.current.tps.toFixed(2)+' TPS · '+f.current.mspt.toFixed(1)+' ms</p>':'')+
    (ready?'<p>Threshold '+pct(f.threshold)+' · An uncalibrated score measures relative risk.</p>'+signals(f):'')+
    (f?'<p style="overflow-wrap:anywhere">Model '+safe(f.modelVersion)+' · Generated '+stamp(f.generatedAt)+' · Sample '+stamp(f.observedAt)+'</p>':'')+'</section>';
}

// [Sync] Build an action control with its operation and enabled state.
const btn=(op,label,enabled=true)=>'<button class="button small" type="button" data-op="'+op+'" '+(enabled?'':'disabled')+'>'+label+'</button>';
// [Sync] Render a numeric policy field with minimum and maximum values.
const field=(name,label,v,min,max)=>'<label>'+label+'<input name="'+name+'" type="number" required min="'+min+'" max="'+max+'" value="'+v+'"></label>';
// [Sync] Check for new crash files and send the permitted diagnostic fields.
const check=(k,label,v)=>'<label><input type="checkbox" name="'+k+'" '+(v?'checked':'')+'> '+label+'</label>';
// [Sync] Summarize the model evaluation results for the owner.
function report(m){
  if(!m)return '';
  const names={candidate:'Candidate',trend:'Trend baseline',currentCondition:'Current-condition baseline'};
  return '<p style="overflow-wrap:anywhere">Candidate '+safe(m.version)+' · Dataset '+safe(m.dataset)+'</p>'+
    ['validation','test'].map(key=>{
      const r=m[key];
      const rows=[['candidate',r], ...Object.entries(r.baselines||{})].map(([name,v])=>{
        const f1=v.events+v.warnings ? 2*v.matched/(v.events+v.warnings) : null;
        return '<p><b>'+safe(names[name]||name)+'</b> · Precision '+pct(v.matched/v.warnings)+' · Recall '+
          pct(v.matched/v.events)+' · F1 '+pct(f1)+'</p>';
      }).join('');
      const rates=r.normalHours>0 ? '<p>'+((r.warnings-r.matched)/r.normalHours).toFixed(2)+
        ' false alerts per eligible normal server-hour.</p>' : '';
      const lead=r.leadSeconds ? '<p>Warning lead time · 10th percentile '+Math.round(r.leadSeconds.p10)+
        ' s · Median '+Math.round(r.leadSeconds.p50)+' s · 90th percentile '+Math.round(r.leadSeconds.p90)+' s</p>' : '';
      const ci=r.uncertainty95;
      // [Sync] Format the lower and upper bounds of an evaluation interval.
      const interval=pair=>pair?pair.map(pct).join('–'):'Unavailable';
      const uncertainty=ci?'<p>95% intervals across launches · Precision '+interval(ci.precision)+
        ' · Recall '+interval(ci.recall)+'</p>':(r.sessions===1?'<p>One launch in this split. Between-launch uncertainty is unavailable.</p>':'');
      return '<h3>'+(key==='validation'?'Validation':'Held-out test')+'</h3><p>'+r.sessions+' launches · '+
        r.events+' eligible events · '+r.positives+' of '+r.windows+' windows precede an event.</p>'+rows+rates+lead+uncertainty;
    }).join('');
}
// [Sync] Build the remediation panel from the current policy and action state.
export function render(d){
  const p=d.policy,a=d.actions[0],busy=['sent','proposed','unknown','approved'].includes(a?.status);
  const hint=!d.fresh?'Waiting for current telemetry.':p.distance==null?'This connection supports monitoring. Distance control requires a host-paired Forge 1.20.1 dedicated server.':
    d.override?'Override is active. Pending changes are blocked.':!p.enabled?'Review the bounds and enable distance controls for this launch.':
    a?.status==='unknown'?'Receipt missing. Verify in game. Further changes are blocked until a receipt arrives or the world restarts.':
    !d.eligible?'Check cooldown, bounds, version and sample interval.':'Ready for review.';
  return '<section class="panel panel-pad"><span class="tag">OWNER REVIEW · LIVE</span><h2>Simulation distance</h2><p>'+hint+'</p>'+
    '<p>Last observed '+(p.distance??'—')+' chunks · '+stamp(p.observed)+' · '+p.gap_count+' sampling gaps</p>'+
    '<p role="status"><strong>'+safe(receiptMessage(a))+'</strong></p>'+ // # Separate approval from confirmation in the game.
    '<p>Changes last for this launch. Restarting reloads server.properties. Override cancels changes awaiting dispatch. A sent change may still finish.</p>'+
    '<div class="actions">'+btn('reduce','Propose one chunk less',d.eligible&&!busy&&!p.restore&&p.distance>p.lo)+btn('restore','Propose restoration',d.eligible&&!busy&&p.restore!=null)+btn('view','Refresh')+'</div>'+
    (a?'<h3>Request #'+a.id+' · '+a.status+'</h3><p>'+a.before_value+' → '+a.requested+' chunks · Observed result '+(a.actual??'—')+' · Expires '+stamp(a.expires)+'</p>':'')+
    (a?.status==='proposed'?'<div class="actions">'+btn('approve','Approve this change',d.eligible)+btn('reject','Reject')+'</div>':'')+
    '<details><summary>Decision history ('+d.actions.length+')</summary>'+d.actions.map(x=>'<p>#'+x.id+' · '+x.kind+' · '+x.status+' · '+x.before_value+' → '+x.requested+' · '+stamp(x.created)+'</p>').join('')+'</details></section>'+
    '<section class="panel panel-pad"><h2>Slowdown alerts</h2>'+(d.alerts.length?d.alerts.map(x=>'<details><summary>'+stamp(x.observed)+' · '+pct(x.forecast.score)+' · '+(x.closed?'Closed':'Latest episode')+'</summary>'+slowdown(x.forecast)+'</details>').join(''):'<p>No recorded episodes.</p>')+'</section>'+
    '<section class="panel panel-pad"><details><summary>Sampling and intervention policy</summary><form id="bounds"><div class="field-grid">'+
    field('cadence','Sample interval (s)',p.cadence??1,1,5)+field('cooldown','Action cooldown (s)',p.cooldown,30,3600)+
    field('lo','Minimum chunks',p.lo,4,9)+field('hi','Maximum chunks',p.hi,5,10)+'</div>'+
    check('enabled','Allow distance changes for this launch',p.enabled)+check('automatic','Automatically reduce one chunk on a new slowdown alert',p.automatic)+
    '<p>Automatic mode requires a verified reduction and restoration in this launch, a promoted model, and an 80% threshold. A restoration must be reviewed manually.</p><button class="button">Save controls</button></form></details>'+
    '<details><summary>Slowdown model review</summary><p>Active model · '+safe(p.model?.version||'trend-1')+'</p><p>Upload a candidate trained with ml/BD slowdown.mjs. Verify its dataset and evaluation independently before promotion. The report is supplied by the owner.</p>'+
    '<label>Candidate JSON<input type="file" accept=".json" id="candidate"></label>'+btn('candidate','Stage candidate')+report(p.candidate)+
    btn('promote','Promote reviewed candidate',!!p.candidate)+btn('baseline','Restore trend baseline',!!p.model)+'</details>'+
    '<details><summary>Export server records</summary><label>Records<select name="kind">'+['telemetry','forecasts','actions','alerts'].map(k=>'<option>'+k+'</option>').join('')+'</select></label>'+
    field('days','Days of history',1,1,90)+'<p>Up to 30 days, or 90 for actions. Larger exports are split into files of 10,000 records.</p>'+btn('json','Download JSON')+btn('csv','Download CSV')+'</details></section>';
}
// [Async] Bind the owner controls and load their initial state.
export async function mount(root,id){
  if(!root||!id)return;
  const path='/servers/'+encodeURIComponent(id);
  let d,busy=false,timer,expiry; // # Keep the expiry clock separate from the polling clock.
  // [Sync] Disable actions when the last policy response is too old to use.
  function expireButtons(){ // # Stop changes when a slow connection leaves the last policy on screen.
    if(!root.isConnected||!d)return; // # Ignore a panel that has been closed or reset.
    for(const button of view.querySelectorAll('[data-op=approve],[data-op=reduce],[data-op=restore]')){ // # Only lock changes that require current readings.
      button.disabled=true; // # Keep rejection and refresh available to the owner.
    } // # Finish locking the three distance actions.
    msg.textContent='Reading expired. Refresh to check the current distance.'; // # Explain why approval is unavailable.
  } // # End the independent expiry check.
  root.style.overflowWrap='anywhere';
  root.innerHTML='<p role="status">Loading controls…</p><div></div>';
  const [msg,view]=root.children;
  // [Async] Drain the queue on the worker thread and retry the same payload when needed.
  async function run(op,arg={}){
    if(busy||!root.isConnected)return;
    busy=true;clearTimeout(timer);msg.textContent='';
    try{
      if(['csv','json'].includes(op)){
        const kind=root.querySelector('[name=kind]').value,days=Number(root.querySelector('[name=days]').value);
        let rows=[],before=null,part=0,total=0;
        const name=kind+'-'+id+'-'+Date.now();
        do{
          const page=await api(path+'/records?kind='+kind+'&days='+days+(before?'&before='+before:''));
          if(!root.isConnected)return;
          rows.push(...page.rows);total+=page.rows.length;before=page.next;
          if(rows.length && (!before||rows.length>=10000)){
            download(name+'-'+(++part)+'.'+op,op==='csv'?recordsCsv(rows):JSON.stringify(rows),op==='csv'?'text/csv':'application/json');rows=[];
          }
          msg.textContent=total+' records read · '+part+' downloads prepared.';
        }while(before);
        return;
      }
      if(op==='candidate'){
        const file=root.querySelector('#candidate').files[0];
        if(!file||file.size>120000)throw Error('Select a candidate JSON under 120 KB.');
        arg=JSON.parse(await file.text());
      }
      if(op==='promote')arg.version=d.policy.candidate.version;
      if(['approve','reject'].includes(op))arg.id=d.actions[0].id;
      if(['policy','reduce','restore'].includes(op))arg.session=d.policy.session;
      if(op!=='view')await api(path+'/controls',{method:'POST',body:JSON.stringify({op,arg})});
      const data=await api(path+'/controls');
      if(!root.isConnected)return;
      if(!data.policy)throw Error('Control policy unavailable.');
      d=data;view.innerHTML=render(d);
      clearTimeout(expiry); // # Retire the previous reading's timer after a successful refresh.
      if(d.eligible && d.policy.observed){ // # Only currently actionable requests need an expiry timer.
        const remaining=Date.parse(d.policy.observed)+3000*(d.policy.cadence||1)-Date.now(); // # Match the three-interval freshness rule.
        if(remaining>0)expiry=setTimeout(expireButtons,remaining); // # Expire the controls even if the next request stalls.
        else expireButtons(); // # A late response cannot renew an old permission.
      } // # End the policy freshness check.
      view.querySelector('#bounds').onsubmit=e=>{
        e.preventDefault();const form=e.currentTarget;
        const v=Object.fromEntries(['lo','hi','cadence','cooldown'].map(k=>[k,Number(form.elements[k].value)]));
        run('policy',{...v,enabled:form.elements.enabled.checked,automatic:form.elements.automatic.checked});
      };
      if(op!=='view')msg.textContent='Saved. Check the request status for its result.';
    }catch(e){ // # Handle failed reads and uncertain writes without resending an action.
      msg.textContent=e.message; // # Explain the problem above the controls.
      if(op==='view'||!d||!['csv','json','candidate'].includes(op)){ // # Leave file selection errors editable.
        d=null; // # Forget the last policy so a retry cannot reuse an old approval.
        view.innerHTML='<p>Refresh to check the latest decision before continuing.</p>'+btn('view','Retry'); // # Offer a read-only retry.
      } // # End the recovery view.
    } // # Finish handling the error.
    finally{
      busy=false;
      // [Sync] Schedule a policy refresh without interrupting an active edit.
      function refresh(){
        if(!root.isConnected)return;
        if(document.hidden||root.querySelector('details[open],:focus-visible')){timer=setTimeout(refresh,3000);return;} // # Preserve an owner's unfinished edits while the expiry check stays active.
        run('view');
      }
      if(d)timer=setTimeout(refresh,d.eligible?1500:3000); // # Refresh active decisions before a one-second feed goes stale.
    }
  }
  view.onclick=e=>{const b=e.target.closest('[data-op]');if(b)run(b.dataset.op);};
  await run('view');
}
// ◆ Feature | Render the remediation panel and submit owner decisions for review or execution.
