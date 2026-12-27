// Import minecraftLoaders, minecraftVersions from BD minecraft-versions.js.
import { minecraftLoaders, minecraftVersions } from './supabase/functions/igso-api/BD minecraft-versions.js';
// Keep the public download instructions consistent with the signed-in setup screen.
// Import hostInstructions, upgradeInstructions, modDownloads from FD monitoring.js.
import { hostInstructions, upgradeInstructions, modDownloads } from './FD monitoring.js?v=connector-243';
import { publishedMods } from './mods/catalog.js';  // Import publishedMods from catalog.js.

// Set loader to document.querySelector(“#loader”). Find the first DOM element matching on document using “#loader”.
const loader = document.querySelector('#loader');
// Set version to document.querySelector(“#version”). Find the first DOM element matching on document using “#version”.
const version = document.querySelector('#version');
const query = new URLSearchParams(location.search);  // Set query to a new URLSearchParams instance initialized with location.search.
// Iterate over minecraftLoaders, binding each element to name. Declare name for later assignment. Call loader.add with a new Option instance initialized with name.
for (const name of minecraftLoaders) loader.add(new Option(name, name));
// Iterate over list.reverse(), binding each element to release.
for (const release of [...minecraftVersions].reverse()) version.add(new Option(release, release));
// Set loader.value to query.get(“loader”) when minecraftLoaders.includes(query.get(“loader”)), otherwise “Fabric”.
loader.value = minecraftLoaders.includes(query.get('loader')) ? query.get('loader') : 'Fabric';
// Set version.value to query.get(“version”) when minecraftVersions.includes(query.get(“version”)), otherwise minecraftVersions.at(the negative of 1).
version.value = minecraftVersions.includes(query.get('version')) ? query.get('version') : minecraftVersions.at(-1);

// [Sync] Update the download link for the selected Minecraft version and loader.
function showDownload() {
  const name = loader.value;  // Set name to loader.value.
  const game = version.value;  // Set game to version.value.
  // Preserve the selection when an admin copies this page's address.
  const url = new URL(location.href);  // Set url to a new URL instance initialized with location.href.
  url.searchParams.set('loader', name);  // Call url.searchParams.set with “loader”, name.
  url.searchParams.set('version', game);  // Call url.searchParams.set with “version”, game.
  history.replaceState(null, '', url);  // Call history.replaceState with null, “”, url.
  // Row 2 · Builds paragraph, code text. visible text includes “Close Minecraft or stop the dedicated server. Put the JAR in…, mods/, folder.”.
  // Row 3 · Builds link.
  // Row 4 · Builds bold text, link, paragraph.
  const install = publishedMods[name].includes(game) ? `<p>Close Minecraft or stop the dedicated server. Put the JAR in the host profile’s or dedicated server’s <code>mods/</code> folder.
    ${name === 'Fabric' ? `Install <a class="text-link" href="https://modrinth.com/mod/fabric-api/versions?g=${game}">Fabric API for ${game}</a> alongside it.` : ''}
    Start the world. ${hostInstructions} Choose <b>Connect server → Pair with code</b> in <a class="text-link" href="./#minecraft">your dashboard</a>. Keep the world unpaused until it connects. The connector saves its settings automatically. </p><p>${upgradeInstructions}</p>` : '';
  // Replace the element’s HTML. Builds section heading. inserts current values from name, game, modDownloads, install.
  document.querySelector('#download-result').innerHTML = `<h2>${name} ${game}</h2>${modDownloads(name, game)}${install}`;
}  // End this block in showDownload().

loader.addEventListener('change', showDownload);  // Register an event listener on loader using “change”, showDownload.
version.addEventListener('change', showDownload);  // Register an event listener on version using “change”, showDownload.
showDownload();  // Call showDownload without arguments.
// ○ Supporting | Match the selected game and loader to a connector download.
