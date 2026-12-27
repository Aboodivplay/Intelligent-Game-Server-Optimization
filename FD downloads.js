import { minecraftLoaders, minecraftVersions } from './supabase/functions/igso-api/BD minecraft-versions.js';
// Keep the public download instructions consistent with the signed-in setup screen.
import { hostInstructions, upgradeInstructions, modDownloads } from './FD monitoring.js?v=connector-243';
import { publishedMods } from './mods/catalog.js';

const loader = document.querySelector('#loader');
const version = document.querySelector('#version');
const query = new URLSearchParams(location.search);
for (const name of minecraftLoaders) loader.add(new Option(name, name));
for (const release of [...minecraftVersions].reverse()) version.add(new Option(release, release));
loader.value = minecraftLoaders.includes(query.get('loader')) ? query.get('loader') : 'Fabric';
version.value = minecraftVersions.includes(query.get('version')) ? query.get('version') : minecraftVersions.at(-1);

// [Sync] Update the download link for the selected Minecraft version and loader.
function showDownload() {
  const name = loader.value;
  const game = version.value;
  // Preserve the selection when an admin copies this page's address.
  const url = new URL(location.href);
  url.searchParams.set('loader', name);
  url.searchParams.set('version', game);
  history.replaceState(null, '', url);
  const install = publishedMods[name].includes(game) ? `<p>Close Minecraft or stop the dedicated server. Put the JAR in the host profile’s or dedicated server’s <code>mods/</code> folder.
    ${name === 'Fabric' ? `Install <a class="text-link" href="https://modrinth.com/mod/fabric-api/versions?g=${game}">Fabric API for ${game}</a> alongside it.` : ''}
    Start the world. ${hostInstructions} Choose <b>Connect server → Pair with code</b> in <a class="text-link" href="./#minecraft">your dashboard</a>. Keep the world unpaused until it connects. The connector saves its settings automatically. </p><p>${upgradeInstructions}</p>` : '';
  document.querySelector('#download-result').innerHTML = `<h2>${name} ${game}</h2>${modDownloads(name, game)}${install}`;
}

loader.addEventListener('change', showDownload);
version.addEventListener('change', showDownload);
showDownload();
// ○ Supporting | Match the selected game and loader to a connector download.
