import { recordsCsv } from './FD record-export.js';  // Import recordsCsv from FD record-export.js.
import { api, download, escapeHtml as safe } from './FD api.js?v=accounts-live-22';  // Import api, download, escapeHtml as safe from FD api.js.

// Set sections to an object with overview, history, players.
const sections = { overview: 'Overview', history: 'Telemetry history', players: 'Online player count' };

// [Sync] Build the permission choices for an invitation.
function sectionChoices(selected = ['overview']) {
  return Object.entries(sections).map(([key, label]) =>  // Return Object.entries(…).map(…).join(“”) to the caller.
    // Builds form label, input field. control attributes: type=checkbox, name=scope, value=${key}. inserts current values from key, selected.includes, label.
    `<label class="scope-choice"><input type="checkbox" name="scope" value="${key}" ${selected.includes(key) ? 'checked' : ''}> ${label}</label>`
  ).join('');  // Continue sectionChoices using .join.
}  // End this block in sectionChoices().

// [Sync] Render the invitation management entry point.
export function invitePanel() {
  // Row 2 · Return markup to the caller. Builds section, section heading. visible text includes “Player invitations and roles”. styled by .panel, .panel-pad.
  // Row 3 · Builds paragraph. visible text includes “Dashboard role: owner. Your private map includes your charact…”.
  // Row 4 · Builds button. DOM hooks: manage-invites. control attributes: type=button. visible text includes “Manage player access”.
  return `<section class="panel panel-pad"><h2>Player invitations and roles</h2>
    <p>Dashboard role: owner. Your private map includes your character and operators. Invite observers by their verified account email and choose what they can read.</p>
    <button class="button" id="manage-invites" type="button">Manage player access</button></section>`;
}  // End this block in invitePanel().

