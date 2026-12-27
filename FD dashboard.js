// Import hasHeartbeat, hasCurrentMap from BD heartbeat.js.
import { hasHeartbeat, hasCurrentMap } from './supabase/functions/igso-api/BD heartbeat.js';
import {slowdown,signals} from './FD controls.js?v=gp2-export1';  // Import slowdown,signals from FD controls.js.
import {crashPanel,playersPanel} from './FD live-monitor.js?v=connector-243';  // Import crashPanel,playersPanel from FD live-monitor.js.
import { invitePanel } from './FD sharing.js?v=gp2-export1';  // Import invitePanel from FD sharing.js.
import { loaderField, modGuide } from './FD monitoring.js?v=connector-243';  // Import loaderField, modGuide from FD monitoring.js.
import { escapeHtml as safe } from './FD api.js?v=accounts-live-22';  // Import escapeHtml as safe from FD api.js.
import { brand } from './FD pages.js?v=connector-22';  // Import brand from FD pages.js.
// Import minecraftVersions from BD minecraft-versions.js.
import { minecraftVersions } from './supabase/functions/igso-api/BD minecraft-versions.js';

// Set dashboardTabs to a list containing “Overview”, “Live players”, “Telemetry history”, “Predictions” and 3 more.
export const dashboardTabs = ['Overview', 'Live players', 'Telemetry history', 'Predictions', 'Remediation', 'Agent setup', 'Settings'];

// Each workspace tab uses the item a player would see in an inventory slot.
// Set navigationItems to a list containing “grass-block”, “name_tag”, “book”, “ender_pearl” and 3 more.
const navigationItems = ['grass-block', 'name_tag', 'book', 'ender_pearl', 'iron_pickaxe', 'repeater', 'comparator'];

// [Sync] Render the Minecraft item icon for a navigation entry.
function inventorySlot(item) {
  // Return markup to the caller. Builds inline text, image. targets assets/minecraft/${item}.png?v=vanilla. styled by .inventory-slot. inserts current values from item.
  return `<span class="inventory-slot" aria-hidden="true"><img src="assets/minecraft/${item}.png?v=vanilla" alt="" width="24" height="24"></span>`;
}  // End this block in inventorySlot().

// [Sync] Build the version selector with the saved release selected.
export function versionField(selected = '') {
  // Set options to minecraftVersions.map(…).join(“”). Join entries into text on minecraftVersions.map(…) using “”.
  const options = minecraftVersions.map(version =>
    // Builds choice. control attributes: value=${version}. inserts current values from version, selected.
    `<option value="${version}" ${selected === version ? 'selected' : ''}>${version}</option>`
  ).join('');  // Continue versionField using .join.
  // Row 2 · Return markup to the caller. Builds form label. control attributes: for=minecraft-version. visible text includes “Minecraft version”.
  // Row 3 · Builds choice list. DOM hooks: minecraft-version. control attributes: name=minecraftVersion. state: required.
  // Row 4 · Builds choice. state: disabled. visible text includes “Choose your server version”. inserts current values from selected, options.
  // Row 5 · Closes choice list markup.
  // Row 6 · Builds paragraph, link. targets downloads.html. visible text includes “Browse monitoring downloads”. styled by .field-hint, .text-link.
  return `<label for="minecraft-version">Minecraft version</label>
    <select id="minecraft-version" name="minecraftVersion" required>
      <option value="" disabled ${selected ? '' : 'selected'}>Choose your server version</option>${options}
    </select>
    <p class="field-hint"><a class="text-link" href="downloads.html">Browse monitoring downloads</a></p>`;
}  // End this block in versionField().

