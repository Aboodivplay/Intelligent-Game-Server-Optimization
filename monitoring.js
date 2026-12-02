import { agentEndpoint, escapeHtml as safe } from './api.js?v=auth-20261128b';

import { publishedMods } from './mods/catalog.js';
import { minecraftLoaders } from './supabase/functions/igso-api/minecraft-versions.js';

export function loaderField(selected = '') {
  return `<label for="server-loader">Server software</label><select id="server-loader" name="loader" required>
    <option value="" disabled ${selected ? '' : 'selected'}>Choose your server software</option>
    ${minecraftLoaders.map(name => `<option value="${name}" ${selected === name ? 'selected' : ''}>${name}</option>`).join('')}</select>`;
}

// Both monitoring mods read the same properties file from the server's config folder.
export function agentConfig(server, key) {
  return {name:'igso.properties', folder:'config/', text:`endpoint=${agentEndpoint()}\nserver-id=${server.id}\nagent-key=${key}\ninterval-seconds=2\n`};
}

// The catalog contains only files present in the published download directory.
export function modDownloads(loader, version) {
  if (!publishedMods[loader]?.includes(version)) {
    const other = minecraftLoaders.find(name => publishedMods[name]?.includes(version));
    const alternative = other ? ` <a class="text-link" href="downloads.html?loader=${other}&amp;version=${safe(version)}">View ${other} ${safe(version)}</a>` : '';
    const noForge = loader === 'Forge' && ['1.20.5','1.21.2'].includes(version);
    return `<p class="notice amber">${noForge ? 'Forge did not publish a loader for this Minecraft release.' : 'A monitoring build for this combination is not available.'}${alternative}</p>`;
  }
  const file = `igso-${loader.toLowerCase()}-${version}`;
  const revision = loader === 'Fabric' ? '?v=1.1.0' : '';
  return `<div class="actions"><a class="button primary" href="mods/${file}.jar${revision}" download>Download JAR</a>
    <a class="button" href="mods/${file}.zip${revision}" download>Download ZIP</a></div>
    <p class="field-hint">If your browser blocks the JAR, download the ZIP and extract <code>${file}.jar</code>.
    <a class="text-link" href="https://github.com/Aboodivplay/Intelligent-Game-Server-Optimization/raw/refs/heads/main/mods/${file}.zip">GitHub ZIP mirror</a></p>`;
}

export function modGuide(server) {
  const loader = server.loader;
  const version = server.minecraftVersion;
  const jar = `igso-${loader.toLowerCase()}-${version}.jar`;
  const downloads = modDownloads(loader, version);
  if (!publishedMods[loader]?.includes(version)) return `<section class="panel panel-pad"><h2>${safe(loader)} ${safe(version)} monitoring</h2>${downloads}<a class="button" href="downloads.html">Browse all versions</a></section>`;
  return `<section class="panel panel-pad"><h2>${safe(loader)} ${safe(version)} monitoring</h2>
    ${downloads}<p><a class="text-link" href="downloads.html?loader=${safe(loader)}&amp;version=${safe(version)}">Browse all versions</a></p>
    <ol><li>${loader === 'Fabric' ? 'For singleplayer, close Minecraft and open the launcher profile that owns your world. In Modrinth, use the profile’s Open folder option. For a dedicated server, stop it and open its server folder.' : 'Stop the dedicated server and open its server folder.'} Place <code>${safe(jar)}</code> in <code>mods/</code>.
    ${loader==='Fabric' ? '<a class="text-link" href="https://modrinth.com/mod/fabric-api/versions?g='+safe(version)+'">Install Fabric API for this Minecraft version</a> alongside it.' : ''}</li>
    <li>Copy the private file from registration into <code>config/igso.properties</code> in that same folder. If the browser added a number to the filename, rename the copy to <code>igso.properties</code>. The dashboard supplies the endpoint and key. In Settings, Replace agent key downloads a fresh configuration if needed.</li>
    <li>${loader === 'Fabric' ? 'Restart Minecraft and open your world, or start the dedicated server. Keep singleplayer unpaused. A remote multiplayer server needs its own installation by the host.' : 'Start the server.'} Overview shows CPU, heap, TPS, MSPT, entities and players after the first sample.</li></ol>
    <details><summary>Agent configuration format</summary><pre class="code">endpoint=${safe(agentEndpoint())}
server-id=${safe(server.id)}
agent-key=YOUR_PRIVATE_AGENT_KEY
interval-seconds=2</pre><p>Sampling accepts 1 to 5 seconds.</p></details>
    <h3>Local SQLite recording</h3><p>To keep a local copy, extract the collector in the server directory. Set the agent endpoint in the properties file to <code>http://127.0.0.1:8765/telemetry</code>.
    Run this command before starting Minecraft to forward stored samples to this dashboard.</p>
    <pre class="code">python collector/collector.py --config config/igso.properties --upstream ${safe(agentEndpoint())}</pre>
    <div class="actions"><a class="button small" href="collector.zip" download>Download SQLite collector</a></div></section>`;
}