// [Async] Load invitations and bind creation and revocation actions.
export async function manageInvites(server, showModal, toast) {
  const path = '/servers/' + server.id + '/invitations';  // Set path to “/servers/” plus server.id plus “/invitations”.
  // Row 2 · Builds section heading, paragraph, container. DOM hooks: invite-list. visible text includes “Player access, Loading access…”. inserts current values from safe.
  // Row 3 · Builds form, form label. DOM hooks: issue-invite. control attributes: for=invite-email. visible text includes “Player’s account email”.
  // Row 4 · Builds input field. DOM hooks: invite-email. control attributes: type=email, name=email. state: required.
  // Row 5 · Builds fieldset element, legend element. visible text includes “Observer can view”. inserts current values from sectionChoices.
  // Row 6 · Builds paragraph. visible text includes “The code expires in 24 hours. Share it privately with this pl…”. styled by .field-hint.
  // Row 7 · Builds paragraph, container, button. control attributes: role=status, type=button. visible text includes “Close”.
  // Row 8 · Builds button. visible text includes “Create one-use code”. styled by .button, .primary.
  showModal(`<h2>Player access</h2><p>${safe(server.name)}</p><div id="invite-list">Loading access…</div>
    <form id="issue-invite"><label for="invite-email">Player’s account email</label>
    <input id="invite-email" type="email" name="email" maxlength="254" required>
    <fieldset><legend>Observer can view</legend>${sectionChoices()}</fieldset>
    <p class="field-hint">The code expires in 24 hours. Share it privately with this player.</p>
    <p role="status"></p><div class="actions"><button type="button" class="button" data-close>Close</button>
    <button class="button primary">Create one-use code</button></div></form>`);
  // Set form to document.querySelector(“#issue-invite”). Find the first DOM element matching on document using “#issue-invite”.
  const form = document.querySelector('#issue-invite');
  // Set list to document.querySelector(“#invite-list”). Find the first DOM element matching on document using “#invite-list”.
  const list = document.querySelector('#invite-list');
  // Set status to form.querySelector(“[role=status]”). Find the first DOM element matching on form using “[role=status]”.
  const status = form.querySelector('[role=status]');
  // [Sync] Display the invitation error in the current dialog.
  const fail = error => { status.textContent = error.message; };
  // [Async] Retrieve the latest invitations and update the list.
  async function reload() {
    const { invitations } = await api(path);  // Extract invitations from the returned data.
    if (!list.isConnected) return;  // Run this branch if the negation of list.isConnected. Exit this function immediately without a result.
    // Row 2 · Replace the element’s HTML. Builds container, emphasis. styled by .invite-entry. inserts current values from safe.
    // Row 3 · Builds inline text. inserts current values from row.active.
    // Row 4 · Builds fieldset element, legend element. visible text includes “Visible sections”. inserts current values from sectionChoices.
    // Row 5 · Builds container, button. control attributes: type=button, data-save=${safe(row.id)}. visible text includes “Save access”. inserts current values from safe.
    // Row 6 · Builds button, paragraph.
    list.innerHTML = invitations.map(row => `<div class="invite-entry"><strong>${safe(row.email)}</strong>
      <span>${row.active ? 'Observer' : Date.parse(row.expiresAt) > Date.now() ? 'Pending code' : 'Code expired'}</span>
      <fieldset><legend>Visible sections</legend>${sectionChoices(row.scopes)}</fieldset>
      <div class="actions"><button type="button" class="button small" data-save="${safe(row.id)}">Save access</button>
      <button type="button" class="button small" data-revoke="${safe(row.id)}">Revoke</button></div></div>`).join('') || '<p>No invitations yet.</p>';
  }  // End this block in reload().
  // [Async] Apply scope changes or revoke access, then refresh the invitation list.
  list.onclick = async event => {
    const button = event.target.closest('button');  // Set button to event.target.closest(“button”).
    if (!button) return;  // Run this branch if the negation of button. Exit this function immediately without a result.
    const id = button.dataset.save || button.dataset.revoke;  // Set id to button.dataset.save or button.dataset.revoke.
    // Set scopes to list.map(a callback receiving input). Transform each entry on list using a callback receiving input.
    const scopes = [...button.closest('.invite-entry').querySelectorAll(':checked')].map(input => input.value);
    // Run this branch if button.dataset.save and the negation of scopes.length.
    if (button.dataset.save && !scopes.length) return fail(new Error('Choose at least one section.'));
    button.disabled = true;  // Set button.disabled to true.
    try {  // Start the operation whose errors are handled below.
      // Wait for the operation to finish. Call the workspace API at path plus “/” plus id.
      await api(path + '/' + id, button.dataset.save ? { method: 'PATCH', body: JSON.stringify({scopes}) } : {method: 'DELETE'});
      await reload();  // Wait for the operation to finish. Call reload without arguments.
      // Call toast with “Access updated.” when button.dataset.save, otherwise “Access revoked.”.
      toast(button.dataset.save ? 'Access updated.' : 'Access revoked.');
    // Handle the preceding failure as error. Call fail with error. Set button.disabled to false.
    } catch (error) { fail(error); button.disabled = false; }
  };  // End this block in reload().
  // [Async] Create an invitation and display the one-time code.
  form.onsubmit = async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    const fields = new FormData(form);  // Set fields to a new FormData instance initialized with form.
    const scopes = fields.getAll('scope');  // Set scopes to fields.getAll(“scope”).
    // Run this branch if the negation of scopes.length. Return fail(a new Error instance initialized with “Choose at least one section.”) to the caller.
    if (!scopes.length) return fail(new Error('Choose at least one section.'));
    // Set button to form.querySelector(“.primary”). Find the first DOM element matching on form using “.primary”.
    const button = form.querySelector('.primary');
    button.disabled = true;  // Set button.disabled to true.
    try {  // Start the operation whose errors are handled below.
      // Extract code from the returned data.
      const { code } = await api(path, {method:'POST',body:JSON.stringify({email:fields.get('email'), scopes})});
      // Row 2 · Builds section heading, paragraph.
      // Row 3 · Builds code text, button. visible text includes “Done”. styled by .invite-code, .button, .primary. inserts current values from safe.
      if (form.isConnected) showModal(`<h2>Invitation created</h2><p>Share this code privately with ${safe(fields.get('email'))}. After signing in, they can enter it in Shared servers.</p>
        <code class="invite-code">${safe(code)}</code><button class="button primary" data-close>Done</button>`);
    // Handle the preceding failure as error. Call fail with error. Set button.disabled to false.
    } catch (error) { fail(error); button.disabled = false; }
  };  // End this block in reload().
  // Begin an operation whose failures can be handled by the accompanying catch or finally block.
  try { await reload(); } catch (error) { if (list.isConnected) list.textContent = error.message; }
}  // End this block in reload().