// [Sync] Combine the workspace header, navigation and active tab content.
export function dashboardShell(user, activeTab, content, version = '') {
  // Set tabs to dashboardTabs.map(…).join(“”). Join entries into text on dashboardTabs.map(…) using “”.
  const tabs = dashboardTabs.map((tab, index) => {
    // Set current to “class="active" aria-current="page"” when tab equals (same type and value) activeTab, otherwise “”.
    const current = tab === activeTab ? 'class="active" aria-current="page"' : '';
    // Return markup to the caller. Builds button, inline text. control attributes: data-tab=${tab}. inserts current values from tab, current, inventorySlot.
    return `<button data-tab="${tab}" ${current}>${inventorySlot(navigationItems[index])}<span>${tab}</span></button>`;
  }).join('');  // Finish the callback and join its returned fragments into a single string.

  // Row 2 · Return markup to the caller.
  // Row 3 · Builds section. control attributes: aria-label=Minecraft workspace.
  // Row 4 · Builds container. styled by .overworld-view.
  // Row 5 · Builds container, inline text, i element, emphasis, paragraph.
  // Row 6 · Builds link.
  // Row 7 · Closes section markup.
  // Row 8 · Builds container, side panel. styled by .workspace, .workspace-sidebar.
  // Row 9 · Builds container, emphasis, secondary text. visible text includes “Minecraft, JAVA EDITION”. styled by .current-game. inserts current values from inventorySlot.
  // Row 10 · Builds navigation. control attributes: aria-label=Minecraft workspace. inserts current values from tabs.
  // Row 11 · Builds main landmark. DOM hooks: content. control attributes: data-view=${safe(activeTab)}. inserts current values from safe, content.
  return `<header class="workspace-header">${brand()}<div class="actions"><span class="user-label">${safe(user.name)}</span><a class="text-link" href="#games">← Games</a><button class="button small" id="logout">Log out</button></div></header>
    <section class="mc-panorama" aria-label="Minecraft workspace">
      <div class="overworld-view" aria-hidden="true"></div>
      <div class="panorama-copy"><span class="edition-label">JAVA EDITION <i></i> <span id="banner-version">${safe(version)}</span></span><strong>Minecraft</strong><p>Server workspace</p></div>
      <a class="texture-credit" href="https://github.com/Aboodivplay/Intelligent-Game-Server-Optimization/blob/main/assets/minecraft/CREDITS.md">Texture credits</a>
    </section>
    <div class="workspace"><aside class="workspace-sidebar">
      <div class="current-game">${inventorySlot('grass-block')}<div><strong>Minecraft</strong><small>JAVA EDITION</small></div></div>
      <nav aria-label="Minecraft workspace">${tabs}</nav>
    </aside><main class="workspace-main" id="content" data-view="${safe(activeTab)}">${content}</main></div>`;
}  // End this block in dashboardShell().

// [Sync] Build the section heading and server selector.
function title(titleText, subtitle, servers = [], selectedId = '') {
  // Return markup to the caller.
  return `<div class="workspace-title"><div><div class="eyebrow">MINECRAFT / CONTROL ROOM</div><h1>${titleText}</h1><p>${subtitle}</p></div><div class="actions">${servers.length ? `<select class="server-select" id="server-select" aria-label="Selected server">${servers.map(server => `<option value="${safe(server.id)}" ${server.id === selectedId ? 'selected' : ''}>${safe(server.name)}</option>`).join('')}</select>` : ''}<button class="button primary small" id="connect-server">+ Connect server</button></div></div>`;
}  // End this block in title().

// [Sync] Explain why live readings are unavailable for the selected server.
export function emptyDashboard(servers, selected) {
  // Return markup to the caller.
  return title('Server overview', 'Server readings appear after your Minecraft agent connects.', servers, selected?.id) + `${selected ? `<div class="notice amber"><b>${selected.lastSeen ? "OFFLINE / NO RECENT HEARTBEAT" : "WAITING FOR THE FIRST HEARTBEAT"}</b> · ${selected.lastSeen ? safe(new Date(selected.lastSeen).toLocaleString()) : "Agent has not connected yet"}. Check that the selected world is running. Singleplayer can pause at the game menu even while its window stays open.</div>` : ""}<section class="empty-state"><img class="connection-block" src="assets/minecraft/grass-block.png?v=vanilla" width="64" height="67" alt=""><div class="eyebrow">${selected ? 'WAITING FOR REAL TELEMETRY' : 'NO SERVER CONNECTED'}</div><h2>${selected ? safe(selected.name) + ' is waiting for its agent.' : 'Connect your first Minecraft server.'}</h2><p>${selected ? 'The connection has been registered, but no fresh server telemetry is available. Open Agent setup for monitoring availability and installation details.' : 'Install the matching server agent, connect it with a server-specific key, and your real server details will appear here.'}</p><button class="button primary" ${selected ? 'data-tab="Agent setup"' : 'id="first-server"'}>${selected ? 'View agent setup' : 'Set up a connection'} ↗</button><p class="field-hint">No CPU, memory, tick rate, entity count or prediction is shown without a fresh sample from your server.</p></section>`;
}  // End this block in emptyDashboard().

