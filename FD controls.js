import {receiptMessage} from './FD live-checks.js'; // # Give the owner a readable explanation of the latest result.
import { recordsCsv } from './FD record-export.js';  // Import recordsCsv from FD record-export.js.
import {api,escapeHtml as safe,download} from './FD api.js?v=accounts-live-22';  // Import api,escapeHtml as safe,download from FD api.js.

// [Sync] Format a timestamp for the local display.
const stamp=t=>t?safe(new Date(t).toLocaleString()):'—';
// [Sync] Convert a finite fractional score to a percentage.
const pct=s=>Number.isFinite(s)?(s*100).toFixed(1)+'%':'—';
// Set states to an object with degraded, observing, offline, collecting, version_mismatch.
const states={degraded:'Sustained slowdown in progress',observing:'Threshold crossed · checking duration',
  // Set the offline field to “Waiting for live data”.
  offline:'Waiting for live data',collecting:'Collecting five continuous minutes',version_mismatch:'Check the selected game version'};

// [Sync] Describe the measured inputs associated with the slowdown score.
export function signals(f){
  if(!f?.signals?.length)return '';  // Run this branch if the negation of f.signals.length. Return “” to the caller.
  // Set rows to f.signals.filter(…).sort(…).slice(0, 3). Take a portion of the sequence on f.signals.filter(…).sort(…) using 0, 3.
  const rows=f.signals.filter(x=>x.contribution>0).sort((a,b)=>b.contribution-a.contribution).slice(0,3);
  // Return markup to the caller. Builds paragraph.
  return rows.length?'<p>Signals raising the score · '+rows.map(x=>safe(x.name)+' ('+x.value.toFixed(2)+')').join(' · ')+'</p>'+
    // Builds secondary text. visible text includes “These model contributions describe associations. Confirm the…”.
    '<small>These model contributions describe associations. Confirm the cause in the game.</small>':'';
}  // End this block in signals().
// [Sync] Render the forecast state, threshold and available slowdown signals.
export function slowdown(f){
  const ready=f?.state==='ready';  // Set ready to f.state equals (same type and value) “ready”.
  // Return markup to the caller. Builds section, inline text, section heading. visible text includes “SLOWDOWN · 5 MIN”. styled by .panel, .panel-pad, .tag.
  return '<section class="panel panel-pad"><span class="tag '+(f?.elevated?'amber':'')+'">SLOWDOWN · 5 MIN</span><h2>'+
    // Call pct with f.score.
    (ready?(f.elevated?'Warning · ':'')+pct(f.score)+' experimental score':states[f?.state]||'Waiting for the slowdown forecast')+
    // Builds paragraph. visible text includes “IGSO checks whether the 30-second average falls below 18 TPS…”.
    '</h2><p>IGSO checks whether the 30-second average falls below 18 TPS or exceeds 50 ms per tick for 30 continuous seconds.</p>'+
    // Builds paragraph. visible text includes “Current averages · '+f.current.tps.toFixed(2)+' TPS · '+f.cur…”.
    (f?.current?'<p>Current averages · '+f.current.tps.toFixed(2)+' TPS · '+f.current.mspt.toFixed(1)+' ms</p>':'')+
    // Builds paragraph. visible text includes “Threshold '+pct(f.threshold)+' · An uncalibrated score measur…, '+signals(f):'')+”.
    (ready?'<p>Threshold '+pct(f.threshold)+' · An uncalibrated score measures relative risk.</p>'+signals(f):'')+
    // Builds paragraph. visible text includes “Model '+safe(f.modelVersion)+' · Generated '+stamp(f.generate…”.
    (f?'<p style="overflow-wrap:anywhere">Model '+safe(f.modelVersion)+' · Generated '+stamp(f.generatedAt)+' · Sample '+stamp(f.observedAt)+'</p>':'')+'</section>';
}  // End this block in slowdown().

