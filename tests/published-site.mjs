import { publishedMods } from '../mods/catalog.js';  // Import publishedMods from catalog.js.
import assert from 'node:assert/strict';  // Import assert from strict.
import { randomBytes } from 'node:crypto';  // Import randomBytes from node:crypto.
import { readFile } from 'node:fs/promises';  // Import readFile from promises.
import { config } from '../FD config.js';  // Import config from FD config.js.

const origin = new URL(config.websiteUrl).origin;  // Sets origin to new URL(config.websiteUrl).origin.
const page = await fetch(config.websiteUrl);  // Waits for and stores page using fetch(config.websiteUrl).
assert.equal(page.status, 200);  // Checks that these values are equal — page.status, 200.
// Checks the text against a pattern — await page.text(), /<title>Intelligent Game Server Optimization<\/title>/.
assert.match(await page.text(), /<title>Intelligent Game Server Optimization<\/title>/);

// These checks use the browser's public key and never create an account or send email.
const auth = config.supabaseUrl + '/auth/v1';  // Sets auth to config.supabaseUrl + '/auth/v1'.
// Waits for and stores settings using fetch(auth + '/settings', { headers: { apikey: config.publishableKey, Origin: origin } }).
const settings = await fetch(auth + '/settings', { headers: { apikey: config.publishableKey, Origin: origin } });
assert.equal(settings.status, 200);  // Checks that these values are equal — settings.status, 200.
// Requires this condition to pass — [origin, '*'].includes(settings.headers.get('access-control-allow-origin'.
assert.ok([origin, '*'].includes(settings.headers.get('access-control-allow-origin')));

// Waits for and stores preflight using fetch(auth + '/token?grant_type=password', {.
const preflight = await fetch(auth + '/token?grant_type=password', {
  method: 'OPTIONS',  // Set method in the test data so the check can exercise this case.
  // Set headers in the test data so the check can exercise this case.
  headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'apikey,content-type' },
});  // End the callback in published site.
assert.ok(preflight.ok);  // Requires this condition to pass — preflight.ok.
// Requires this condition to pass — [origin, '*'].includes(preflight.headers.get('access-control-allow-origin'.
assert.ok([origin, '*'].includes(preflight.headers.get('access-control-allow-origin')));

// Waits for and stores dashboard using fetch(config.supabaseUrl + '/functions/v1/' + config.functionName + '/dashboard', {.
const dashboard = await fetch(config.supabaseUrl + '/functions/v1/' + config.functionName + '/dashboard', {
  headers: { Origin: origin, apikey: config.publishableKey },  // Set headers in the test data so the check can exercise this case.
});  // End the callback in published site.
assert.equal(dashboard.status, 401);  // Checks that these values are equal — dashboard.status, 401.
// Checks that these values are equal — dashboard.headers.get('access-control-allow-origin'), origin.
assert.equal(dashboard.headers.get('access-control-allow-origin'), origin);
// Reports the operation result — 'Pages and Auth responded. The workspace rejected a request without a session.'.
console.log('Pages and Auth responded. The workspace rejected a request without a session.');

// Sets pairingUrl to config.supabaseUrl + '/functions/v1/' + config.functionName + '/pairings'.
const pairingUrl = config.supabaseUrl + '/functions/v1/' + config.functionName + '/pairings';
// Waits for and stores anonymousClaim using fetch(pairingUrl, {method:'POST', headers:{Origin:origin,'Content-Type':'application/json'}, body:'{}'}).
const anonymousClaim = await fetch(pairingUrl, {method:'POST', headers:{Origin:origin,'Content-Type':'application/json'}, body:'{}'});
assert.equal(anonymousClaim.status,401);  // Checks that these values are equal — anonymousClaim.status,401.
const unlinked = await fetch(pairingUrl+'/finish', {  // Waits for and stores unlinked using fetch(pairingUrl+'/finish', {.
  // Set method in the test data so the check can exercise this case.
  method:'POST', headers:{Authorization:'Bearer '+randomBytes(32).toString('hex'),'Content-Type':'application/json'},
  // Set body in the test data so the check can exercise this case.
  body:JSON.stringify({minute:Math.floor(Date.now()/60000),loader:'Fabric',minecraftVersion:'26.3'}),
});  // End the callback in published site.
assert.equal(unlinked.status,202);  // Checks that these values are equal — unlinked.status,202.
assert.deepEqual(await unlinked.json(),{state:'pending'});  // Compares the contents of both structures — await unlinked.json(),{state:'pending'}.
// Sets ownerMonitor to new URL('servers/00000000-0000-4000-8000-000000000001/monitor',pairingUrl).
const ownerMonitor = new URL('servers/00000000-0000-4000-8000-000000000001/monitor',pairingUrl);
assert.equal((await fetch(ownerMonitor)).status,401);  // Checks that these values are equal — (await fetch(ownerMonitor)).status,401.
for(const name of ['controls','records']){  // Repeats the block for const name of ['controls','records']).
  // Checks that these values are equal — (await fetch(new URL(name,ownerMonitor))).status,401.
  assert.equal((await fetch(new URL(name,ownerMonitor))).status,401);
}  // End this block in published site.