// Keep capture age accurate while a slow dashboard request is still in flight.
// [Sync] Recalculate the reading age and hide a forecast when the sample expires.
export function updateOverviewAge(root,now=Date.now()) {
  // Set status to root.querySelector(“[data-reading-time]”). Find the first DOM element matching on root using “[data-reading-time]”.
  const status=root.querySelector('[data-reading-time]');
  if (!status) return;  // Run this branch if the negation of status. Exit this function immediately without a result.
  const timestamp=status.dataset.readingTime;  // Set timestamp to status.dataset.readingTime.
  const interval=Number(status.dataset.readingInterval);  // Set interval to Number(status.dataset.readingInterval).
  const age=now-Date.parse(timestamp);  // Set age to now minus Date.parse(timestamp).
  // Set fresh to Number.isFinite(age) and age is at least the negative of 5000 and age is below 3000 times interval.
  const fresh=Number.isFinite(age) && age>=-5000 && age<3000*interval;
  const connected=hasHeartbeat(timestamp,interval,now);  // Set connected to hasHeartbeat(timestamp, interval, now).
  // Set label to “Current telemetry” when fresh, otherwise “Stale telemetry · Connector connected” when connected, otherwise “Stale telemetry · No recent heartbeat”.
  const label=fresh?'Current telemetry':connected?'Stale telemetry · Connector connected':'Stale telemetry · No recent heartbeat';
  // Set status.textContent to label plus · plus Math.max(…) plus “s old” when Number.isFinite(age), otherwise “”.
  status.textContent=label+(Number.isFinite(age)?' · '+Math.max(0,Math.floor(age/1000))+' s old':'');
  status.classList.toggle('amber',!fresh);  // Call status.classList.toggle with “amber”, the negation of fresh.
  // Set forecast to root.querySelector(“[data-overview-forecast]”). Find the first DOM element matching on root using “[data-overview-forecast]”.
  const forecast=root.querySelector('[data-overview-forecast]');
  if (forecast) forecast.hidden=!fresh;  // Run this branch if forecast. Set forecast.hidden to the negation of fresh.
}  // End this block in updateOverviewAge().

