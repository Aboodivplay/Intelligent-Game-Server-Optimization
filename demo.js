// This page has no API client, session or storage.
// [Sync] Find a simulation element by its ID.
const el=id=>document.getElementById(id);
// [Sync] Display the current simulated action and distance.
function show(state){
  el('reading').textContent='Simulated distance · '+(state==='applied'?7:8)+' chunks';
  el('status').textContent=state==='proposed'?'Proposed change · 8 → 7 chunks':'Simulated request '+state;
  el('approve').disabled=el('reject').disabled=state!=='proposed';
  el('restore').disabled=state!=='applied';
}
for(const [id,state] of Object.entries({approve:'applied',reject:'rejected',restore:'restored',reset:'proposed'}))
  el(id).onclick=()=>show(state);
show('proposed');
// ○ Supporting | Change simulated values locally for the standalone demonstration.