// [Sync] Render the server sections available to the invited account.
function sharedView(view) {
  // Set sample to view.telemetry.at(the negative of 1). Read an entry at the index on view.telemetry using the negative of 1.
  const sample = view.telemetry.at(-1);
  // Set values to a list containing a list containing “CPU”, sample.cpu, “%”, a list containing “Heap”, sample.memory, “%”, a list containing “Tick rate”, sample.tps, “TPS”, a list contai….
  const values = sample ? [['CPU',sample.cpu,'%'],['Heap',sample.memory,'%'],['Tick rate',sample.tps,' TPS'],['Tick time',sample.mspt,' ms']] : [];
  // Set metrics to values.filter(…).map(…).join(“”). Join entries into text on values.filter(…).map(…) using “”.
  const metrics = values.filter(([,value])=>value!=null).map(([label,value,unit]) =>
    // Builds container, dt element, dd element. inserts current values from label, safe, unit.
    `<div><dt>${label}</dt><dd>${safe(value)}${unit}</dd></div>`).join('');
  // Builds table row, table cell. inserts current values from safe.
  const history = view.telemetry.slice().reverse().map(row => `<tr><td>${safe(new Date(row.timestamp).toLocaleString())}</td><td>${safe(row.cpu)}%</td><td>${safe(row.memory)}%</td><td>${safe(row.tps)}</td><td>${safe(row.mspt ?? '—')}</td></tr>`).join('');
  // Row 2 · Return markup to the caller.
  // Row 3 · Builds subheading, paragraph, dl element.
  // Row 4 · Builds subheading, container, table, thead element, table row, column heading, table body and 1 more.
  // Row 5 · Builds subheading, paragraph. visible text includes “Online players”. inserts current values from view.scopes.includes, Number.isInteger.
  return `<h2>${safe(view.name)}</h2><p>Read-only observer · Private player locations are visible only to the owner · ${view.online ? 'Online' : 'Offline'}</p>
    ${view.scopes.includes('overview') ? `<h3>Overview</h3>${sample ? `<p>Last sample · ${safe(new Date(sample.timestamp).toLocaleString())}</p><dl class="definition-list">${metrics}</dl>` : '<p>No samples received.</p>'}` : ''}
    ${view.scopes.includes('history') ? `<h3>Telemetry history</h3><div class="table-scroll"><table><thead><tr><th>Time</th><th>CPU</th><th>Heap</th><th>TPS</th><th>MSPT</th></tr></thead><tbody>${history || '<tr><td colspan="5">No samples received.</td></tr>'}</tbody></table></div>` : ''}
    ${view.scopes.includes('players') ? `<h3>Online players</h3><p>${Number.isInteger(view.playerCount) ? safe(String(view.playerCount)) : 'Waiting for a current reading.'}</p>` : ''}`;
}  // End this block in sharedView().

// [Sync] Build the shared workspace and invitation redemption form.
export function sharedPage() {
  // Row 2 · Return markup to the caller. Builds main landmark, link. DOM hooks: content. targets #games. visible text includes “Back to my games”.
  // Row 3 · Builds page heading, form. DOM hooks: redeem-invite. visible text includes “Shared servers”.
  // Row 4 · Builds form label, input field. DOM hooks: invite-code. control attributes: for=invite-code. state: required. visible text includes “One-use invitation code”.
  // Row 5 · Builds button, paragraph. control attributes: role=status. visible text includes “Redeem invitation”.
  // Row 6 · Builds section, form label, choice list. DOM hooks: shared-select. control attributes: for=shared-select. visible text includes “Server”.
  // Row 7 · Builds container. DOM hooks: shared-view. control attributes: aria-live=polite.
  // Row 8 · Builds form, subheading. DOM hooks: shared-export. state: hidden. visible text includes “Export telemetry history”.
  // Row 9 · Builds form label, choice list, choice.
  // Row 10 · Builds paragraph. visible text includes “Download up to the 300 most recent readings in this period.”.
  // Row 11 · Builds button. control attributes: value=csv, value=json. visible text includes “Download CSV, Download JSON”.
  // Row 12 · Builds paragraph. control attributes: role=status.
  return `<main id="content" class="section-width shared-page"><a href="#games">Back to my games</a>
    <h1>Shared servers</h1><form id="redeem-invite" class="panel panel-pad">
      <label for="invite-code">One-use invitation code</label><input id="invite-code" required maxlength="40" autocomplete="off" spellcheck="false">
      <button class="button primary">Redeem invitation</button><p role="status"></p></form>
    <section class="panel panel-pad"><label for="shared-select">Server</label><select id="shared-select"></select>
      <div id="shared-view" aria-live="polite"></div>
      <form id="shared-export" hidden><h3>Export telemetry history</h3>
        <label>Time range<select name="hours"><option value="1">Last hour</option><option value="24" selected>Last 24 hours</option><option value="168">Last 7 days</option><option value="720">Last 30 days</option></select></label>
        <p>Download up to the 300 most recent readings in this period.</p>
        <button class="button" value="csv">Download CSV</button> <button class="button" value="json">Download JSON</button>
        <p role="status"></p></form></section></main>`;
}  // End this block in sharedPage().