// [Sync] Turn the latest sample and recent history into metric cards and a chart.
export function overview(data, server) {
  const sample = data.telemetry.at(-1);  // Reads the last item in the time-ordered telemetry array. An empty array yields undefined.
  // Detects an offline server whose upload queue has made progress in the last 15 seconds.
  if (server && !server.online && sample && Date.now() - server.lastProgressAt < 15000) {
    return title(safe(server.name), 'Server overview', data.servers, server.id) +  // Builds the heading using the escaped server name.
      // Explains that the connector is still uploading older readings.
      '<section class="panel panel-pad" role="status"><h2>Receiving delayed telemetry</h2><p>The connector is uploading queued readings. The latest sample was captured at ' +
      // Shows the local capture time of the newest queued sample.
      safe(new Date(sample.timestamp).toLocaleTimeString()) + '. Current readings will appear here when uploads catch up.</p></section>';
  }  // Ends the delayed-upload branch.
  // Returns the empty state when there is no online server or no sample.
  if (!server?.online || !sample) return emptyDashboard(data.servers, server);
  // Compares the reported and configured versions only if both are available.
  const mismatch = server.minecraftVersion && sample.minecraftVersion && server.minecraftVersion !== sample.minecraftVersion;
  // Creates the version warning only when those versions differ.
  const versionNotice = mismatch ? `<p class="notice amber">Your agent reports Minecraft ${safe(sample.minecraftVersion)}. This server is set to ${safe(server.minecraftVersion)} in Settings.</p>` : '';
  const cards = [  // Starts the list of cards, each containing a label, value, unit and caption.
    // Formats CPU usage to one decimal or shows Unavailable for a missing sensor.
    ['Host CPU', sample.cpu?.toFixed(1) ?? 'Unavailable', '%', 'Measured on your server host'],
    // Shows heap usage as a percentage with used and maximum memory in MB.
    ['Java heap', sample.memory.toFixed(1), '%', `${sample.memoryUsedMb || '—'} / ${sample.memoryMaxMb || '—'} MB`],
    ['Tick rate', sample.tps.toFixed(2), 'TPS', 'Minecraft target: 20 TPS'],  // Formats ticks per second to two decimals beside the 20 TPS target.
    // Formats the entity count using the browser’s regional number format.
    ['Loaded entities', sample.entities.toLocaleString(), '', 'All loaded worlds'],
  ];  // Completes the four standard cards.
  // Adds the tick-duration card only for a finite MSPT measurement.
  if (Number.isFinite(sample.mspt)) cards.push(['Tick time',sample.mspt.toFixed(1),' ms','Average milliseconds per tick']);
  // Starts the returned HTML with the server name and selection controls.
  return title(safe(server.name), 'Real telemetry from your connected Minecraft server.', data.servers, server.id) +
    // Combines the version warning, forecast, action shortcut and sample age. It maps each card into markup, draws the CPU history and lists connection details.
    versionNotice + '<div data-overview-forecast hidden>'+slowdown(data.prediction?.slowdown)+'</div>' + '<button class="button small" data-tab="Remediation">Review alerts and actions</button>' + `<div class="notice"><strong data-reading-time="${safe(sample.timestamp)}" data-reading-interval="${Number(sample.intervalSeconds || server.intervalSeconds || 1)}"></strong> · Captured ${safe(new Date(sample.timestamp).toLocaleTimeString())} · ${sample.players} player${sample.players === 1 ? '' : 's'} at capture</div><div class="metrics-grid">${cards.map(([name, value, unit, caption]) => `<article class="metric"><label>${name}</label><strong>${value}<small>${unit}</small></strong><small>${safe(caption)}</small></article>`).join('')}</div><div class="two-columns"><section class="panel"><div class="panel-heading"><h2>CPU over time</h2><span class="tag green">REAL TELEMETRY</span></div><div class="telemetry-chart">${telemetryChart(data.telemetry, 'cpu')}</div></section><section class="panel"><div class="panel-heading"><h2>Connection details</h2></div><div class="panel-pad"><dl class="definition-list"><div><dt>Game</dt><dd>Minecraft Java</dd></div><div><dt>Platform</dt><dd>${safe(sample.platform || server.loader)}</dd></div><div><dt>Configured version</dt><dd>${safe(server.minecraftVersion || 'Choose in Settings')}</dd></div><div><dt>Version reported by agent</dt><dd>${safe(sample.minecraftVersion || 'Awaiting a version report')}</dd></div><div><dt>Players</dt><dd>${sample.players}</dd></div><div><dt>Agent sample time</dt><dd>${safe(new Date(sample.timestamp).toLocaleString())}</dd></div><div><dt>Prediction model</dt><dd>Five-minute LSTM</dd></div></dl></div></section></div><section class="panel panel-pad"><h2>Crash risk forecast</h2><p style="margin:14px 0 0">Open Predictions to see the experimental score once five minutes of continuous telemetry are available.</p></section>`;
}  // Ends the Overview renderer.

// [Sync] Convert recent numeric readings into SVG coordinates for the selected metric.
export function telemetryChart(rows, metric) {
  if (!rows.length) return '<p>No recorded samples.</p>';  // Builds paragraph. visible text includes “No recorded samples.”.
  // Set samples to rows.slice(…).filter(a callback receiving row). Keep entries that pass the predicate on rows.slice(…) using a callback receiving row.
  const samples = rows.slice(-60).filter(row=>Number.isFinite(row[metric]));
  if(!samples.length)return '<p>Signal unavailable.</p>';  // Builds paragraph. visible text includes “Signal unavailable.”.
  // Set maximum to 20 when metric equals (same type and value) “tps”, otherwise Math.max(1, samples.map(…)) times 1.1 when metric equals (same type and value) “entities”, otherwise 100.
  const maximum = metric === 'tps' ? 20 : metric === 'entities' ? Math.max(1, ...samples.map(row => row.entities)) * 1.1 : 100;
  // Set points to samples.map(a callback receiving row, index). Transform each entry on samples using a callback receiving row, index.
  const points = samples.map((row, index) => [45 + index / Math.max(1, samples.length - 1) * 600, 190 - row[metric] / maximum * 160]);
  // Set path to points.map(…).join(“”). Join entries into text on points.map(…) using “”.
  const path = points.map((point, index) => (index ? 'L' : 'M') + point.join(',')).join(' ');
  // Builds line element, text element. inserts current values from 30, 34, Math.round.
  const grid = Array.from({ length: 5 }, (_, i) => `<line x1="45" y1="${30 + i * 40}" x2="645" y2="${30 + i * 40}" stroke="#26394a" stroke-dasharray="3 5"/><text x="3" y="${34 + i * 40}">${Math.round(maximum * (1 - i / 4))}</text>`).join('');
  // Return markup to the caller.
  return `<svg viewBox="0 0 670 225" role="img" aria-label="Recorded ${metric} readings">${grid}<path d="${path}" fill="none" stroke="#8af2c4" stroke-width="2" stroke-linejoin="round"/><circle cx="${points.at(-1)[0]}" cy="${points.at(-1)[1]}" r="3" fill="#8af2c4"/><text x="45" y="217">${safe(new Date(samples[0].timestamp).toLocaleTimeString())}</text><text x="645" y="217" text-anchor="end">${safe(new Date(samples.at(-1).timestamp).toLocaleTimeString())}</text></svg>`;
}  // End this block in telemetryChart().

