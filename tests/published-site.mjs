import { publishedMods } from '../mods/catalog.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { config } from '../FD config.js';

const origin = new URL(config.websiteUrl).origin;
const page = await fetch(config.websiteUrl);
assert.equal(page.status, 200);
assert.match(await page.text(), /<title>Intelligent Game Server Optimization<\/title>/);

// These checks use the browser's public key and never create an account or send email.
const auth = config.supabaseUrl + '/auth/v1';
const settings = await fetch(auth + '/settings', { headers: { apikey: config.publishableKey, Origin: origin } });
assert.equal(settings.status, 200);
assert.ok([origin, '*'].includes(settings.headers.get('access-control-allow-origin')));

const preflight = await fetch(auth + '/token?grant_type=password', {
  method: 'OPTIONS',
  headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'apikey,content-type' },
});
assert.ok(preflight.ok);
assert.ok([origin, '*'].includes(preflight.headers.get('access-control-allow-origin')));

const dashboard = await fetch(config.supabaseUrl + '/functions/v1/' + config.functionName + '/dashboard', {
  headers: { Origin: origin, apikey: config.publishableKey },
});
assert.equal(dashboard.status, 401);
assert.equal(dashboard.headers.get('access-control-allow-origin'), origin);
console.log('Pages and Auth responded. The workspace rejected a request without a session.');

const pairingUrl = config.supabaseUrl + '/functions/v1/' + config.functionName + '/pairings';
const anonymousClaim = await fetch(pairingUrl, {method:'POST', headers:{Origin:origin,'Content-Type':'application/json'}, body:'{}'});
assert.equal(anonymousClaim.status,401);
const unlinked = await fetch(pairingUrl+'/finish', {
  method:'POST', headers:{Authorization:'Bearer '+randomBytes(32).toString('hex'),'Content-Type':'application/json'},
  body:JSON.stringify({minute:Math.floor(Date.now()/60000),loader:'Fabric',minecraftVersion:'26.3'}),
});
assert.equal(unlinked.status,202);
assert.deepEqual(await unlinked.json(),{state:'pending'});
const ownerMonitor = new URL('servers/00000000-0000-4000-8000-000000000001/monitor',pairingUrl);
assert.equal((await fetch(ownerMonitor)).status,401);
for(const name of ['controls','records']){
  assert.equal((await fetch(new URL(name,ownerMonitor))).status,401);
}

// An expired confirmation exercises the redirect without sending an email or using a real login code.
for (const explicit of [false, true]) {
  const link = new URL(auth + '/verify');
  link.searchParams.set('type','signup');
  link.searchParams.set('token','0000000000000000000000000000000000000000000000000000000000000000');
  if (explicit) link.searchParams.set('redirect_to', config.websiteUrl);
  const response = await fetch(link, {redirect:'manual'});
  const destination = response.headers.get('location');
  if (!destination) {
    console.warn('Auth returned HTTP '+response.status+' without an email redirect.');
    continue;
  }
  const target = new URL(destination);
  const correct = target.origin + target.pathname === config.websiteUrl;
  const label = explicit ? 'requested callback' : 'default Site URL';
  console.log(label + ' points to ' + target.origin + target.pathname);
  if (!correct) console.warn('::warning::Update the hosted Auth URL Configuration for the '+label+'.');
}

// A published HTML error page can have HTTP 200. Check the archive signature as well.
const library = await fetch(new URL('downloads.html',config.websiteUrl));
assert.equal(library.status,200);
assert.match(await library.text(),/Minecraft mod downloads/);
await Promise.all(Object.entries(publishedMods).map(async ([loader,versions]) => {
  for (const version of versions) {
    for (const extension of ['jar','zip']) {
      const file = 'mods/igso-'+loader.toLowerCase()+'-'+version+'.'+extension;
      const url = new URL(file, config.websiteUrl);
      url.searchParams.set('v', '2.4.3');
      const response = await fetch(url);
      assert.equal(response.status,200,file);
      const expected = await readFile(new URL('../'+file,import.meta.url));
      assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected),file+' returned a different build');
    }
  }
}));
console.log('All published monitoring JAR and ZIP links returned archive bytes.');
