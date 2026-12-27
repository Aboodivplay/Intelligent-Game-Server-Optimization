import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { publishedMods } from '../mods/catalog.js';
import { minecraftVersions } from '../supabase/functions/igso-api/BD minecraft-versions.js';

// Check the UI contract for registering each supported mod loader and game version.
// Use the actual JAR and ZIP files served from this checkout.
const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:4173';
const browser = await chromium.launch({channel:process.env.TEST_BROWSER_CHANNEL || 'chrome'});
try {
  const publicPage = await browser.newPage();
  await publicPage.goto(origin+'/downloads.html?loader=Fabric&version=1.20.1');
  for (const loader of ['Forge','Fabric']) {
    await publicPage.getByLabel('Server software').selectOption(loader);
    for (const version of minecraftVersions) {
      await publicPage.getByLabel('Minecraft version').selectOption(version);
      await publicPage.getByRole('heading',{name:loader+' '+version,exact:true}).waitFor();
      const jar = publicPage.getByRole('link',{name:'Download JAR',exact:true});
      if (!publishedMods[loader].includes(version)) {
        assert.equal(await jar.count(),0);
        await publicPage.getByRole('link',{name:'View Fabric '+version}).waitFor();
        continue;
      }
      const stem = 'mods/igso-'+loader.toLowerCase()+'-'+version;
      assert.equal(await jar.getAttribute('href'),stem+'.jar?v=2.4.3');
      assert.equal(await publicPage.getByRole('link',{name:'Download ZIP',exact:true}).getAttribute('href'),stem+'.zip?v=2.4.3');
    }
  }
  const saved = publicPage.waitForEvent('download');
  await publicPage.getByRole('link',{name:'Download ZIP',exact:true}).click();
  assert.equal((await saved).suggestedFilename(),'igso-fabric-26.3.zip');
  await publicPage.close();

  // Use the form as an owner for both the first connection and a later re-pair.
  const pairingPage = await browser.newPage();
  const pairedServer = {id:'7da57021-43d2-49f2-9b87-ed341ae8448f',name:'LAN survival',loader:'Fabric',minecraftVersion:'26.3',threshold:80};
  let linked = false;
  let claims = 0;
  let statusChecks = 0;
  const testCode = 'TEST-1234-5678-90AB-CDEF';
  await pairingPage.route('**/api/**',async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({json:{user:{id:'owner',name:'Admin'}}});
    if (path === '/api/dashboard') return route.fulfill({json:{servers:linked?[pairedServer]:[],telemetry:[],audit:[],commands:[],playerStates:[]}});
    if (path === '/api/pairings' && req.method() === 'POST') {
      const expected = claims === 0 ? {name:pairedServer.name} : {serverId:pairedServer.id};
      assert.deepEqual(req.postDataJSON(),{code:testCode,...expected});
      claims++;
      statusChecks = 0;
      return route.fulfill({status:202,json:{requestId:'request',expiresAt:new Date(Date.now()+60000).toISOString()}});
    }
    if (path === '/api/pairings/request') {
      if (++statusChecks === 1) return route.fulfill({json:{state:'pending'}});
      linked = true;
      return route.fulfill({json:{state:'connected',serverId:pairedServer.id}});
    }
    return route.fulfill({status:404,json:{error:'Unexpected pairing request'}});
  });
  await pairingPage.goto(origin+'/#minecraft');
  for (const existing of [false,true]) {
    if (existing) {
      await pairingPage.getByRole('button',{name:'Settings',exact:true}).click();
      await pairingPage.getByRole('button',{name:'Pair this world',exact:true}).click();
    } else {
      await pairingPage.locator('#connect-server').click();
      await pairingPage.getByLabel('World name on dashboard').fill(pairedServer.name);
    }
    await pairingPage.getByLabel('Minecraft pairing code').fill(testCode);
    await pairingPage.getByRole('button',{name:'Pair world',exact:true}).click();
    await pairingPage.getByText(/Waiting for your world/).waitFor();
    await pairingPage.getByRole('dialog').waitFor({state:'hidden'});
    await pairingPage.getByText('World connected.',{exact:true}).waitFor();
    assert.equal(statusChecks,2);
  }
  assert.equal(claims,2);
  await pairingPage.close();
  for (const loader of ['Forge','Fabric']) {
    for (const version of ['1.20.1','1.21.4','26.3']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const serverId = '06aa639b-ac53-4cb6-b2af-7ad7655d04ce';
      const serverName = loader + ' ' + version + ' test server';
      const fixtureKey = 'b'.repeat(64);
      const rgbaTile=Buffer.alloc(80*80*4);
      for(let i=0;i<rgbaTile.length;i+=4) rgbaTile.set([132,145,75,255],i);
      rgbaTile.set([0,0,0,0],0);
      let server;
      let sample;
      // Later return an expired snapshot to check that the screen drops its coordinates.
      let stale = false;
      await page.route('**/api/**', async route => {
        const req=route.request();
        const path=new URL(req.url()).pathname;
        if (path === '/api/auth/me') return route.fulfill({json:{user:{id:'owner',name:'Admin'}}});
        if (path === '/api/dashboard') return route.fulfill({json:{servers:server?[server]:[],telemetry:sample?[sample]:[],prediction:sample?{
          state:'ready',score:.827,threshold:.8,elevated:true,horizonMinutes:5,modelVersion:'igso-lstm-5m-v1',observedAt:sample.timestamp
        }:{state:'offline'},audit:[],commands:[],playerStates:[]}});
        if (path === '/api/servers/'+serverId+'/monitor') return route.fulfill({json:{
          prediction:{state:'ready',threshold:.8,score:.827,elevated:true,horizonMinutes:5,modelVersion:'igso-lstm-5m-v1',observedAt:new Date().toISOString()},
          emailEnabled:true,emailConfigured:false,playerCount:2,
          // Move the capture time into the past when checking expiry.
          observedAt:new Date(Date.now() - (stale ? 60000 : 6000)).toISOString(),playerMap:{hostPaired:true,addons:{xaerominimap:version==='1.20.1'?'24.1.0':'26.6.2'},players:[{host:true,operator:false,mapSource:'xaero-world-map',xaeroSize:80,xaeroPixels:rgbaTile.toString('base64'),heading:45,name:'WorldHost',x:11,y:70,z:22,dimension:'minecraft:overworld',heights:Array(25).fill(70),terrain:'29a'.repeat(400)},{operator:true,name:'Guest',x:-13,y:64,z:32,dimension:'minecraft:overworld',heights:Array(25).fill(64),terrain:'375'.repeat(400)}]},
          crashes:[{time:new Date().toISOString(),log:{category:'ticking_entity',exceptions:['java.lang.IllegalArgumentException'],frames:['example.Mod.tick']},samples:80,scored:20,warnings:0,lastScore:.32,lastThreshold:.8}]
        }});
        if (path === '/api/servers' && req.method() === 'POST') {
          const fields = req.postDataJSON();
          assert.deepEqual(fields,{name:serverName,minecraftVersion:version,loader});
          server = {id:serverId,...fields,threshold:80,manualOverride:false,online:false};
          return route.fulfill({status:201,json:{server,agentKey:fixtureKey}});
        }
        if (path === '/api/servers/'+serverId && req.method() === 'PATCH') {
          const changes = req.postDataJSON();
          assert.equal(changes.minecraftVersion, '26.1.2');
          server = {...server, ...changes};
          return route.fulfill({json:{server}});
        }
        return route.fulfill({status:404,json:{error:'Unexpected fixture request'}});
      });
      await page.goto(origin+'/#minecraft');
      await page.locator('#connect-server').click();
      await page.getByRole('button',{name:'Manual setup'}).click();
      await page.getByLabel('Server name').fill(serverName);
      await page.getByLabel('Server software').selectOption(loader);
      await page.getByLabel('Minecraft version').selectOption(version);
      await page.getByRole('button',{name:'Create connection'}).click();
      const modal=page.getByRole('dialog');
      await modal.getByRole('heading',{name:'Save your agent configuration'}).waitFor();
      assert.ok(!(await page.locator('body').innerText()).includes(fixtureKey));
      const download=page.waitForEvent('download');
      await modal.getByRole('button',{name:'Download igso.properties'}).click();
      const file = await download;
      assert.equal(file.suggestedFilename(),'igso.properties');
      const configuration = await readFile(await file.path(), 'utf8');
      assert.ok(configuration.includes('server-id='+serverId) && configuration.includes('agent-key='+fixtureKey));
      assert.match(configuration,/interval-seconds=1/);
      await modal.waitFor({state:'hidden'});
      if (version === '1.21.4') {
        await page.getByRole('heading',{name:loader+' '+version+' monitoring'}).waitFor();
        assert.equal(await page.getByRole('link',{name:'Download JAR',exact:true}).getAttribute('href'),'mods/igso-'+loader.toLowerCase()+'-'+version+'.jar?v=2.4.3');
        await page.getByRole('button',{name:'Settings',exact:true}).click();
        await page.getByLabel('Minecraft version').selectOption('26.1.2');
        await page.getByRole('button',{name:'Save policy'}).click();
        await page.getByText('Server policy saved.').waitFor();
        await page.reload();
        await page.getByRole('button',{name:'Settings',exact:true}).click();
        assert.equal(await page.getByLabel('Minecraft version').inputValue(),'26.1.2');
        await page.getByRole('button',{name:'Agent setup',exact:true}).click();
        await page.getByRole('heading',{name:loader+' 26.1.2 monitoring'}).waitFor();
        assert.deepEqual(errors,[]);
        await page.close();
        continue;
      }
      await page.getByRole('heading',{name:loader+' '+version+' monitoring'}).waitFor();
      const filename='igso-'+loader.toLowerCase()+'-'+version+'.jar';
      const jar=page.getByRole('link',{name:'Download JAR',exact:true});
      assert.equal(await jar.getAttribute('href'),'mods/'+filename+'?v=2.4.3');
      const collector=page.getByRole('link',{name:'Download SQLite collector'});
      assert.equal(await collector.getAttribute('href'),'collector.zip');
      if (version === '1.20.1') {
        const guide = page.locator('#content details');
        await guide.locator('summary').click();
        await page.waitForTimeout(5500);
        assert.equal(await guide.getAttribute('open'),'');
      }
      // These static downloads must resolve to ZIP/JAR bytes, not an HTML fallback.
      for (const link of [jar,collector]) {
        const response=await page.request.get(new URL(await link.getAttribute('href'),origin+'/').href);
        assert.equal(response.status(),200);
        assert.equal((await response.body()).readUInt32LE(0),0x04034b50);
      }
      sample={timestamp:new Date(Date.now()-6000).toISOString(),cpu:12.5,memory:30,tps:19.98,mspt:26.7,
        entities:11,players:1,memoryUsedMb:150,memoryMaxMb:500,platform:loader,minecraftVersion:version};
      server={...server,online:false,intervalSeconds:1,lastSeen:sample.timestamp};
      await page.reload();
      await page.getByText(/Stale telemetry · Connector connected/).waitFor();
      assert.equal(await page.locator('[data-overview-forecast]').isVisible(),false);
      await page.getByText('Tick time',{exact:true}).waitFor();
      assert.match(await page.locator('.metric').filter({hasText:'Tick time'}).innerText(),/26\.7\s*ms/);
      await page.getByRole('button',{name:'Predictions',exact:true}).click();
      await page.getByRole('heading',{name:'82.7% model score'}).waitFor();
      await page.getByText('ABOVE THRESHOLD',{exact:true}).waitFor();
      await page.getByText(/Recorded forecasts stayed below/).waitFor();
      await page.getByRole('button',{name:'Live players',exact:true}).click();
      // Wait for the private operator card to arrive on the first live poll.
      await page.getByRole('heading',{name:'Guest · OP',exact:true}).waitFor();
      await page.getByRole('heading',{name:'WorldHost · Host',exact:true}).waitFor();
      assert.match(await page.locator('#live-player-map').innerText(),/X 11 · Y 70 · Z 22/);
      assert.match(await page.locator('#live-player-map').innerText(),/X -13 · Y 64 · Z 32/);
      assert.match(await page.locator('#live-player-map').innerText(),version==='1.20.1'?/24\.1\.0/:/26\.6\.2/);
      const native=page.locator('#live-player-map article').filter({hasText:'WorldHost'}).locator('canvas');
      assert.deepEqual(await native.evaluate(c=>[c.width,c.height,...c.getContext('2d').getImageData(10,10,1,1).data]),[80,80,132,145,75,255]);
      assert.equal(await native.evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[3]),0);
      const rgba=await page.locator('#live-player-map article').filter({hasText:'Guest'}).locator('canvas').evaluate(c=>Array.from(c.getContext('2d').getImageData(10,10,1,1).data));
      assert.deepEqual(rgba,[51,119,85,255]);
      // Simulate a delayed response that still contains old coordinates.
      stale = true;
      // The next poll must remove the operator card.
      await page.getByRole('heading',{name:'Guest · OP',exact:true}).waitFor({state:'detached'});
      // Its coordinates must disappear from the rendered panel too.
      assert.doesNotMatch(await page.locator('#live-player-map').innerText(),/X -13/);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(loader+' '+version+' registration, configuration, downloads and tick time passed.');
    }
  }
} finally { await browser.close(); }
