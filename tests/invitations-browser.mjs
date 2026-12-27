import {readFile} from 'node:fs/promises';  // Import readFile from promises.
import assert from 'node:assert/strict';  // Import assert from strict.
import { chromium } from 'playwright-core';  // Import chromium from playwright-core.

// The owner and observer use separate browser sessions; only the API is substituted.
const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:4173';  // Sets origin to process.env.TEST_ORIGIN || 'http://127.0.0.1:4173'.
// Sets server to { id: 'ab6c023a-6fcb-40ee-a294-e6dbcc26fabb', name: 'QA server',.
const server = { id: 'ab6c023a-6fcb-40ee-a294-e6dbcc26fabb', name: 'QA server',
  // Set loader in the test data so the check can exercise this case.
  loader: 'Forge', minecraftVersion: '1.20.1', threshold: 80, manualOverride: false, online: false };
const recipient = 'player@example.invalid';  // Sets recipient to 'player@example.invalid'.
const code = '99999999-88888888-77777777-66666666';  // Sets code to '99999999-88888888-77777777-66666666'.
const base = '/api/servers/' + server.id + '/invitations';  // Sets base to '/api/servers/' + server.id + '/invitations'.
let invite;  // Reserve invite for a value assigned later.
let unexpected = [];  // Sets unexpected to [].
// Sets exported to {record_id:'9007199254740993',server_id:server.id,captured_at:'2026-11-24T12:00:00+00:00',.
const exported={record_id:'9007199254740993',server_id:server.id,captured_at:'2026-11-24T12:00:00+00:00',
  cpu_percent:12,jvm_heap_percent:30,ticks_per_second:20,ms_per_tick:22};  // Set cpu_percent in the test data so the check can exercise this case.

async function attach(page, owner) {  // Define attach() with the arguments supplied by the caller.
  await page.route('**/api/**', async route => {  // Intercepts a request with the test response using page.route('** /api/**', async route => {.
    const req = route.request();  // Sets req to route.request().
    const path = new URL(req.url()).pathname;  // Sets path to new URL(req.url()).pathname.
    const method = req.method();  // Sets method to req.method().
    const reply = (json, status = 200) => route.fulfill({status,json});  // Sets reply to (json, status = 200) => route.fulfill({status,json}).
    // Checks (path === '/api/auth/me') before continuing this branch.
    if (path === '/api/auth/me') return reply({user:{id:owner ? 'owner' : 'member',name:owner ? 'Admin' : 'Player',email:owner ? 'admin@example.invalid' : recipient}});
    // Checks (path === '/api/dashboard') before continuing this branch.
    if (path === '/api/dashboard') return reply({servers:owner ? [server] : [], telemetry:[], audit:[], commands:[], playerStates:[]});
    // Checks (owner && path === base && method === 'GET') before continuing this branch.
    if (owner && path === base && method === 'GET') return reply({invitations:invite ? [invite] : []});
    if (owner && path === base && method === 'POST') {  // Checks (owner && path === base && method === 'POST') before continuing this branch.
      const body = req.postDataJSON();  // Sets body to req.postDataJSON().
      assert.equal(body.email,recipient);  // Checks that these values are equal — body.email,recipient.
      assert.deepEqual(body.scopes,['overview']);  // Compares the contents of both structures — body.scopes,['overview'].
      // Sets invite to {id:'f65542a0-fa18-49ed-a935-4b9dfabee430',email:recipient,scopes:body.scopes,active:false,expiresAt:new Date(Date.….
      invite = {id:'f65542a0-fa18-49ed-a935-4b9dfabee430',email:recipient,scopes:body.scopes,active:false,expiresAt:new Date(Date.now()+86400000).toISOString()};
      return reply({code},201);  // Returns reply({code},201).
    }  // End this block in attach().
    // Checks (owner && invite && path === base + '/' + invite.id && method === 'PATCH') before continuing this branch.
    if (owner && invite && path === base + '/' + invite.id && method === 'PATCH') {
      // Sets invite.scopes to req.postDataJSON().scopes; return reply({saved:true}).
      invite.scopes=req.postDataJSON().scopes; return reply({saved:true});
    }  // End this block in attach().
    // Checks (owner && invite && path === base + '/' + invite.id && method === 'DELETE') { invite=null; before continuing this branch.
    if (owner && invite && path === base + '/' + invite.id && method === 'DELETE') { invite=null; return reply({saved:true}); }
    // Checks (!owner && path === '/api/invitations/redeem' && method === 'POST') before continuing this branch.
    if (!owner && path === '/api/invitations/redeem' && method === 'POST') {
      // Checks (req.postDataJSON().code !== code || !invite || invite.active) before continuing this branch.
      if (req.postDataJSON().code !== code || !invite || invite.active) return reply({error:'This invitation is invalid or unavailable.'},400);
      invite.active=true; return reply({serverId:server.id});  // Sets invite.active to true; return reply({serverId:server.id}).
    }  // End this block in attach().
    // Checks (path === '/api/shared') before continuing this branch.
    if (path === '/api/shared') return reply({servers:!owner && invite?.active ? [{id:server.id,name:server.name}] : []});
    // Checks (!owner && path === '/api/shared/'+server.id+'/records') before continuing this branch.
    if (!owner && path === '/api/shared/'+server.id+'/records') {
      // Checks (!invite?.active || !invite.scopes.includes('history')) before continuing this branch.
      if (!invite?.active || !invite.scopes.includes('history')) return reply({error:'History unavailable'},404);
      const q=new URL(req.url()).searchParams;  // Sets q to new URL(req.url()).searchParams.
      assert.ok(['csv','json'].includes(q.get('format')));  // Requires this condition to pass — ['csv','json'].includes(q.get('format'.
      // Returns reply({rows:q.get('hours')==='1'?[]:[exported],truncated:false}).
      return reply({rows:q.get('hours')==='1'?[]:[exported],truncated:false});
    }  // End this block in attach().
    // Checks (!owner && invite?.active && path === '/api/shared/' + server.id) before continuing this branch.
    if (!owner && invite?.active && path === '/api/shared/' + server.id) {
      // Returns reply({id:server.id,name:server.name,online:true,scopes:invite.scopes,.
      return reply({id:server.id,name:server.name,online:true,scopes:invite.scopes,
        // Set telemetry in the test data so the check can exercise this case.
        telemetry:invite.scopes.some(s=>s==='overview'||s==='history') ? [{timestamp:'2026-11-24T12:00:00Z',cpu:12,memory:30,tps:20,mspt:22}] : [],playerCount:invite.scopes.includes('players') ? 2 : null});
    }  // End this block in attach().
    // Calls unexpected.push in attach() with method + ' ' + path); return reply({error:'Unexpected fixture request'},404.
    unexpected.push(method + ' ' + path); return reply({error:'Unexpected fixture request'},404);
  });  // End the callback in attach().
}  // End this block in attach().