// [Sync] Render the selected metric and its recorded readings.
export function history(data, server, metric = 'cpu') {
  // Run this branch if the negation of server. Return emptyDashboard(data.servers, server) to the caller.
  if (!server) return emptyDashboard(data.servers, server);
  // Return title(“Telemetry history”, “Actual samples retained for 30 days.
  return title('Telemetry history', 'Actual samples retained for 30 days. Offline readings remain explicitly historical.', data.servers, server.id) +
    // Builds container, section, section heading, button, table, thead element, table row and 3 more.
    `${!server.online ? '<div class="notice amber">This server is not currently connected. Any samples below are historical readings.</div>' : ''}<section class="panel"><div class="panel-heading"><h2>Recorded signals</h2><div class="chart-controls">${['cpu', 'memory', 'tps', 'entities'].map(key => `<button data-metric="${key}" class="${key === metric ? 'active' : ''}">${key.toUpperCase()}</button>`).join('')}</div></div><div class="telemetry-chart">${telemetryChart(data.telemetry, metric)}</div></section><section class="panel"><div class="panel-heading"><h2>Raw telemetry</h2><div class="actions"><button class="text-link" data-export="csv">↓ CSV</button><button class="text-link" data-export="json">↓ JSON</button></div></div><div class="table-scroll"><table><thead><tr><th>TIME</th><th>CPU</th><th>HEAP</th><th>TPS</th><th>MSPT</th><th>ENTITIES</th><th>PLAYERS</th></tr></thead><tbody>${data.telemetry.slice().reverse().map(row => `<tr><td>${safe(new Date(row.timestamp).toLocaleString())}</td><td>${row.cpu==null?"Unavailable":row.cpu+"%"}</td><td>${row.memory}%</td><td>${row.tps}</td><td>${row.mspt ?? '—'}</td><td>${row.entities}</td><td>${row.players}</td></tr>`).join('') || '<tr><td colspan="7">No telemetry has been received.</td></tr>'}</tbody></table></div><div class="table-note">${data.telemetry.length} most recent samples shown. Exports contain these same recorded values.</div></section>`;
}  // End this block in history().

// [Sync] Combine slowdown and crash information for the predictions panel.
export function forecastPanel(prediction,server) {
  // Return slowdown(prediction.slowdown) plus crashForecast(prediction, server) to the caller.
  return slowdown(prediction?.slowdown)+crashForecast(prediction,server);
}  // End this block in forecastPanel().