// [Sync] Build an action control with its operation and enabled state.
const btn=(op,label,enabled=true)=>'<button class="button small" type="button" data-op="'+op+'" '+(enabled?'':'disabled')+'>'+label+'</button>';
// [Sync] Render a numeric policy field with minimum and maximum values.
const field=(name,label,v,min,max)=>'<label>'+label+'<input name="'+name+'" type="number" required min="'+min+'" max="'+max+'" value="'+v+'"></label>';
// [Sync] Check for new crash files and send the permitted diagnostic fields.
const check=(k,label,v)=>'<label><input type="checkbox" name="'+k+'" '+(v?'checked':'')+'> '+label+'</label>';
// [Sync] Summarize the model evaluation results for the owner.
function report(m){
  if(!m)return '';  // Run this branch if the negation of m. Return “” to the caller.
  // Set names to an object with candidate, trend, currentCondition.
  const names={candidate:'Candidate',trend:'Trend baseline',currentCondition:'Current-condition baseline'};
  // Return markup to the caller. Builds paragraph. visible text includes “Candidate '+safe(m.version)+' · Dataset '+safe(m.dataset)+'”.
  return '<p style="overflow-wrap:anywhere">Candidate '+safe(m.version)+' · Dataset '+safe(m.dataset)+'</p>'+
    ['validation','test'].map(key=>{  // Join entries into text on list.map(…) using “”.
      const r=m[key];  // Set r to m[key].
      // Set rows to list.map(…).join(“”). Join entries into text on list.map(…) using “”.
      const rows=[['candidate',r], ...Object.entries(r.baselines||{})].map(([name,v])=>{
        // Set f1 to 2 times v.matched divided by v.events plus v.warnings when v.events plus v.warnings, otherwise null.
        const f1=v.events+v.warnings ? 2*v.matched/(v.events+v.warnings) : null;
        // Return markup to the caller. Builds paragraph, bold text. visible text includes “'+safe(names[name]||name)+', · Precision '+pct(v.matched/v.warnings)+' · Recall '+”.
        return '<p><b>'+safe(names[name]||name)+'</b> · Precision '+pct(v.matched/v.warnings)+' · Recall '+
          pct(v.matched/v.events)+' · F1 '+pct(f1)+'</p>';  // Closes paragraph markup.
      }).join('');  // Finish the callback and join its returned fragments into a single string.
      // Builds paragraph. visible text includes “'+((r.warnings-r.matched)/r.normalHours).toFixed(2)+”.
      const rates=r.normalHours>0 ? '<p>'+((r.warnings-r.matched)/r.normalHours).toFixed(2)+
        ' false alerts per eligible normal server-hour.</p>' : '';  // Closes paragraph markup.
      // Builds paragraph. visible text includes “Warning lead time · 10th percentile '+Math.round(r.leadSecond…”.
      const lead=r.leadSeconds ? '<p>Warning lead time · 10th percentile '+Math.round(r.leadSeconds.p10)+
        // Closes paragraph markup.
        ' s · Median '+Math.round(r.leadSeconds.p50)+' s · 90th percentile '+Math.round(r.leadSeconds.p90)+' s</p>' : '';
      const ci=r.uncertainty95;  // Set ci to r.uncertainty95.
      // [Sync] Format the lower and upper bounds of an evaluation interval.
      const interval=pair=>pair?pair.map(pct).join('–'):'Unavailable';
      // Builds paragraph. visible text includes “95% intervals across launches · Precision '+interval(ci.preci…”.
      const uncertainty=ci?'<p>95% intervals across launches · Precision '+interval(ci.precision)+
        // Builds paragraph. visible text includes “':(r.sessions===1?', One launch in this split. Between-launch uncertainty is unava…”.
        ' · Recall '+interval(ci.recall)+'</p>':(r.sessions===1?'<p>One launch in this split. Between-launch uncertainty is unavailable.</p>':'');
      return '<h3>'+(key==='validation'?'Validation':'Held-out test')+'</h3><p>'+r.sessions+' launches · '+  // Return markup to the caller.
        // Closes paragraph markup. visible text includes “'+rows+rates+lead+uncertainty;”.
        r.events+' eligible events · '+r.positives+' of '+r.windows+' windows precede an event.</p>'+rows+rates+lead+uncertainty;
    }).join('');  // Finish the callback and join its returned fragments into a single string.
}  // End this block in report().
// [Sync] Build the remediation panel from the current policy and action state.
export function render(d){
  // Set p to d.policy. Set a to d.actions[0]. Set busy to list.includes(a.status). Check membership on list using a.status.
  const p=d.policy,a=d.actions[0],busy=['sent','proposed','unknown','approved'].includes(a?.status);
  // Set hint to “Waiting for current telemetry.” when the negation of d.fresh, otherwise “This connection supports monitoring.
  const hint=!d.fresh?'Waiting for current telemetry.':p.distance==null?'This connection supports monitoring. Distance control requires a host-paired Forge 1.20.1 dedicated server.':
    // Choose “Override is active.
    d.override?'Override is active. Pending changes are blocked.':!p.enabled?'Review the bounds and enable distance controls for this launch.':
    // Choose “Receipt missing.
    a?.status==='unknown'?'Receipt missing. Verify in game. Further changes are blocked until a receipt arrives or the world restarts.':
    // Choose “Check cooldown, bounds, version and sample interval.” when the negation of d.eligible, otherwise “Ready for review.”.
    !d.eligible?'Check cooldown, bounds, version and sample interval.':'Ready for review.';
  // Return markup to the caller.
  return '<section class="panel panel-pad"><span class="tag">OWNER REVIEW · LIVE</span><h2>Simulation distance</h2><p>'+hint+'</p>'+
    // Builds paragraph. visible text includes “Last observed '+(p.distance??'—')+' chunks · '+stamp(p.observ…”.
    '<p>Last observed '+(p.distance??'—')+' chunks · '+stamp(p.observed)+' · '+p.gap_count+' sampling gaps</p>'+
    '<p role="status"><strong>'+safe(receiptMessage(a))+'</strong></p>'+ // # Separate approval from confirmation in the game.
    // Builds paragraph. visible text includes “Changes last for this launch. Restarting reloads server.prope…”.
    '<p>Changes last for this launch. Restarting reloads server.properties. Override cancels changes awaiting dispatch. A sent change may still finish.</p>'+
    // Builds container. styled by .actions.
    '<div class="actions">'+btn('reduce','Propose one chunk less',d.eligible&&!busy&&!p.restore&&p.distance>p.lo)+btn('restore','Propose restoration',d.eligible&&!busy&&p.restore!=null)+btn('view','Refresh')+'</div>'+
    // Builds subheading, paragraph. visible text includes “Request #'+a.id+' · '+a.status+', '+a.before_value+' → '+a.requested+' chunks · Observed result…”.
    (a?'<h3>Request #'+a.id+' · '+a.status+'</h3><p>'+a.before_value+' → '+a.requested+' chunks · Observed result '+(a.actual??'—')+' · Expires '+stamp(a.expires)+'</p>':'')+
    // Builds container. visible text includes “'+btn('approve','Approve this change',d.eligible)+btn('reject…”. styled by .actions.
    (a?.status==='proposed'?'<div class="actions">'+btn('approve','Approve this change',d.eligible)+btn('reject','Reject')+'</div>':'')+
    // Builds expandable panel, expand/collapse control, paragraph.
    '<details><summary>Decision history ('+d.actions.length+')</summary>'+d.actions.map(x=>'<p>#'+x.id+' · '+x.kind+' · '+x.status+' · '+x.before_value+' → '+x.requested+' · '+stamp(x.created)+'</p>').join('')+'</details></section>'+
    // Builds section, section heading, expandable panel, expand/collapse control, paragraph.
    '<section class="panel panel-pad"><h2>Slowdown alerts</h2>'+(d.alerts.length?d.alerts.map(x=>'<details><summary>'+stamp(x.observed)+' · '+pct(x.forecast.score)+' · '+(x.closed?'Closed':'Latest episode')+'</summary>'+slowdown(x.forecast)+'</details>').join(''):'<p>No recorded episodes.</p>')+'</section>'+
    // Builds section, expandable panel, expand/collapse control, form, container. DOM hooks: bounds. visible text includes “Sampling and intervention policy”.
    '<section class="panel panel-pad"><details><summary>Sampling and intervention policy</summary><form id="bounds"><div class="field-grid">'+
    // Call field with “cadence”, “Sample interval (s)”, p.cadence or, if null or missing, 1, 1 and 1 more.
    field('cadence','Sample interval (s)',p.cadence??1,1,5)+field('cooldown','Action cooldown (s)',p.cooldown,30,3600)+
    field('lo','Minimum chunks',p.lo,4,9)+field('hi','Maximum chunks',p.hi,5,10)+'</div>'+  // Closes container markup.
    // Call check with “enabled”, “Allow distance changes for this launch”, p.enabled.
    check('enabled','Allow distance changes for this launch',p.enabled)+check('automatic','Automatically reduce one chunk on a new slowdown alert',p.automatic)+
    // Builds paragraph, button. visible text includes “Automatic mode requires a verified reduction and restoration…, Save controls”. styled by .button.
    '<p>Automatic mode requires a verified reduction and restoration in this launch, a promoted model, and an 80% threshold. A restoration must be reviewed manually.</p><button class="button">Save controls</button></form></details>'+
    // Builds expandable panel, expand/collapse control, paragraph.
    '<details><summary>Slowdown model review</summary><p>Active model · '+safe(p.model?.version||'trend-1')+'</p><p>Upload a candidate trained with ml/BD slowdown.mjs. Verify its dataset and evaluation independently before promotion. The report is supplied by the owner.</p>'+
    // Builds form label, input field.
    '<label>Candidate JSON<input type="file" accept=".json" id="candidate"></label>'+btn('candidate','Stage candidate')+report(p.candidate)+
    // Closes expandable panel markup.
    btn('promote','Promote reviewed candidate',!!p.candidate)+btn('baseline','Restore trend baseline',!!p.model)+'</details>'+
    // Builds expandable panel, expand/collapse control, form label, choice list, choice.
    '<details><summary>Export server records</summary><label>Records<select name="kind">'+['telemetry','forecasts','actions','alerts'].map(k=>'<option>'+k+'</option>').join('')+'</select></label>'+
    // Builds paragraph. visible text includes “Up to 30 days, or 90 for actions. Larger exports are split in…, '+btn('json','Download JSON')+btn('csv','Download CSV')+'”.
    field('days','Days of history',1,1,90)+'<p>Up to 30 days, or 90 for actions. Larger exports are split into files of 10,000 records.</p>'+btn('json','Download JSON')+btn('csv','Download CSV')+'</details></section>';
}  // End this block in render().
// [Async] Bind the owner controls and load their initial state.
export async function mount(root,id){
  if(!root||!id)return;  // Run this branch if the negation of root or the negation of id. Exit this function immediately without a result.
  const path='/servers/'+encodeURIComponent(id);  // Set path to “/servers/” plus encodeURIComponent(id).
  let d,busy=false,timer,expiry; // # Keep the expiry clock separate from the polling clock.
  // [Sync] Disable actions when the last policy response is too old to use.
  function expireButtons(){ // # Stop changes when a slow connection leaves the last policy on screen.
    if(!root.isConnected||!d)return; // # Ignore a panel that has been closed or reset.
    for(const button of view.querySelectorAll('[data-op=approve],[data-op=reduce],[data-op=restore]')){ // # Only lock changes that require current readings.
      button.disabled=true; // # Keep rejection and refresh available to the owner.
    } // # Finish locking the three distance actions.
    msg.textContent='Reading expired. Refresh to check the current distance.'; // # Explain why approval is unavailable.
  } // # End the independent expiry check.
  root.style.overflowWrap='anywhere';  // Set root.style.overflowWrap to “anywhere”.
  // Replace the element’s HTML. Builds paragraph, container. control attributes: role=status. visible text includes “Loading controls…”.
  root.innerHTML='<p role="status">Loading controls…</p><div></div>';
  const [msg,view]=root.children;  // Extract msg,view from the returned data.
  // [Async] Drain the queue on the worker thread and retry the same payload when needed.
  async function run(op,arg={}){
    // Run this branch if busy or the negation of root.isConnected. Exit this function immediately without a result.
    if(busy||!root.isConnected)return;
    busy=true;clearTimeout(timer);msg.textContent='';  // Set busy to true. Call clearTimeout with timer. Set msg.textContent to “”.
    try{  // Start the operation whose errors are handled below.
      if(['csv','json'].includes(op)){  // Run this branch if list.includes(op).
        // Set kind to root.querySelector(…).value. Set days to Number(root.querySelector(…).value).
        const kind=root.querySelector('[name=kind]').value,days=Number(root.querySelector('[name=days]').value);
        let rows=[],before=null,part=0,total=0;  // Set rows to an empty array. Set before to null. Set part to 0. Set total to 0.
        const name=kind+'-'+id+'-'+Date.now();  // Set name to kind plus - plus id plus “-” plus Date.now().
        do{  // Repeat the loop while before.
          // Wait for the API response and store the result in page.
          const page=await api(path+'/records?kind='+kind+'&days='+days+(before?'&before='+before:''));
          if(!root.isConnected)return;  // Run this branch if the negation of root.isConnected. Exit this function immediately without a result.
          // Append to the array on rows using the entries of page.rows. Add to total using page.rows.length. Set before to page.next.
          rows.push(...page.rows);total+=page.rows.length;before=page.next;
          // Run this branch if rows.length and the negation of before or rows.length is at least 10000.
          if(rows.length && (!before||rows.length>=10000)){
            // Calls download in run() with name+'-'+(++part)+'.'+op,op==='csv'?recordsCsv(rows):JSON.stringify(rows),op==='csv'?'text/csv':'application/json')….
            download(name+'-'+(++part)+'.'+op,op==='csv'?recordsCsv(rows):JSON.stringify(rows),op==='csv'?'text/csv':'application/json');rows=[];
          }  // End this block in run().
          // Set msg.textContent to total plus “records read ·” plus part plus “downloads prepared.”.
          msg.textContent=total+' records read · '+part+' downloads prepared.';
        }while(before);  // Continue run using while with before.
        return;  // Exit run() without returning a value.
      }  // End this block in run().
      if(op==='candidate'){  // Run this branch if op equals (same type and value) “candidate”.
        const file=root.querySelector('#candidate').files[0];  // Set file to root.querySelector(…).files[0].
        // Run this branch if the negation of file or file.size is above 120000. Stop this execution path and raise Error(“Select a candidate JSON under 120 KB.”).
        if(!file||file.size>120000)throw Error('Select a candidate JSON under 120 KB.');
        arg=JSON.parse(await file.text());  // Set arg to JSON.parse(the result of file.text()).
      }  // End this block in run().
      // Run this branch if op equals (same type and value) “promote”. Set arg.version to d.policy.candidate.version.
      if(op==='promote')arg.version=d.policy.candidate.version;
      if(['approve','reject'].includes(op))arg.id=d.actions[0].id;  // Run this branch if list.includes(op). Set arg.id to d.actions[0].id.
      // Run this branch if list.includes(op). Set arg.session to d.policy.session.
      if(['policy','reduce','restore'].includes(op))arg.session=d.policy.session;
      // Run this branch if op differs in type or value from “view”. Wait for the operation to finish. Call the workspace API at path plus “/controls”.
      if(op!=='view')await api(path+'/controls',{method:'POST',body:JSON.stringify({op,arg})});
      const data=await api(path+'/controls');  // Wait for the API response and store the result in data.
      if(!root.isConnected)return;  // Run this branch if the negation of root.isConnected. Exit this function immediately without a result.
      // Run this branch if the negation of data.policy. Stop this execution path and raise Error(“Control policy unavailable.”).
      if(!data.policy)throw Error('Control policy unavailable.');
      d=data;view.innerHTML=render(d);  // Set d to data. Set view.innerHTML to render(d).
      clearTimeout(expiry); // # Retire the previous reading's timer after a successful refresh.
      if(d.eligible && d.policy.observed){ // # Only currently actionable requests need an expiry timer.
        const remaining=Date.parse(d.policy.observed)+3000*(d.policy.cadence||1)-Date.now(); // # Match the three-interval freshness rule.
        if(remaining>0)expiry=setTimeout(expireButtons,remaining); // # Expire the controls even if the next request stalls.
        else expireButtons(); // # A late response cannot renew an old permission.
      } // # End the policy freshness check.
      view.querySelector('#bounds').onsubmit=e=>{  // Set view.querySelector(…).onsubmit to a callback receiving e.
        e.preventDefault();const form=e.currentTarget;  // Cancel the browser’s built-in action on e. Set form to e.currentTarget.
        // Set v to Object.fromEntries(list.map(a callback receiving k)).
        const v=Object.fromEntries(['lo','hi','cadence','cooldown'].map(k=>[k,Number(form.elements[k].value)]));
        // Call run with “policy”, an object with v, enabled, automatic.
        run('policy',{...v,enabled:form.elements.enabled.checked,automatic:form.elements.automatic.checked});
      };  // End this block in run().
      // Run this branch if op differs in type or value from “view”. Set msg.textContent to “Saved. Check the request status for its result.”.
      if(op!=='view')msg.textContent='Saved. Check the request status for its result.';
    }catch(e){ // # Handle failed reads and uncertain writes without resending an action.
      msg.textContent=e.message; // # Explain the problem above the controls.
      if(op==='view'||!d||!['csv','json','candidate'].includes(op)){ // # Leave file selection errors editable.
        d=null; // # Forget the last policy so a retry cannot reuse an old approval.
        view.innerHTML='<p>Refresh to check the latest decision before continuing.</p>'+btn('view','Retry'); // # Offer a read-only retry.
      } // # End the recovery view.
    } // # Finish handling the error.
    finally{  // Run cleanup when the preceding operation finishes or raises an error.
      busy=false;  // Set busy to false.
      // [Sync] Schedule a policy refresh without interrupting an active edit.
      function refresh(){
        if(!root.isConnected)return;  // Run this branch if the negation of root.isConnected. Exit this function immediately without a result.
        if(document.hidden||root.querySelector('details[open],:focus-visible')){timer=setTimeout(refresh,3000);return;} // # Preserve an owner's unfinished edits while the expiry check stays active.
        run('view');  // Call run with “view”.
      }  // End this block in refresh().
      if(d)timer=setTimeout(refresh,d.eligible?1500:3000); // # Refresh active decisions before a one-second feed goes stale.
    }  // End this block in refresh().
  }  // End this block in refresh().
  // Set view.onclick to a callback receiving e. Set b to e.target.closest(“[data-op]”). Run this branch if b. Call run with b.dataset.op.
  view.onclick=e=>{const b=e.target.closest('[data-op]');if(b)run(b.dataset.op);};
  await run('view');  // Wait for the operation to finish. Call run with “view”.
}  // End this block in refresh().
// ◆ Feature | Render the remediation panel and submit owner decisions for review or execution.
