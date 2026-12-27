// This page has no API client, session or storage.
// [Sync] Find a simulation element by its ID.
const el=id=>document.getElementById(id);
// [Sync] Display the current simulated action and distance.
function show(state){
  // Display seven chunks after the simulated reduction and eight otherwise.
  el('reading').textContent='Simulated distance · '+(state==='applied'?7:8)+' chunks';
  // Show the proposed change or the current outcome.
  el('status').textContent=state==='proposed'?'Proposed change · 8 → 7 chunks':'Simulated request '+state;
  el('approve').disabled=el('reject').disabled=state!=='proposed';  // Enable approval and rejection only while the proposal is pending.
  el('restore').disabled=state!=='applied';  // Allow restoration only after the reduction has been applied.
}  // End the simulated display update.
// Associate each control with its next simulation state.
for(const [id,state] of Object.entries({approve:'applied',reject:'rejected',restore:'restored',reset:'proposed'}))
  el(id).onclick=()=>show(state);  // Render the corresponding state on click.
show('proposed');  // Start the demonstration with a pending proposal.
// ○ Supporting | Change simulated values locally for the standalone demonstration.