// [Sync] Format the experimental crash score and its availability state.
function crashForecast(prediction, server) {
  if (prediction?.state === 'ready') {  // Run this branch if prediction.state equals (same type and value) “ready”.
    // Row 2 · Return markup to the caller. Builds section, inline text. styled by .panel, .panel-pad, .tag. inserts current values from prediction.elevated.
    // Row 3 · Builds section heading. visible text includes “% model score”.
    // Row 4 · Builds paragraph. visible text includes “Crash risk over the next minutes. Your threshold is %.”. inserts current values from safe, Math.round.
    // Row 5 · Builds paragraph. visible text includes “Last reading · · Generated”. styled by .field-hint. inserts current values from safe, prediction.generatedAt, signals.
    return `<section class="panel panel-pad"><span class="tag ${prediction.elevated ? 'amber' : 'green'}">${prediction.elevated ? 'ABOVE THRESHOLD' : 'BELOW THRESHOLD'}</span>
      <h2>${(prediction.score * 100).toFixed(1)}% model score</h2>
      <p>Crash risk over the next ${safe(prediction.horizonMinutes)} minutes. Your threshold is ${Math.round(prediction.threshold * 100)}%.</p>
      <p class="field-hint">Last reading ${safe(new Date(prediction.observedAt).toLocaleString())} · ${safe(prediction.modelVersion)} · Generated ${prediction.generatedAt?safe(new Date(prediction.generatedAt).toLocaleString()):"—"}</p>${signals(prediction)}</section>`;
  }  // End this block in crashForecast().
  // Set message to “Connect a Forge or Fabric server to see its first forecast.”.
  let message = 'Connect a Forge or Fabric server to see its first forecast.';
  if (server) {  // Run this branch if server.
    // Set message to “Waiting for a current telemetry sample from this server.”.
    message = 'Waiting for a current telemetry sample from this server.';
    // Run this branch if prediction.state equals (same type and value) “collecting”.
    if (prediction?.state === 'collecting') message = `Collecting a continuous five-minute window. ${prediction.available} of ${prediction.required} readings are ready.`;
    // Run this branch if prediction.state equals (same type and value) “version_mismatch”.
    if (prediction?.state === 'version_mismatch') message = 'The agent reports a different server configuration. Check the loader and Minecraft version in Settings.';
  }  // End this block in crashForecast().
  return `<section class="panel panel-pad"><h2>Waiting for a forecast</h2><p>${safe(message)}</p></section>`;  // Return markup to the caller.
}  // End this block in crashForecast().

// [Sync] Build the prediction view for the selected world.
export function predictions(data, server) {
  // Return title(…)+<div id="live-risk">+forecastPanel(…) plus </div><div id="crash-reports"> plus crashPanel(data) plus “</div>” plus formatted text populated… to the caller.
  return title('Crash predictions', 'The LSTM uses five minutes of server readings to score the next five minutes.', data.servers, server?.id) +
    // Builds container. DOM hooks: live-risk, crash-reports. visible text includes “'+forecastPanel(data.prediction,server)+', '+crashPanel(data)+'”.
    '<div id="live-risk">'+forecastPanel(data.prediction,server)+'</div><div id="crash-reports">'+crashPanel(data)+'</div>' +
    // Builds section, section heading, paragraph, container, button, link.
    `<section class="panel panel-pad"><h2>How to read this score</h2><p>The model uses CPU, Java heap usage, TPS, tick time, entities and player count. It learned from simulated sessions. A score above your threshold flags this window for review. Real-server accuracy still needs evaluation.</p></section>${server ? '<section class="panel panel-pad"><h2>Build your real training dataset</h2><p>Record confirmed server incidents, then export telemetry with those labels. Include long periods of confirmed healthy operation. Client startup reports alone cannot train server forecasting.</p><div class="actions" style="margin-top:20px"><button class="button primary" id="label-incident">Label a real incident</button><button class="button" id="export-training">Export training data</button><a class="button" href="training-source.zip" download>Offline baseline code and guide</a></div><p class="field-hint">Exports include the latest 10,000 samples and incident labels. Download regularly to preserve a larger dataset. Player counts are aggregated.</p></section>' : ''}`;
}  // End this block in predictions().

// [Sync] Combine owner controls and action history for the selected server.
export function remediation(data, server, includeCleared = false) {
  // Return title(“Remediation controls”, “Observe first.
  return title('Remediation controls', 'Observe first. Review evidence. Keep the administrator in control.', data.servers, server?.id) +
    // Builds section, container, bold text, paragraph, button, inline text, link.
    `<section class="panel panel-pad"><div class="setting-row"><div><b>Manual override</b><p>Block pending distance changes for this server. Enforced in saved server policy.</p></div><button class="switch ${server?.manualOverride ? 'on' : ''}" id="override" role="switch" aria-checked="${!!server?.manualOverride}" aria-label="Manual override" ${!server ? 'disabled' : ''}><span></span></button></div><div class="setting-row"><div><b>Simulation distance</b><p>Only one reversible change is supported on a dedicated Forge 1.20.1 server.</p></div><span class="tag">OPT IN</span></div><div class="setting-row"><div><b>Garbage collection and entity removal</b><p>These operations are not reversible by default and are excluded from automatic execution.</p></div><span class="tag amber">NOT ENABLED</span></div></section><div id="owner-controls"></div><p><a class="text-link" href="demo.html">Practice in simulation mode</a></p>` + auditLog(data.audit, includeCleared);
}  // End this block in remediation().


