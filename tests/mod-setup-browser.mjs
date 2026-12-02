import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { publishedMods } from '../mods/catalog.js';
import { minecraftVersions } from '../supabase/functions/igso-api/minecraft-versions.js';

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
      assert.equal(await jar.getAttribute('href'),stem+'.jar'+(loader==='Fabric'?'?v=1.1.0':''));
      assert.equal(await publicPage.getByRole('link',{name:'Download ZIP',exact:true}).getAttribute('href'),stem+'.zip'+(loader==='Fabric'?'?v=1.1.0':''));
    }
  }
  const saved = publicPage.waitForEvent('download');
  await publicPage.getByRole('link',{name:'Download ZIP',exact:true}).click();
  assert.equal((await saved).suggestedFilename(),'igso-fabric-26.3.zip');
  await publicPage.close();
  for (const loader of ['Forge','Fabric']) {
    for (const version of ['1.20.1','1.21.4','26.3']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const serverId = '06aa639b-ac53-4cb6-b2af-7ad7655d04ce';
      const serverName = loader + ' ' + version + ' test server';
      const fixtureKey = 'b'.repeat(64);
      let server;
      let sample;
      await page.route('**/api/**', async route => {
        const req=route.request();
        const path=new URL(req.url()).pathname;
        if (path === '/api/auth/me') return route.fulfill({json:{user:{id:'owner',name:'Admin'}}});
        if (path === '/api/dashboard') return route.fulfill({json:{servers:server?[server]:[],telemetry:sample?[sample]:[],prediction:sample?{
          state:'ready',score:.827,threshold:.8,elevated:true,horizonMinutes:5,modelVersion:'igso-lstm-5m-v1',observedAt:sample.timestamp
        }:{state:'offline'},audit:[],commands:[],playerStates:[]}});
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
      assert.match(configuration,/interval-seconds=2/);
      await modal.waitFor({state:'hidden'});
      if (version === '1.21.4') {
        await page.getByRole('heading',{name:loader+' '+version+' monitoring'}).waitFor();
        assert.equal(await page.getByRole('link',{name:'Download JAR',exact:true}).getAttribute('href'),'mods/igso-'+loader.toLowerCase()+'-'+version+'.jar'+(loader==='Fabric'?'?v=1.1.0':''));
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
      assert.equal(await jar.getAttribute('href'),'mods/'+filename+(loader==='Fabric'?'?v=1.1.0':''));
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
      sample={timestamp:new Date().toISOString(),cpu:12.5,memory:30,tps:19.98,mspt:26.7,
        entities:11,players:1,memoryUsedMb:150,memoryMaxMb:500,platform:loader,minecraftVersion:version};
      server={...server,online:true,lastSeen:sample.timestamp};
      await page.reload();
      await page.getByText('Tick time',{exact:true}).waitFor();
      assert.match(await page.locator('.metric').filter({hasText:'Tick time'}).innerText(),/26\.7\s*ms/);
      await page.getByRole('button',{name:'Predictions',exact:true}).click();
      await page.getByRole('heading',{name:'82.7% model score'}).waitFor();
      await page.getByText('ABOVE THRESHOLD',{exact:true}).waitFor();
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(loader+' '+version+' registration, configuration, downloads and tick time passed.');
    }
  }
} finally { await browser.close(); }
