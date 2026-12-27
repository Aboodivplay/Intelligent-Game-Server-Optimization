import { agentEndpoint, escapeHtml as safe } from './FD api.js?v=accounts-live-22';  // Import agentEndpoint, escapeHtml as safe from FD api.js.

import { publishedMods } from './mods/catalog.js';  // Import publishedMods from catalog.js.
import { minecraftLoaders } from './supabase/functions/igso-api/BD minecraft-versions.js';  // Import minecraftLoaders from BD minecraft-versions.js.

// Reuse the same host-only instructions in setup, downloads and the pairing dialog.
// Set hostInstructions to “In Minecraft, run /igso code as an operator. Click the code in your privat…”.
export const hostInstructions = "In Minecraft, run /igso code as an operator. Click the code in your private reply, then paste it here within ten minutes. A fresh code is available after 60 seconds. At a dedicated server console, run igso code and read pairing-code from the private file named in the console.";
// Existing connections keep monitoring until the host chooses to enable OP positions.
// Set upgradeInstructions to “Install connector 2.4.3 in the host profile and restart Minecraft. Existin…”.
export const upgradeInstructions = "Install connector 2.4.3 in the host profile and restart Minecraft. Existing worlds reconnect with their saved settings. To renew a link, open Settings → Pair this world on the same dashboard connection.";

// [Sync] Render the supported mod loaders and current selection.
export function loaderField(selected = '') {
  // Row 2 · Return markup to the caller.
  // Row 3 · Builds choice. state: disabled. visible text includes “Choose your server software”. inserts current values from selected.
  // Row 4 · Builds choice. control attributes: value=${name}. inserts current values from minecraftLoaders.map, name, selected.
  return `<label for="server-loader">Server software</label><select id="server-loader" name="loader" required>
    <option value="" disabled ${selected ? '' : 'selected'}>Choose your server software</option>
    ${minecraftLoaders.map(name => `<option value="${name}" ${selected === name ? 'selected' : ''}>${name}</option>`).join('')}</select>`;
}  // End this block in loaderField().

// Both monitoring mods read the same properties file from the server's config folder.
// [Sync] Build the private connector configuration for download.
export function agentConfig(server, key) {
  // Return an object with name, folder, text to the caller.
  return {name:'igso.properties', folder:'config/igso-worlds/{world}/', text:`endpoint=${agentEndpoint()}\nserver-id=${server.id}\nagent-key=${key}\ninterval-seconds=1\n`};
}  // End this block in agentConfig().

// The catalog contains only files present in the published download directory.
// [Sync] Match the selected loader and version to the available downloads.
export function modDownloads(loader, version) {
  if (!publishedMods[loader]?.includes(version)) {  // Run this branch if the negation of publishedMods[loader].includes(version).
    // Set other to minecraftLoaders.find(a callback receiving name). Take the first matching entry on minecraftLoaders using a callback receiving name.
    const other = minecraftLoaders.find(name => publishedMods[name]?.includes(version));
    // Builds link.
    const alternative = other ? ` <a class="text-link" href="downloads.html?loader=${other}&amp;version=${safe(version)}">View ${other} ${safe(version)}</a>` : '';
    // Set noForge to loader equals (same type and value) “Forge” and list.includes(version).
    const noForge = loader === 'Forge' && ['1.20.5','1.21.2'].includes(version);
    // Return markup to the caller. Builds paragraph. styled by .notice, .amber. inserts current values from noForge, alternative.
    return `<p class="notice amber">${noForge ? 'Forge did not publish a loader for this Minecraft release.' : 'A monitoring build for this combination is not available.'}${alternative}</p>`;
  }  // End this block in modDownloads().
  const file = `igso-${loader.toLowerCase()}-${version}`;  // Set file to formatted text populated from loader.toLowerCase(…), version.
  // Row 2 · Return markup to the caller.
  // Row 3 · Builds link. targets mods/${file}.zip?v=2.4.3. visible text includes “Download ZIP”. styled by .button. inserts current values from file.
  // Row 4 · Builds paragraph, code text.
  // Row 5 · Builds link.
  return `<div class="actions"><a class="button primary" href="mods/${file}.jar?v=2.4.3" download>Download JAR</a>
    <a class="button" href="mods/${file}.zip?v=2.4.3" download>Download ZIP</a></div>
    <p class="field-hint">If your browser blocks the JAR, download the ZIP and extract <code>${file}.jar</code>.
    <a class="text-link" href="https://github.com/Aboodivplay/Intelligent-Game-Server-Optimization/raw/refs/heads/main/mods/${file}.zip">GitHub ZIP mirror</a></p>`;
}  // End this block in modDownloads().

