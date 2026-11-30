import { minecraftLoaders, minecraftVersions } from './supabase/functions/igso-api/minecraft-versions.js';
import { modDownloads } from './monitoring.js?v=mods-20261128';
import { publishedMods } from './mods/catalog.js';

const loader = document.querySelector('#loader');
const version = document.querySelector('#version');
const query = new URLSearchParams(location.search);
for (const name of minecraftLoaders) loader.add(new Option(name, name));
for (const release of [...minecraftVersions].reverse()) version.add(new Option(release, release));
loader.value = minecraftLoaders.includes(query.get('loader')) ? query.get('loader') : 'Fabric';
version.value = minecraftVersions.includes(query.get('version')) ? query.get('version') : minecraftVersions.at(-1);

function showDownload() {
  const name = loader.value;
  const game = version.value;
  // Preserve the selection when an admin copies this page's address.
  const url = new URL(location.href);
  url.searchParams.set('loader', name);
  url.searchParams.set('version', game);
  history.replaceState(null, '', url);
  const install = publishedMods[name].includes(game) ? `<p>Stop your server, place the JAR in <code>mods/</code> and your private <code>igso.properties</code> in <code>config/</code>, then restart.
    ${name === 'Fabric' ? `Install <a class="text-link" href="https://modrinth.com/mod/fabric-api/versions?g=${game}">Fabric API for ${game}</a> alongside the mod.` : ''}</p>` : '';
  document.querySelector('#download-result').innerHTML = `<h2>${name} ${game}</h2>${modDownloads(name, game)}${install}`;
}

loader.addEventListener('change', showDownload);
version.addEventListener('change', showDownload);
showDownload();
