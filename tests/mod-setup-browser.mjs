import assert from 'node:assert/strict';  // Import assert from strict.
import { chromium } from 'playwright-core';  // Import chromium from playwright-core.
import { readFile } from 'node:fs/promises';  // Import readFile from promises.
import { publishedMods } from '../mods/catalog.js';  // Import publishedMods from catalog.js.
// Import minecraftVersions from BD minecraft-versions.js.
import { minecraftVersions } from '../supabase/functions/igso-api/BD minecraft-versions.js';

// Check the UI contract for registering each supported mod loader and game version.
// Use the actual JAR and ZIP files served from this checkout.
const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:4173';  // Sets origin to process.env.TEST_ORIGIN || 'http://127.0.0.1:4173'.
// Waits for and stores browser using chromium.launch({channel:process.env.TEST_BROWSER_CHANNEL || 'chrome'}).
const browser = await chromium.launch({channel:process.env.TEST_BROWSER_CHANNEL || 'chrome'});
try {  // Start the operation whose errors are handled below.
  const publicPage = await browser.newPage();  // Waits for and stores publicPage using browser.newPage().
  // Loads the test page using publicPage.goto(origin+'/downloads.html?loader=Fabric&version=1.20.1').
  await publicPage.goto(origin+'/downloads.html?loader=Fabric&version=1.20.1');
  for (const loader of ['Forge','Fabric']) {  // Repeats the block for const loader of ['Forge','Fabric']).
    // Chooses the requested option using publicPage.getByLabel('Server software').selectOption(loader).
    await publicPage.getByLabel('Server software').selectOption(loader);
    for (const version of minecraftVersions) {  // Repeats the block for const version of minecraftVersions).
      // Chooses the requested option using publicPage.getByLabel('Minecraft version').selectOption(version).
      await publicPage.getByLabel('Minecraft version').selectOption(version);
      // Waits for the expected browser state using publicPage.getByRole('heading',{name:loader+' '+version,exact:true}).waitFor().
      await publicPage.getByRole('heading',{name:loader+' '+version,exact:true}).waitFor();
      // Sets jar to publicPage.getByRole('link',{name:'Download JAR',exact:true}).
      const jar = publicPage.getByRole('link',{name:'Download JAR',exact:true});
      if (!publishedMods[loader].includes(version)) {  // Checks (!publishedMods[loader].includes(version)) before continuing this branch.
        assert.equal(await jar.count(),0);  // Checks that these values are equal — await jar.count(),0.
        // Waits for the expected browser state using publicPage.getByRole('link',{name:'View Fabric '+version}).waitFor().
        await publicPage.getByRole('link',{name:'View Fabric '+version}).waitFor();
        continue;  // Move to the next item in the loop.
      }  // End this block in mod setup browser.
      const stem = 'mods/igso-'+loader.toLowerCase()+'-'+version;  // Sets stem to 'mods/igso-'+loader.toLowerCase()+'-'+version.
      // Checks that these values are equal — await jar.getAttribute('href'),stem+'.jar?v=2.4.3'.
      assert.equal(await jar.getAttribute('href'),stem+'.jar?v=2.4.3');
      // Checks that these values are equal — await publicPage.getByRole('link',{name:'Download ZIP',exact:true}).getAttribute('href'),stem+'.zip?v=2.4.3'.
      assert.equal(await publicPage.getByRole('link',{name:'Download ZIP',exact:true}).getAttribute('href'),stem+'.zip?v=2.4.3');
    }  // End this block in mod setup browser.
  }  // End this block in mod setup browser.
  const saved = publicPage.waitForEvent('download');  // Sets saved to publicPage.waitForEvent('download').
  // Clicks the selected control using publicPage.getByRole('link',{name:'Download ZIP',exact:true}).click().
  await publicPage.getByRole('link',{name:'Download ZIP',exact:true}).click();
  // Checks that these values are equal — (await saved).suggestedFilename(),'igso-fabric-26.3.zip'.
  assert.equal((await saved).suggestedFilename(),'igso-fabric-26.3.zip');
  await publicPage.close();  // Closes the test resource using publicPage.close().

  // Use the form as an owner for both the first connection and a later re-pair.
  const pairingPage = await browser.newPage();  // Waits for and stores pairingPage using browser.newPage().
  // Sets pairedServer to {id:'7da57021-43d2-49f2-9b87-ed341ae8448f',name:'LAN survival',loader:'Fabric',minecraftVersion:'26.3',threshold:80….
  const pairedServer = {id:'7da57021-43d2-49f2-9b87-ed341ae8448f',name:'LAN survival',loader:'Fabric',minecraftVersion:'26.3',threshold:80};
  let linked = false;  // Sets linked to false.
  let claims = 0;  // Sets claims to 0.
  let statusChecks = 0;  // Sets statusChecks to 0.
  const testCode = 'TEST-1234-5678-90AB-CDEF';  // Sets testCode to 'TEST-1234-5678-90AB-CDEF'.
  // Intercepts a request with the test response using pairingPage.route('** /api/**',async route => {.
  await pairingPage.route('**/api/**',async route => {
    const req = route.request();  // Sets req to route.request().
    const path = new URL(req.url()).pathname;  // Sets path to new URL(req.url()).pathname.
    // Checks (path === '/api/auth/me') before continuing this branch.
    if (path === '/api/auth/me') return route.fulfill({json:{user:{id:'owner',name:'Admin'}}});
    // Checks (path === '/api/dashboard') before continuing this branch.
    if (path === '/api/dashboard') return route.fulfill({json:{servers:linked?[pairedServer]:[],telemetry:[],audit:[],commands:[],playerStates:[]}});
    // Checks (path === '/api/pairings' && req.method() === 'POST') before continuing this branch.
    if (path === '/api/pairings' && req.method() === 'POST') {
      // Sets expected to claims === 0 ? {name:pairedServer.name} : {serverId:pairedServer.id}.
      const expected = claims === 0 ? {name:pairedServer.name} : {serverId:pairedServer.id};
      // Compares the contents of both structures — req.postDataJSON(),{code:testCode,...expected}.
      assert.deepEqual(req.postDataJSON(),{code:testCode,...expected});
      claims++;  // Count one more occurrence in claims.
      statusChecks = 0;  // Sets statusChecks to 0.
      // Returns route.fulfill({status:202,json:{requestId:'request',expiresAt:new Date(Date.now()+60000).toISOString()}}).
      return route.fulfill({status:202,json:{requestId:'request',expiresAt:new Date(Date.now()+60000).toISOString()}});
    }  // End this block in mod setup browser.
    if (path === '/api/pairings/request') {  // Checks (path === '/api/pairings/request') before continuing this branch.
      if (++statusChecks === 1) return route.fulfill({json:{state:'pending'}});  // Checks (++statusChecks === 1) before continuing this branch.
      linked = true;  // Sets linked to true.
      // Returns route.fulfill({json:{state:'connected',serverId:pairedServer.id}}).
      return route.fulfill({json:{state:'connected',serverId:pairedServer.id}});
    }  // End this block in mod setup browser.
    // Returns route.fulfill({status:404,json:{error:'Unexpected pairing request'}}).
    return route.fulfill({status:404,json:{error:'Unexpected pairing request'}});
  });  // End the callback in mod setup browser.
  await pairingPage.goto(origin+'/#minecraft');  // Loads the test page using pairingPage.goto(origin+'/#minecraft').
  for (const existing of [false,true]) {  // Repeats the block for const existing of [false,true]).
    if (existing) {  // Checks (existing) before continuing this branch.
      // Clicks the selected control using pairingPage.getByRole('button',{name:'Settings',exact:true}).click().
      await pairingPage.getByRole('button',{name:'Settings',exact:true}).click();
      // Clicks the selected control using pairingPage.getByRole('button',{name:'Pair this world',exact:true}).click().
      await pairingPage.getByRole('button',{name:'Pair this world',exact:true}).click();
    } else {  // Handle the alternative when the preceding condition is false.
      await pairingPage.locator('#connect-server').click();  // Clicks the selected control using pairingPage.locator('#connect-server').click().
      // Enters the test input using pairingPage.getByLabel('World name on dashboard').fill(pairedServer.name).
      await pairingPage.getByLabel('World name on dashboard').fill(pairedServer.name);
    }  // End this block in mod setup browser.
    // Enters the test input using pairingPage.getByLabel('Minecraft pairing code').fill(testCode).
    await pairingPage.getByLabel('Minecraft pairing code').fill(testCode);
    // Clicks the selected control using pairingPage.getByRole('button',{name:'Pair world',exact:true}).click().
    await pairingPage.getByRole('button',{name:'Pair world',exact:true}).click();
    // Waits for the expected browser state using pairingPage.getByText(/Waiting for your world/).waitFor().
    await pairingPage.getByText(/Waiting for your world/).waitFor();
    // Waits for the expected browser state using pairingPage.getByRole('dialog').waitFor({state:'hidden'}).
    await pairingPage.getByRole('dialog').waitFor({state:'hidden'});
    // Waits for the expected browser state using pairingPage.getByText('World connected.',{exact:true}).waitFor().
    await pairingPage.getByText('World connected.',{exact:true}).waitFor();
    assert.equal(statusChecks,2);  // Checks that these values are equal — statusChecks,2.
  }  // End this block in mod setup browser.
  assert.equal(claims,2);  // Checks that these values are equal — claims,2.
  await pairingPage.close();  // Closes the test resource using pairingPage.close().
  for (const loader of ['Forge','Fabric']) {  // Repeats the block for const loader of ['Forge','Fabric']).
    for (const version of ['1.20.1','1.21.4','26.3']) {  // Repeats the block for const version of ['1.20.1','1.21.4','26.3']).
      const page = await browser.newPage();  // Waits for and stores page using browser.newPage().
      const errors = [];  // Sets errors to [].
      page.on('pageerror', e => errors.push(e.message));  // Calls page.on in mod setup browser with 'pageerror', e => errors.push(e.message.
      const serverId = '06aa639b-ac53-4cb6-b2af-7ad7655d04ce';  // Sets serverId to '06aa639b-ac53-4cb6-b2af-7ad7655d04ce'.
      const serverName = loader + ' ' + version + ' test server';  // Sets serverName to loader + ' ' + version + ' test server'.
      const fixtureKey = 'b'.repeat(64);  // Sets fixtureKey to 'b'.repeat(64).
      const rgbaTile=Buffer.alloc(80*80*4);  // Sets rgbaTile to Buffer.alloc(80*80*4).
      // Repeats the block for let i=0;i<rgbaTile.length;i+=4) rgbaTile.set([132,145,75,255],i);.
      for(let i=0;i<rgbaTile.length;i+=4) rgbaTile.set([132,145,75,255],i);
      rgbaTile.set([0,0,0,0],0);  // Calls rgbaTile.set in mod setup browser with [0,0,0,0],0.
      let server;  // Reserve server for a value assigned later.
      let sample;  // Reserve sample for a value assigned later.
      // Later return an expired snapshot to check that the screen drops its coordinates.
      let stale = false;  // Sets stale to false.
      await page.route('**/api/**', async route => {  // Intercepts a request with the test response using page.route('** /api/**', async route => {.
        const req=route.request();  // Sets req to route.request().
        const path=new URL(req.url()).pathname;  // Sets path to new URL(req.url()).pathname.
        // Checks (path === '/api/auth/me') before continuing this branch.
        if (path === '/api/auth/me') return route.fulfill({json:{user:{id:'owner',name:'Admin'}}});
        // Checks (path === '/api/dashboard') before continuing this branch.
        if (path === '/api/dashboard') return route.fulfill({json:{servers:server?[server]:[],telemetry:sample?[sample]:[],prediction:sample?{
          // Set state in the test data so the check can exercise this case.
          state:'ready',score:.827,threshold:.8,elevated:true,horizonMinutes:5,modelVersion:'igso-lstm-5m-v1',observedAt:sample.timestamp
        }:{state:'offline'},audit:[],commands:[],playerStates:[]}});  // Finish the nested callback and close the call.
        // Checks (path === '/api/servers/'+serverId+'/monitor') before continuing this branch.
        if (path === '/api/servers/'+serverId+'/monitor') return route.fulfill({json:{
          // Set prediction in the test data so the check can exercise this case.
          prediction:{state:'ready',threshold:.8,score:.827,elevated:true,horizonMinutes:5,modelVersion:'igso-lstm-5m-v1',observedAt:new Date().toISOString()},
          emailEnabled:true,emailConfigured:false,playerCount:2,  // Set emailEnabled in the test data so the check can exercise this case.
          // Move the capture time into the past when checking expiry.
          // Set observedAt in the test data so the check can exercise this case.
          observedAt:new Date(Date.now() - (stale ? 60000 : 6000)).toISOString(),playerMap:{hostPaired:true,addons:{xaerominimap:version==='1.20.1'?'24.1.0':'26.6.2'},players:[{host:true,operator:false,mapSource:'xaero-world-map',xaeroSize:80,xaeroPixels:rgbaTile.toString('base64'),heading:45,name:'WorldHost',x:11,y:70,z:22,dimension:'minecraft:overworld',heights:Array(25).fill(70),terrain:'29a'.repeat(400)},{operator:true,name:'Guest',x:-13,y:64,z:32,dimension:'minecraft:overworld',heights:Array(25).fill(64),terrain:'375'.repeat(400)}]},
          // Set crashes in the test data so the check can exercise this case.
          crashes:[{time:new Date().toISOString(),log:{category:'ticking_entity',exceptions:['java.lang.IllegalArgumentException'],frames:['example.Mod.tick']},samples:80,scored:20,warnings:0,lastScore:.32,lastThreshold:.8}]
        }});  // End the callback in mod setup browser.
        // Checks (path === '/api/servers' && req.method() === 'POST') before continuing this branch.
        if (path === '/api/servers' && req.method() === 'POST') {
          const fields = req.postDataJSON();  // Sets fields to req.postDataJSON().
          // Compares the contents of both structures — fields,{name:serverName,minecraftVersion:version,loader}.
          assert.deepEqual(fields,{name:serverName,minecraftVersion:version,loader});
          // Sets server to {id:serverId,...fields,threshold:80,manualOverride:false,online:false}.
          server = {id:serverId,...fields,threshold:80,manualOverride:false,online:false};
          // Returns route.fulfill({status:201,json:{server,agentKey:fixtureKey}}).
          return route.fulfill({status:201,json:{server,agentKey:fixtureKey}});
        }  // End this block in mod setup browser.
        // Checks (path === '/api/servers/'+serverId && req.method() === 'PATCH') before continuing this branch.
        if (path === '/api/servers/'+serverId && req.method() === 'PATCH') {
          const changes = req.postDataJSON();  // Sets changes to req.postDataJSON().
          assert.equal(changes.minecraftVersion, '26.1.2');  // Checks that these values are equal — changes.minecraftVersion, '26.1.2'.
          server = {...server, ...changes};  // Sets server to {...server, ...changes}.
          return route.fulfill({json:{server}});  // Returns route.fulfill({json:{server}}).
        }  // End this block in mod setup browser.
        // Returns route.fulfill({status:404,json:{error:'Unexpected fixture request'}}).
        return route.fulfill({status:404,json:{error:'Unexpected fixture request'}});
      });  // End the callback in mod setup browser.
      await page.goto(origin+'/#minecraft');  // Loads the test page using page.goto(origin+'/#minecraft').
      await page.locator('#connect-server').click();  // Clicks the selected control using page.locator('#connect-server').click().
      // Clicks the selected control using page.getByRole('button',{name:'Manual setup'}).click().
      await page.getByRole('button',{name:'Manual setup'}).click();
      await page.getByLabel('Server name').fill(serverName);  // Enters the test input using page.getByLabel('Server name').fill(serverName).
      // Chooses the requested option using page.getByLabel('Server software').selectOption(loader).
      await page.getByLabel('Server software').selectOption(loader);
      // Chooses the requested option using page.getByLabel('Minecraft version').selectOption(version).
      await page.getByLabel('Minecraft version').selectOption(version);
      // Clicks the selected control using page.getByRole('button',{name:'Create connection'}).click().
      await page.getByRole('button',{name:'Create connection'}).click();
      const modal=page.getByRole('dialog');  // Sets modal to page.getByRole('dialog').
      // Waits for the expected browser state using modal.getByRole('heading',{name:'Save your agent configuration'}).waitFor().
      await modal.getByRole('heading',{name:'Save your agent configuration'}).waitFor();
      // Requires this condition to pass — !(await page.locator('body').innerText()).includes(fixtureKey.
      assert.ok(!(await page.locator('body').innerText()).includes(fixtureKey));
      const download=page.waitForEvent('download');  // Sets download to page.waitForEvent('download').
      // Clicks the selected control using modal.getByRole('button',{name:'Download igso.properties'}).click().
      await modal.getByRole('button',{name:'Download igso.properties'}).click();
      const file = await download;  // Waits for and stores file using download.
      assert.equal(file.suggestedFilename(),'igso.properties');  // Checks that these values are equal — file.suggestedFilename(),'igso.properties'.
      // Waits for and stores configuration using readFile(await file.path(), 'utf8').
      const configuration = await readFile(await file.path(), 'utf8');
      // Requires this condition to pass — configuration.includes('server-id='+serverId) && configuration.includes('agent-key='+fixtureKey.
      assert.ok(configuration.includes('server-id='+serverId) && configuration.includes('agent-key='+fixtureKey));
      assert.match(configuration,/interval-seconds=1/);  // Checks the text against a pattern — configuration,/interval-seconds=1/.
      await modal.waitFor({state:'hidden'});  // Waits for the expected browser state using modal.waitFor({state:'hidden'}).
      if (version === '1.21.4') {  // Checks (version === '1.21.4') before continuing this branch.
        // Waits for the expected browser state using page.getByRole('heading',{name:loader+' '+version+' monitoring'}).waitFor().
        await page.getByRole('heading',{name:loader+' '+version+' monitoring'}).waitFor();
        // Checks that these values are equal — await page.getByRole('link',{name:'Download JAR',exact:true}).getAttribute('href'),'mods/igso-'+loader.toLowerCase(….
        assert.equal(await page.getByRole('link',{name:'Download JAR',exact:true}).getAttribute('href'),'mods/igso-'+loader.toLowerCase()+'-'+version+'.jar?v=2.4.3');
        // Clicks the selected control using page.getByRole('button',{name:'Settings',exact:true}).click().
        await page.getByRole('button',{name:'Settings',exact:true}).click();
        // Chooses the requested option using page.getByLabel('Minecraft version').selectOption('26.1.2').
        await page.getByLabel('Minecraft version').selectOption('26.1.2');
        // Clicks the selected control using page.getByRole('button',{name:'Save policy'}).click().
        await page.getByRole('button',{name:'Save policy'}).click();
        // Waits for the expected browser state using page.getByText('Server policy saved.').waitFor().
        await page.getByText('Server policy saved.').waitFor();
        await page.reload();  // Waits for page.reload() before continuing mod setup browser.
        // Clicks the selected control using page.getByRole('button',{name:'Settings',exact:true}).click().
        await page.getByRole('button',{name:'Settings',exact:true}).click();
        // Checks that these values are equal — await page.getByLabel('Minecraft version').inputValue(),'26.1.2'.
        assert.equal(await page.getByLabel('Minecraft version').inputValue(),'26.1.2');
        // Clicks the selected control using page.getByRole('button',{name:'Agent setup',exact:true}).click().
        await page.getByRole('button',{name:'Agent setup',exact:true}).click();
        // Waits for the expected browser state using page.getByRole('heading',{name:loader+' 26.1.2 monitoring'}).waitFor().
        await page.getByRole('heading',{name:loader+' 26.1.2 monitoring'}).waitFor();
        assert.deepEqual(errors,[]);  // Compares the contents of both structures — errors,[].
        await page.close();  // Closes the test resource using page.close().
        continue;  // Move to the next item in the loop.
      }  // End this block in mod setup browser.
      // Waits for the expected browser state using page.getByRole('heading',{name:loader+' '+version+' monitoring'}).waitFor().
      await page.getByRole('heading',{name:loader+' '+version+' monitoring'}).waitFor();
      const filename='igso-'+loader.toLowerCase()+'-'+version+'.jar';  // Sets filename to 'igso-'+loader.toLowerCase()+'-'+version+'.jar'.
      const jar=page.getByRole('link',{name:'Download JAR',exact:true});  // Sets jar to page.getByRole('link',{name:'Download JAR',exact:true}).
      // Checks that these values are equal — await jar.getAttribute('href'),'mods/'+filename+'?v=2.4.3'.
      assert.equal(await jar.getAttribute('href'),'mods/'+filename+'?v=2.4.3');
      // Sets collector to page.getByRole('link',{name:'Download SQLite collector'}).
      const collector=page.getByRole('link',{name:'Download SQLite collector'});
      // Checks that these values are equal — await collector.getAttribute('href'),'collector.zip'.
      assert.equal(await collector.getAttribute('href'),'collector.zip');
      if (version === '1.20.1') {  // Checks (version === '1.20.1') before continuing this branch.
        const guide = page.locator('#content details');  // Sets guide to page.locator('#content details').
        await guide.locator('summary').click();  // Clicks the selected control using guide.locator('summary').click().
        await page.waitForTimeout(5500);  // Waits for page.waitForTimeout(5500) before continuing mod setup browser.
        assert.equal(await guide.getAttribute('open'),'');  // Checks that these values are equal — await guide.getAttribute('open'),''.
      }  // End this block in mod setup browser.
      // These static downloads must resolve to ZIP/JAR bytes, not an HTML fallback.
      for (const link of [jar,collector]) {  // Repeats the block for const link of [jar,collector]).
        // Waits for and stores response using page.request.get(new URL(await link.getAttribute('href'),origin+'/').href).
        const response=await page.request.get(new URL(await link.getAttribute('href'),origin+'/').href);
        assert.equal(response.status(),200);  // Checks that these values are equal — response.status(),200.
        // Checks that these values are equal — (await response.body()).readUInt32LE(0),0x04034b50.
        assert.equal((await response.body()).readUInt32LE(0),0x04034b50);
      }  // End this block in mod setup browser.
      // Sets sample to {timestamp:new Date(Date.now()-6000).toISOString(),cpu:12.5,memory:30,tps:19.98,mspt:26.7,.
      sample={timestamp:new Date(Date.now()-6000).toISOString(),cpu:12.5,memory:30,tps:19.98,mspt:26.7,
        // Set entities in the test data so the check can exercise this case.
        entities:11,players:1,memoryUsedMb:150,memoryMaxMb:500,platform:loader,minecraftVersion:version};
      // Sets server to {...server,online:false,intervalSeconds:1,lastSeen:sample.timestamp}.
      server={...server,online:false,intervalSeconds:1,lastSeen:sample.timestamp};
      await page.reload();  // Waits for page.reload() before continuing mod setup browser.
      // Waits for the expected browser state using page.getByText(/Stale telemetry · Connector connected/).waitFor().
      await page.getByText(/Stale telemetry · Connector connected/).waitFor();
      // Checks that these values are equal — await page.locator('[data-overview-forecast]').isVisible(),false.
      assert.equal(await page.locator('[data-overview-forecast]').isVisible(),false);
      // Waits for the expected browser state using page.getByText('Tick time',{exact:true}).waitFor().
      await page.getByText('Tick time',{exact:true}).waitFor();
      // Checks the text against a pattern — await page.locator('.metric').filter({hasText:'Tick time'}).innerText(),/26\.7\s*ms/.
      assert.match(await page.locator('.metric').filter({hasText:'Tick time'}).innerText(),/26\.7\s*ms/);
      // Clicks the selected control using page.getByRole('button',{name:'Predictions',exact:true}).click().
      await page.getByRole('button',{name:'Predictions',exact:true}).click();
      // Waits for the expected browser state using page.getByRole('heading',{name:'82.7% model score'}).waitFor().
      await page.getByRole('heading',{name:'82.7% model score'}).waitFor();
      // Waits for the expected browser state using page.getByText('ABOVE THRESHOLD',{exact:true}).waitFor().
      await page.getByText('ABOVE THRESHOLD',{exact:true}).waitFor();
      // Waits for the expected browser state using page.getByText(/Recorded forecasts stayed below/).waitFor().
      await page.getByText(/Recorded forecasts stayed below/).waitFor();
      // Clicks the selected control using page.getByRole('button',{name:'Live players',exact:true}).click().
      await page.getByRole('button',{name:'Live players',exact:true}).click();
      // Wait for the private operator card to arrive on the first live poll.
      // Waits for the expected browser state using page.getByRole('heading',{name:'Guest · OP',exact:true}).waitFor().
      await page.getByRole('heading',{name:'Guest · OP',exact:true}).waitFor();
      // Waits for the expected browser state using page.getByRole('heading',{name:'WorldHost · Host',exact:true}).waitFor().
      await page.getByRole('heading',{name:'WorldHost · Host',exact:true}).waitFor();
      // Checks the text against a pattern — await page.locator('#live-player-map').innerText(),/X 11 · Y 70 · Z 22/.
      assert.match(await page.locator('#live-player-map').innerText(),/X 11 · Y 70 · Z 22/);
      // Checks the text against a pattern — await page.locator('#live-player-map').innerText(),/X -13 · Y 64 · Z 32/.
      assert.match(await page.locator('#live-player-map').innerText(),/X -13 · Y 64 · Z 32/);
      // Checks the text against a pattern — await page.locator('#live-player-map').innerText(),version==='1.20.1'?/24\.1\.0/:/26\.6\.2/.
      assert.match(await page.locator('#live-player-map').innerText(),version==='1.20.1'?/24\.1\.0/:/26\.6\.2/);
      // Sets native to page.locator('#live-player-map article').filter({hasText:'WorldHost'}).locator('canvas').
      const native=page.locator('#live-player-map article').filter({hasText:'WorldHost'}).locator('canvas');
      // Compares the contents of both structures — await native.evaluate(c=>[c.width,c.height,...c.getContext('2d').getImageData(10,10,1,1).data]),[80,80,132,145,75,2….
      assert.deepEqual(await native.evaluate(c=>[c.width,c.height,...c.getContext('2d').getImageData(10,10,1,1).data]),[80,80,132,145,75,255]);
      // Checks that these values are equal — await native.evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[3]),0.
      assert.equal(await native.evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[3]),0);
      // Waits for and stores rgba using page.locator('#live-player-map article').filter({hasText:'Guest'}).locator('canvas').evaluate(c=>Array.from(c.getCo….
      const rgba=await page.locator('#live-player-map article').filter({hasText:'Guest'}).locator('canvas').evaluate(c=>Array.from(c.getContext('2d').getImageData(10,10,1,1).data));
      assert.deepEqual(rgba,[51,119,85,255]);  // Compares the contents of both structures — rgba,[51,119,85,255].
      // Simulate a delayed response that still contains old coordinates.
      stale = true;  // Sets stale to true.
      // The next poll must remove the operator card.
      // Waits for the expected browser state using page.getByRole('heading',{name:'Guest · OP',exact:true}).waitFor({state:'detached'}).
      await page.getByRole('heading',{name:'Guest · OP',exact:true}).waitFor({state:'detached'});
      // Its coordinates must disappear from the rendered panel too.
      // Requires this condition to pass — await page.locator('#live-player-map').innerText(),/X -13/.
      assert.doesNotMatch(await page.locator('#live-player-map').innerText(),/X -13/);
      assert.deepEqual(errors,[]);  // Compares the contents of both structures — errors,[].
      await page.close();  // Closes the test resource using page.close().
      // Reports the operation result — loader+' '+version+' registration, configuration, downloads and tick time passed.'.
      console.log(loader+' '+version+' registration, configuration, downloads and tick time passed.');
    }  // End this block in mod setup browser.
  }  // End this block in mod setup browser.
} finally { await browser.close(); }  // Starts cleanup that runs even if the preceding step failed.