// An expired confirmation exercises the redirect without sending an email or using a real login code.
for (const explicit of [false, true]) {  // Repeats the block for const explicit of [false, true]).
  const link = new URL(auth + '/verify');  // Sets link to new URL(auth + '/verify').
  link.searchParams.set('type','signup');  // Calls link.searchParams.set in published site with 'type','signup'.
  // Calls link.searchParams.set in published site with 'token','0000000000000000000000000000000000000000000000000000000000000000'.
  link.searchParams.set('token','0000000000000000000000000000000000000000000000000000000000000000');
  // Checks (explicit) link.searchParams.set('redirect_to', config.websiteUrl); before continuing this branch.
  if (explicit) link.searchParams.set('redirect_to', config.websiteUrl);
  const response = await fetch(link, {redirect:'manual'});  // Waits for and stores response using fetch(link, {redirect:'manual'}).
  const destination = response.headers.get('location');  // Sets destination to response.headers.get('location').
  if (!destination) {  // Checks (!destination) before continuing this branch.
    // Calls console.warn in published site with 'Auth returned HTTP '+response.status+' without an email redirect.'.
    console.warn('Auth returned HTTP '+response.status+' without an email redirect.');
    continue;  // Move to the next item in the loop.
  }  // End this block in published site.
  const target = new URL(destination);  // Sets target to new URL(destination).
  const correct = target.origin + target.pathname === config.websiteUrl;  // Sets correct to target.origin + target.pathname === config.websiteUrl.
  const label = explicit ? 'requested callback' : 'default Site URL';  // Sets label to explicit ? 'requested callback' : 'default Site URL'.
  // Reports the operation result — label + ' points to ' + target.origin + target.pathname.
  console.log(label + ' points to ' + target.origin + target.pathname);
  // Checks (!correct) console.warn('::warning::Update the hosted Auth URL Configuration for the '+label+'.'); before continuing this branch.
  if (!correct) console.warn('::warning::Update the hosted Auth URL Configuration for the '+label+'.');
}  // End this block in published site.

// A published HTML error page can have HTTP 200. Check the archive signature as well.
// Waits for and stores library using fetch(new URL('downloads.html',config.websiteUrl)).
const library = await fetch(new URL('downloads.html',config.websiteUrl));
assert.equal(library.status,200);  // Checks that these values are equal — library.status,200.
assert.match(await library.text(),/Minecraft mod downloads/);  // Checks the text against a pattern — await library.text(),/Minecraft mod downloads/.
// Waits for Promise.all(Object.entries(publishedMods).map(async ([loader,versions]) => { before continuing published site.
await Promise.all(Object.entries(publishedMods).map(async ([loader,versions]) => {
  for (const version of versions) {  // Repeats the block for const version of versions).
    for (const extension of ['jar','zip']) {  // Repeats the block for const extension of ['jar','zip']).
      // Sets file to 'mods/igso-'+loader.toLowerCase()+'-'+version+'.'+extension.
      const file = 'mods/igso-'+loader.toLowerCase()+'-'+version+'.'+extension;
      const url = new URL(file, config.websiteUrl);  // Sets url to new URL(file, config.websiteUrl).
      url.searchParams.set('v', '2.4.3');  // Calls url.searchParams.set in published site with 'v', '2.4.3'.
      const response = await fetch(url);  // Waits for and stores response using fetch(url).
      assert.equal(response.status,200,file);  // Checks that these values are equal — response.status,200,file.
      // Waits for and stores expected using readFile(new URL('../'+file,import.meta.url)).
      const expected = await readFile(new URL('../'+file,import.meta.url));
      // Requires this condition to pass — Buffer.from(await response.arrayBuffer()).equals(expected),file+' returned a different build'.
      assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected),file+' returned a different build');
    }  // End this block in published site.
  }  // End this block in published site.
}));  // End the callback in published site.
// Reports the operation result — 'All published monitoring JAR and ZIP links returned archive bytes.'.
console.log('All published monitoring JAR and ZIP links returned archive bytes.');