// Cleared entries stay available for review during the account's audit window.
// [Sync] Render account activity with optional access to cleared entries.
export function auditLog(entries, includeCleared = false) {
  // Set current to entries.filter(a callback receiving row). Keep entries that pass the predicate on entries using a callback receiving row.
  const current = entries.filter(row => !row.cleared);
  const visible = includeCleared ? entries : current;  // Set visible to entries when includeCleared, otherwise current.
  // Row 2 · Builds table row.
  // Row 3 · Builds table cell. inserts current values from safe.
  // Row 4 · Builds table cell, secondary text. visible text includes “Cleared”. styled by .audit-status. inserts current values from safe, includeCleared.
  // Row 5 · Builds table cell. inserts current values from safe.
  // Row 6 · Closes table row markup.
  const rows = visible.map(row => `<tr>
    <td>${safe(new Date(row.timestamp).toLocaleString())}</td>
    <td>${safe(row.action)}${includeCleared && row.cleared ? ' <small class="audit-status">Cleared</small>' : ''}</td>
    <td>${safe(row.detail)}</td>
  </tr>`).join('');
  // Set empty to “History cleared. New actions will appear here.” when entries.length, otherwise “No recorded actions.”.
  const empty = entries.length ? 'History cleared. New actions will appear here.' : 'No recorded actions.';
  // Set toggle to formatted text populated from includeCleared, conditional expression when current.length is below entries.length, otherwise “”.
  const toggle = current.length < entries.length
    // Builds button. DOM hooks: toggle-audit. visible text includes “cleared entries”. inserts current values from includeCleared.
    ? `<button class="button small" id="toggle-audit" aria-pressed="${includeCleared}">${includeCleared ? 'Hide' : 'Show'} cleared entries</button>` : '';

  // Row 2 · Return markup to the caller. Builds section. styled by .panel.
  // Row 3 · Builds container, section heading. DOM hooks: audit-heading. visible text includes “Account audit log”.
  // Row 4 · Builds button. DOM hooks: clear-audit. visible text includes “row.id) ? '' : 'disabled'}>Clear history”. inserts current values from toggle, current.some.
  // Row 5 · Closes container markup.
  // Row 6 · Builds container, table, thead element, table row, column heading. visible text includes “Time, Action, Detail”. styled by .table-scroll.
  // Row 7 · Builds table body, table row, table cell. inserts current values from rows, empty.
  // Row 8 · Builds container. visible text includes “Up to 100 recent account actions from the past 90 days.”. styled by .table-note.
  // Row 9 · Closes section markup.
  return `<section class="panel" aria-labelledby="audit-heading">
    <div class="panel-heading"><h2 id="audit-heading">Account audit log</h2><div class="actions audit-actions">
      ${toggle}<button class="button small" id="clear-audit" ${current.some(row => row.id) ? '' : 'disabled'}>Clear history</button>
    </div></div>
    <div class="table-scroll"><table><thead><tr><th>Time</th><th>Action</th><th>Detail</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="3">${empty}</td></tr>`}</tbody></table></div>
    <div class="table-note">Up to 100 recent account actions from the past 90 days.</div>
  </section>`;
}  // End this block in auditLog().

// [Sync] Show connector installation and pairing options for the current server.
export function agentSetup(data, server) {
  const version = server?.minecraftVersion;  // Set version to server.minecraftVersion.
  // Set heading to title(“Connect the Minecraft agent”, “Install the agent for your server software and Minecraft version.”, data.servers….
  const heading = title('Connect the Minecraft agent', 'Install the agent for your server software and Minecraft version.', data.servers, server?.id);
  if (!minecraftVersions.includes(version)) {  // Run this branch if the negation of minecraftVersions.includes(version).
    // Set action to “data-tab="Settings"” when server, otherwise “id="first-server"”.
    const action = server ? 'data-tab="Settings"' : 'id="first-server"';
    // Row 2 · Return markup to the caller. Builds section, section heading. visible text includes “Choose a Minecraft version”. styled by .panel, .panel-pad.
    // Row 3 · Builds paragraph. inserts current values from server.
    // Row 4 · Builds button. styled by .button, .primary. inserts current values from action, server.
    return heading + `<section class="panel panel-pad"><h2>Choose a Minecraft version</h2>
      <p>${server ? 'Set the version of this server in Settings.' : 'Register a Minecraft server and choose its Java Edition release.'}</p>
      <button class="button primary" ${action}>${server ? 'Open Settings' : 'Connect a server'}</button></section>`;
  }  // End this block in agentSetup().
  return heading + modGuide(server);  // Return heading plus modGuide(server) to the caller.
}  // End this block in agentSetup().

// [Sync] Render server policy fields from the saved configuration.
export function settingsPage(data, server) {
  // Run this branch if the negation of server. Return emptyDashboard(data.servers, server) to the caller.
  if (!server) return emptyDashboard(data.servers, server);
  // The guard above guarantees an existing server, so render the policy form directly.
  // Return markup to the caller.
  return title('Server policy', 'Simple settings, saved securely with your account.', data.servers, server.id) + `<form id="policy-form" class="panel panel-pad"><div class="field-grid"><div>${loaderField(server.loader)}${versionField(server.minecraftVersion)}</div><div><label for="server-name">Server name</label><input id="server-name" name="name" maxlength="60" value="${safe(server.name)}" required></div><div><label for="threshold">Model score threshold (%)</label><input id="threshold" name="threshold" type="number" min="50" max="99" value="${server.threshold}" required></div></div><label><input type="checkbox" name="riskEmail" ${server.riskEmail!==false ? 'checked' : ''}> Email me when crash risk crosses my threshold</label><p class="field-hint">Predictions flags a score at or above this threshold for review. Manage distance controls under Remediation.</p><div class="actions" style="margin-top:25px"><button class="button primary small" type="submit">Save policy</button><button class="button small" type="button" id="pair-existing">Pair this world</button><button class="button small" type="button" id="rotate-key">Replace agent key</button></div><p class="field-hint">Replacing a key immediately disables the old one. Update the mod configuration to reconnect.</p></form><section class="panel panel-pad"><label><input type="checkbox" id="slowdown-notices"> Show slowdown notifications on this browser</label><p class="field-hint">Show one notice per episode while a live view is open. All episodes remain available under Remediation.</p></section>${invitePanel()}<section class="panel panel-pad danger-zone"><h2>Delete server connection</h2><p>Removes saved telemetry and player access, and disables the agent key. It does not delete your Minecraft world or stop the server.</p><button class="button danger" id="delete-server" type="button">Delete server</button></section>`;
}  // End this block in settingsPage().

// [Sync] Build the player view for the selected world.
export function livePlayers(data, server) {
  // Run this branch if the negation of server. Return emptyDashboard(data.servers, server) to the caller.
  if (!server) return emptyDashboard(data.servers, server);
  // Set sample to data.telemetry.at(the negative of 1) when server.online, otherwise null.
  const sample = server.online ? data.telemetry.at(-1) : null;
  // Avoid showing old private positions when switching back from another tab.
  const current = server.online && hasCurrentMap(data.observedAt);  // Set current to server.online and hasCurrentMap(data.observedAt).
  // The next live poll fills the map if the original dashboard snapshot is stale.
  // Return markup to the caller. Builds container. DOM hooks: live-player-map. visible text includes “'+playersPanel(current ? data.playerMap : null,server,sample?…”.
  return title('Live players','Current positions and nearby loaded chunks.',data.servers,server.id)+'<div id="live-player-map">'+playersPanel(current ? data.playerMap : null,server,sample?.players)+'</div>'+
    // Builds expandable panel, expand/collapse control, paragraph, container, link, button.
    '<details class="panel panel-pad"><summary>Missing a player or coordinates?</summary><p>Install connector 2.4.3 in the host profile and remove the older IGSO JAR from its mods folder. Restart Minecraft. Run /igso code as an operator if you need to pair again. For terrain, enable Xaero’s World Map in the LAN host’s profile and explore the area. A current host pairing reconnects automatically. Only your owner account can read this private map, including your own host card.</p><div class="actions"><a class="button" href="downloads.html?loader='+encodeURIComponent(server.loader)+'&amp;version='+encodeURIComponent(server.minecraftVersion)+'">Matching download</a><button id="pair-existing" class="button">Pair this world</button></div></details>';
}  // End this block in livePlayers().
// ★ Core | Render dashboard tabs, metric cards and charts.