// [Sync] Connect the shared workspace to its selection, invitation and export handlers.
export function bindShared() {
  // Set form to document.querySelector(“#redeem-invite”). Find the first DOM element matching on document using “#redeem-invite”.
  const form = document.querySelector('#redeem-invite');
  // Set select to document.querySelector(“#shared-select”). Find the first DOM element matching on document using “#shared-select”.
  const select = document.querySelector('#shared-select');
  // Set content to document.querySelector(“#shared-view”). Find the first DOM element matching on document using “#shared-view”.
  const content = document.querySelector('#shared-view');
  // Set exports to document.querySelector(“#shared-export”). Find the first DOM element matching on document using “#shared-export”.
  const exports = document.querySelector('#shared-export');
  // Set status to exports.querySelector(“[role=status]”). Find the first DOM element matching on exports using “[role=status]”.
  const status = exports.querySelector('[role=status]');
  let exportServer = null, exportVersion = 0;  // Set exportServer to null. Set exportVersion to 0.
  // [Sync] Set up history downloads for the current shared server.
  function showExport(id) {
    // Run this branch if id equals (same type and value) exportServer. Exit this function immediately without a result.
    if (id === exportServer) return;
    exportVersion++;  // Increase exportVersion by one.
    exportServer = id;  // Set exportServer to id.
    exports.hidden = !id;  // Set exports.hidden to the negation of id.
    status.textContent = '';  // Set status.textContent to “”.
    // Iterate over exports.querySelectorAll(“button”), binding each element to button. Declare button for later assignment. Set button.disabled to false.
    for (const button of exports.querySelectorAll('button')) button.disabled = false;
  }  // End this block in showExport().
  // [Async] Download the permitted records for this shared view.
  exports.onsubmit = async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    const format = event.submitter?.value;  // Set format to event.submitter.value.
    // Run this branch if the negation of exportServer or the negation of list.includes(format). Exit this function immediately without a result.
    if (!exportServer || !['csv','json'].includes(format)) return;
    const id = exportServer, version = ++exportVersion;  // Set id to exportServer. Set version to update expression.
    // Iterate over exports.querySelectorAll(“button”), binding each element to button. Declare button for later assignment. Set button.disabled to true.
    for (const button of exports.querySelectorAll('button')) button.disabled = true;
    status.textContent='Preparing download…';  // Set status.textContent to “Preparing download…”.
    // [Sync] Check that this export still belongs to the visible shared view.
    const current = () => exports.isConnected && version === exportVersion;
    try {  // Start the operation whose errors are handled below.
      // Set params to a new URLSearchParams instance initialized with an object with hours, format.
      const params = new URLSearchParams({hours:exports.elements.hours.value,format});
      const result = await api('/shared/'+encodeURIComponent(id)+'/records?'+params);  // Wait for the API response and store the result in result.
      if (!current()) return;  // Run this branch if the negation of current(). Exit this function immediately without a result.
      // Run this branch if the negation of result.rows.length. Set status.textContent to “No readings in this period.”. Exit this function immediately without a result.
      if (!result.rows.length) { status.textContent='No readings in this period.'; return; }
      const csv = format === 'csv';  // Set csv to format equals (same type and value) “csv”.
      // Calls download in showExport() with 'telemetry-'+id+'-'+Date.now()+'.'+format,csv ? recordsCsv(result.rows) : JSON.stringify(result.rows),.
      download('telemetry-'+id+'-'+Date.now()+'.'+format,csv ? recordsCsv(result.rows) : JSON.stringify(result.rows),
        csv ? 'text/csv;charset=utf-8' : 'application/json');  // Choose “text/csv;charset=utf-8” when csv, otherwise “application/json”.
      // Sets status.textContent to result.truncated ? 'Downloaded the newest 300 readings in this period.' :.
      status.textContent = result.truncated ? 'Downloaded the newest 300 readings in this period.' :
        // Choose “” when result.rows.length equals (same type and value) 1, otherwise “s”.
        'Downloaded '+result.rows.length+' reading'+(result.rows.length===1?'':'s')+'.';
    } catch (error) {  // Handle the preceding failure as error.
      if (current()) {  // Run this branch if current().
        status.textContent=error.message;  // Set status.textContent to error.message.
        // Run this branch if error.status equals (same type and value) 404. Wait for the operation to finish. Call refresh with id.
        if (error.status===404) await refresh(id);
      }  // End this block in showExport().
    } finally {  // Supply } finally { as part of exports.onsubmit.
      if (current()) for (const button of exports.querySelectorAll('button')) button.disabled = false;  // Run this branch if current().
    }  // End this block in showExport().
  };  // End this block in showExport().
  let sequence = 0;  // Set sequence to 0.
  // [Async] Load the selected shared view and ignore replies from previous selections.
  async function refresh(preferred = select.value) {
    const seq = ++sequence;  // Set seq to update expression.
    try {  // Start the operation whose errors are handled below.
      const { servers } = await api('/shared');  // Extract servers from the returned data.
      const id = servers.find(s => s.id === preferred)?.id || servers[0]?.id;  // Set id to servers.find(…).id or servers[0].id.
      const view = id ? await api('/shared/' + id) : null;  // Wait for the API response and store the result in view.
      // Run this branch if seq differs in type or value from sequence or the negation of form.isConnected. Exit this function immediately without a result.
      if (seq !== sequence || !form.isConnected) return;
      // Replace the element’s HTML. Builds choice. control attributes: value=${safe(s.id)}. inserts current values from safe.
      select.innerHTML = servers.map(s=>`<option value="${safe(s.id)}">${safe(s.name)}</option>`).join('');
      if (id) select.value = id;  // Run this branch if id. Set select.value to id.
      select.disabled = !id;  // Set select.disabled to the negation of id.
      showExport(view?.scopes.includes('history') ? id : null);  // Call showExport with id when view.scopes.includes(“history”), otherwise null.
      // Replace the element’s HTML. Builds paragraph. visible text includes “No shared servers. Redeem a code from your server administrat…”.
      content.innerHTML = view ? sharedView(view) : '<p>No shared servers. Redeem a code from your server administrator.</p>';
    // Handle the preceding failure as error.
    } catch (error) { if (seq === sequence && form.isConnected) { showExport(null); content.textContent = error.message; } }
  }  // End this block in refresh().
  // [Async] Redeem the invitation code and load the assigned server.
  form.onsubmit = async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    // Set status to form.querySelector(“[role=status]”). Find the first DOM element matching on form using “[role=status]”.
    const status = form.querySelector('[role=status]');
    // Set button to form.querySelector(“button”). Find the first DOM element matching on form using “button”.
    const button = form.querySelector('button');
    button.disabled = true;  // Set button.disabled to true.
    try {  // Start the operation whose errors are handled below.
      // Extract serverId from the returned data.
      const {serverId} = await api('/invitations/redeem',{method:'POST',body:JSON.stringify({code:form.querySelector('input').value})});
      // Call form.reset without arguments. Set status.textContent to “Invitation accepted.”.
      form.reset(); status.textContent = 'Invitation accepted.';
      await refresh(serverId);  // Wait for the operation to finish. Call refresh with serverId.
    } catch (error) { status.textContent = error.message; }  // Handle the preceding failure as error. Set status.textContent to error.message.
    finally { button.disabled = false; }  // Set button.disabled to false.
  };  // End this block in refresh().
  // Set select.onchange to a callback. Call showExport with null. Set content.textContent to “Loading…”. Call refresh without arguments.
  select.onchange = () => { showExport(null); content.textContent='Loading…'; refresh(); };
  refresh();  // Call refresh without arguments.
  return refresh;  // Return refresh to the caller.
}  // End this block in refresh().
// ◆ Feature | Manage invitations and render only the sections available to a shared reader.