// [Sync] Render the installation steps for the selected connector.
export function modGuide(server) {
  const loader = server.loader;  // Set loader to server.loader.
  const version = server.minecraftVersion;  // Set version to server.minecraftVersion.
  const jar = `igso-${loader.toLowerCase()}-${version}.jar`;  // Set jar to formatted text populated from loader.toLowerCase(…), version.
  const downloads = modDownloads(loader, version);  // Set downloads to modDownloads(loader, version).
  // Builds section, section heading, link.
  if (!publishedMods[loader]?.includes(version)) return `<section class="panel panel-pad"><h2>${safe(loader)} ${safe(version)} monitoring</h2>${downloads}<a class="button" href="downloads.html">Browse all versions</a></section>`;
  // Row 2 · Return markup to the caller. Builds section, section heading. visible text includes “monitoring”. styled by .panel, .panel-pad. inserts current values from safe.
  // Row 3 · Builds paragraph, link.
  // Row 4 · Builds ol element, list item, code text.
  // Row 5 · Builds link.
  // Row 6 · Builds list item. visible text includes “Start the world.”. inserts current values from hostInstructions.
  // Row 7 · Builds list item, bold text, code text. visible text includes “Choose, Connect server → Pair with code, or, for an existing dashboard server, and 3 more”.
  // Row 8 · Builds paragraph. inserts current values from upgradeInstructions.
  // Row 9 · Builds expandable panel, expand/collapse control, pre element.
  // Row 10 · Call safe with server.id.
  // Row 11 · Supply agent-key=YOUR_PRIVATE_AGENT_KEY as part of modGuide.
  // Row 12 · Builds paragraph. visible text includes “Sampling accepts 1 to 5 seconds.”.
  // Row 13 · Builds subheading, paragraph, code text.
  // Row 14 · Closes paragraph markup.
  // Row 15 · Builds pre element. styled by .code. inserts current values from safe.
  // Row 16 · Builds container, link. targets collector.zip. visible text includes “Download SQLite collector”. styled by .actions, .button, .small.
  return `<section class="panel panel-pad"><h2>${safe(loader)} ${safe(version)} monitoring</h2>
    <p>IGSO Minecraft Connector 2.4.3 sends performance readings from the host to this dashboard.</p>${downloads}<p><a class="text-link" href="downloads.html?loader=${safe(loader)}&amp;version=${safe(version)}">Browse all versions</a></p>
    <ol><li>Close Minecraft and open the launcher profile that hosts your world. For a dedicated server, stop it and open the server folder. Put <code>${safe(jar)}</code> in <code>mods/</code>.
    ${loader==='Fabric' ? '<a class="text-link" href="https://modrinth.com/mod/fabric-api/versions?g='+safe(version)+'">Install the matching Fabric API</a> alongside it.' : ''}</li>
    <li>Start the world. ${hostInstructions}</li>
    <li>Choose <b>Connect server → Pair with code</b> or, for an existing dashboard server, <b>Settings → Pair this world</b>. Enter the code and keep the world unpaused. The connector saves <code>config/igso-worlds/{world}/igso.properties</code> and Overview shows the first readings.</li></ol>
    <p>${upgradeInstructions}</p>
    <details><summary>Agent configuration format</summary><pre class="code">endpoint=${safe(agentEndpoint())}
server-id=${safe(server.id)}
agent-key=YOUR_PRIVATE_AGENT_KEY
interval-seconds=1</pre><p>Sampling accepts 1 to 5 seconds.</p></details>
    <h3>Local SQLite recording</h3><p>To keep a local copy, extract the collector in the server directory. Set the agent endpoint in the properties file to <code>http://127.0.0.1:8765/telemetry</code>.
    Run this command before starting Minecraft to forward stored samples to this dashboard.</p>
    <pre class="code">python collector/collector.py --config config/igso-worlds/{world}/igso.properties --upstream ${safe(agentEndpoint())}</pre>
    <div class="actions"><a class="button small" href="collector.zip" download>Download SQLite collector</a></div></section>`;
}  // End this block in modGuide().
// ◆ Feature | Build loader choices, installation steps and connector configuration instructions.