// Waits for and stores browser using chromium.launch({channel: process.env.TEST_BROWSER_CHANNEL || 'chrome'}).
const browser = await chromium.launch({channel: process.env.TEST_BROWSER_CHANNEL || 'chrome'});
try {  // Start the operation whose errors are handled below.
  const owner = await browser.newPage();  // Waits for and stores owner using browser.newPage().
  const player = await browser.newPage();  // Waits for and stores player using browser.newPage().
  // Waits for Promise.all([attach(owner,true),attach(player,false)]) before continuing attach().
  await Promise.all([attach(owner,true),attach(player,false)]);
  await owner.goto(origin + '/#minecraft');  // Loads the test page using owner.goto(origin + '/#minecraft').
  // Clicks the selected control using owner.getByRole('button',{name:'Settings',exact:true}).click().
  await owner.getByRole('button',{name:'Settings',exact:true}).click();
  // Clicks the selected control using owner.getByRole('button',{name:'Manage player access'}).click().
  await owner.getByRole('button',{name:'Manage player access'}).click();
  await owner.locator('#invite-email').fill(recipient);  // Enters the test input using owner.locator('#invite-email').fill(recipient).
  // Clicks the selected control using owner.getByRole('button',{name:'Create one-use code'}).click().
  await owner.getByRole('button',{name:'Create one-use code'}).click();
  await owner.getByText(code,{exact:true}).waitFor();  // Waits for the expected browser state using owner.getByText(code,{exact:true}).waitFor().
  await owner.getByRole('button',{name:'Done'}).click();  // Clicks the selected control using owner.getByRole('button',{name:'Done'}).click().

  await player.goto(origin + '/#games');  // Loads the test page using player.goto(origin + '/#games').
  // Clicks the selected control using player.getByRole('link',{name:/Shared servers/}).click().
  await player.getByRole('link',{name:/Shared servers/}).click();
  await player.locator('#invite-code').fill(code);  // Enters the test input using player.locator('#invite-code').fill(code).
  // Clicks the selected control using player.getByRole('button',{name:'Redeem invitation'}).click().
  await player.getByRole('button',{name:'Redeem invitation'}).click();
  // Waits for the expected browser state using player.getByRole('heading',{name:'Overview',exact:true}).waitFor().
  await player.getByRole('heading',{name:'Overview',exact:true}).waitFor();
  // Checks that these values are equal — await player.getByRole('heading',{name:'Telemetry history',exact:true}).count(),0.
  assert.equal(await player.getByRole('heading',{name:'Telemetry history',exact:true}).count(),0);
  // Checks that these values are equal — await player.getByRole('button',{name:/Save policy|Clear history|Manage player access/}).count(),0.
  assert.equal(await player.getByRole('button',{name:/Save policy|Clear history|Manage player access/}).count(),0);
  // Checks that these values are equal — await player.getByRole('button',{name:'Download CSV'}).count(),0.
  assert.equal(await player.getByRole('button',{name:'Download CSV'}).count(),0);
  await player.locator('#invite-code').fill(code);  // Enters the test input using player.locator('#invite-code').fill(code).
  // Clicks the selected control using player.getByRole('button',{name:'Redeem invitation'}).click().
  await player.getByRole('button',{name:'Redeem invitation'}).click();
  // Waits for the expected browser state using player.getByText('This invitation is invalid or unavailable.').waitFor().
  await player.getByText('This invitation is invalid or unavailable.').waitFor();

  // Clicks the selected control using owner.getByRole('button',{name:'Manage player access'}).click().
  await owner.getByRole('button',{name:'Manage player access'}).click();
  const row=owner.locator('.invite-entry').filter({hasText:recipient});  // Sets row to owner.locator('.invite-entry').filter({hasText:recipient}).
  await row.getByLabel('Overview').uncheck();  // Waits for row.getByLabel('Overview').uncheck() before continuing attach().
  await row.getByLabel('Telemetry history').check();  // Selects the test checkbox using row.getByLabel('Telemetry history').check().
  await row.getByLabel('Online player count').check();  // Selects the test checkbox using row.getByLabel('Online player count').check().
  // Clicks the selected control using row.getByRole('button',{name:'Save access'}).click().
  await row.getByRole('button',{name:'Save access'}).click();
  await owner.getByText('Access updated.').waitFor();  // Waits for the expected browser state using owner.getByText('Access updated.').waitFor().
  await player.reload();  // Waits for player.reload() before continuing attach().
  // Waits for the expected browser state using player.getByRole('heading',{name:'Telemetry history',exact:true}).waitFor().
  await player.getByRole('heading',{name:'Telemetry history',exact:true}).waitFor();
  // Waits for the expected browser state using player.getByRole('heading',{name:'Online players'}).waitFor().
  await player.getByRole('heading',{name:'Online players'}).waitFor();
  await player.getByText('2',{exact:true}).waitFor();  // Waits for the expected browser state using player.getByText('2',{exact:true}).waitFor().
  // Checks that these values are equal — await player.getByRole('heading',{name:'Overview',exact:true}).count(),0.
  assert.equal(await player.getByRole('heading',{name:'Overview',exact:true}).count(),0);
  for (const format of ['json','csv']) {  // Repeats the block for const format of ['json','csv']).
    const pending=player.waitForEvent('download');  // Sets pending to player.waitForEvent('download').
    // Clicks the selected control using player.getByRole('button',{name:'Download '+format.toUpperCase()}).click().
    await player.getByRole('button',{name:'Download '+format.toUpperCase()}).click();
    const download=await pending;  // Waits for and stores download using pending.
    const contents=await readFile(await download.path(),'utf8');  // Waits for and stores contents using readFile(await download.path(),'utf8').
    // Checks (format==='json') assert.deepEqual(JSON.parse(contents),[exported]); before continuing this branch.
    if(format==='json') assert.deepEqual(JSON.parse(contents),[exported]);
    // Compare the exported text with the expected fields.
    else assert.equal(contents,Object.keys(exported).join(',')+'\r\n'+Object.values(exported).map(v=>'"'+v+'"').join(','));
  }  // End this block in attach().
  await player.getByLabel('Time range').selectOption('1');  // Chooses the requested option using player.getByLabel('Time range').selectOption('1').
  // Clicks the selected control using player.getByRole('button',{name:'Download JSON'}).click().
  await player.getByRole('button',{name:'Download JSON'}).click();
  // Waits for the expected browser state using player.getByText('No readings in this period.').waitFor().
  await player.getByText('No readings in this period.').waitFor();
  await row.getByRole('button',{name:'Revoke'}).click();  // Clicks the selected control using row.getByRole('button',{name:'Revoke'}).click().
  await owner.getByText('Access revoked.').waitFor();  // Waits for the expected browser state using owner.getByText('Access revoked.').waitFor().
  // Clicks the selected control using player.getByRole('button',{name:'Download CSV'}).click().
  await player.getByRole('button',{name:'Download CSV'}).click();
  // Waits for the expected browser state using player.getByText('No shared servers.',{exact:false}).waitFor().
  await player.getByText('No shared servers.',{exact:false}).waitFor();
  assert.deepEqual(unexpected,[]);  // Compares the contents of both structures — unexpected,[].
  // Reports the operation result — 'Invitations passed: issue, redeem once, scoped read, update, and revoke.'.
  console.log('Invitations passed: issue, redeem once, scoped read, update, and revoke.');
} finally { await browser.close(); }  // Starts cleanup that runs even if the preceding step failed.
