import assert from 'node:assert/strict';  // Import assert from strict.
import { chromium } from 'playwright-core';  // Import chromium from playwright-core.

// Sample both halves of the animation and the instant a new cycle starts.
async function checkPan(element) {  // Define checkPan() with the arguments supplied by the caller.
  const positions = await element.evaluate(node => {  // Waits for and stores positions using element.evaluate(node => {.
    const animation = node.getAnimations()[0];  // Sets animation to node.getAnimations()[0].
    const duration = animation.effect.getTiming().duration;  // Sets duration to animation.effect.getTiming().duration.
    animation.pause();  // Calls animation.pause in checkPan() with no arguments.
    const points = [0, .25, .5, .75, .999, 1, 1.001].map(fraction => {  // Sets points to [0, .25, .5, .75, .999, 1, 1.001].map(fraction => {.
      animation.currentTime = fraction * duration;  // Sets animation.currentTime to fraction * duration.
      return new DOMMatrix(getComputedStyle(node).transform).m41;  // Returns new DOMMatrix(getComputedStyle(node).transform).m41.
    });  // End the callback in checkPan().
    animation.play();  // Calls animation.play in checkPan() with no arguments.
    return points;  // Returns points.
  });  // End the callback in checkPan().
  // Extract start, outbound, left, inbound, before, end, after from the returned data.
  const [start, outbound, left, inbound, before, end, after] = positions;
  // Requires this condition to pass — start > outbound && outbound > left && left < inbound && inbound < end.
  assert.ok(start > outbound && outbound > left && left < inbound && inbound < end);
  // Requires this condition to pass — Math.abs(start - end) < .1 && Math.abs(before - after) < .1.
  assert.ok(Math.abs(start - end) < .1 && Math.abs(before - after) < .1);
}  // End this block in checkPan().

const browser = await chromium.launch({ channel: 'chrome' });  // Waits for and stores browser using chromium.launch({ channel: 'chrome' }).
try {  // Start the operation whose errors are handled below.
  // Exercise the production sign-in path in Chrome with a disposable account service.
  const sessionPage = await browser.newPage();  // Waits for and stores sessionPage using browser.newPage().
  // Sets account to {id:'fixture-owner',email:'owner@example.invalid',factors:[]}.
  const account = {id:'fixture-owner',email:'owner@example.invalid',factors:[]};
  let logins=0;  // Sets logins to 0.
  // Intercepts a request with the test response using sessionPage.route('https://workspace.example.invalid/**',async route=>{.
  await sessionPage.route('https://workspace.example.invalid/**',async route=>{
    const url=new URL(route.request().url());  // Sets url to new URL(route.request().url()).
    // Waits for and stores response using sessionPage.request.get('http://127.0.0.1:4173'+url.pathname+url.search).
    const response=await sessionPage.request.get('http://127.0.0.1:4173'+url.pathname+url.search);
    await route.fulfill({response});  // Waits for route.fulfill({response}) before continuing checkPan().
  });  // End the callback in checkPan().
  // Intercepts a request with the test response using sessionPage.route('https://*.supabase.co/**',async route=>{.
  await sessionPage.route('https://*.supabase.co/**',async route=>{
    const path=new URL(route.request().url()).pathname;  // Sets path to new URL(route.request().url()).pathname.
    // Sets headers to {'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type,authorization','access-contr….
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,content-type,authorization','access-control-allow-methods':'GET,POST,OPTIONS'};
    // Checks (route.request().method()==='OPTIONS') before continuing this branch.
    if (route.request().method()==='OPTIONS') return route.fulfill({status:200,headers});
    if (path.endsWith('/token')) {  // Checks (path.endsWith('/token')) before continuing this branch.
      logins++;  // Count one more occurrence in logins.
      // Returns route.fulfill({headers,json:{access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,user:acc….
      return route.fulfill({headers,json:{access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,user:account}});
    }  // End this block in checkPan().
    if (path.endsWith('/user')) return route.fulfill({headers,json:account});  // Checks (path.endsWith('/user')) before continuing this branch.
    // Returns route.fulfill({headers,json:{servers:[],telemetry:[],audit:[]}}).
    return route.fulfill({headers,json:{servers:[],telemetry:[],audit:[]}});
  });  // End the callback in checkPan().
  // Loads the test page using sessionPage.goto('https://workspace.example.invalid/#login').
  await sessionPage.goto('https://workspace.example.invalid/#login');
  await sessionPage.locator('#email').fill(account.email);  // Enters the test input using sessionPage.locator('#email').fill(account.email).
  // Enters the test input using sessionPage.locator('#password').fill('fixture-password').
  await sessionPage.locator('#password').fill('fixture-password');
  // Clicks the selected control using sessionPage.locator('#auth-form [type=submit]').click().
  await sessionPage.locator('#auth-form [type=submit]').click();
  await sessionPage.locator('#logout').waitFor();  // Waits for the expected browser state using sessionPage.locator('#logout').waitFor().
  await sessionPage.reload();  // Waits for sessionPage.reload() before continuing checkPan().
  await sessionPage.locator('#logout').waitFor();  // Waits for the expected browser state using sessionPage.locator('#logout').waitFor().
  assert.equal(logins,1);  // Checks that these values are equal — logins,1.
  await sessionPage.locator('#logout').click();  // Clicks the selected control using sessionPage.locator('#logout').click().
  await sessionPage.locator('#auth-form').waitFor();  // Waits for the expected browser state using sessionPage.locator('#auth-form').waitFor().
  await sessionPage.reload();  // Waits for sessionPage.reload() before continuing checkPan().
  await sessionPage.locator('#auth-form').waitFor();  // Waits for the expected browser state using sessionPage.locator('#auth-form').waitFor().
  await sessionPage.close();  // Closes the test resource using sessionPage.close().
  const login = await browser.newPage();  // Waits for and stores login using browser.newPage().
  // Intercepts a request with the test response using login.route('** /api/auth/me', route => route.fulfill({json:{user:null}})).
  await login.route('**/api/auth/me', route => route.fulfill({json:{user:null}}));
  // Intercepts a request with the test response using login.route('** /auth/v1/resend?**', route => route.fulfill({json:{}})).
  await login.route('**/auth/v1/resend?**', route => route.fulfill({json:{}}));
  // Intercepts a request with the test response using login.route('** /auth/v1/recover?**', route => route.fulfill({json:{}})).
  await login.route('**/auth/v1/recover?**', route => route.fulfill({json:{}}));
  await login.goto('http://127.0.0.1:4173/#login');  // Loads the test page using login.goto('http://127.0.0.1:4173/#login').
  // Enters the test input using login.getByLabel('Email address').fill('owner@example.invalid').
  await login.getByLabel('Email address').fill('owner@example.invalid');
  // Clicks the selected control using login.getByRole('button',{name:'Resend confirmation'}).click().
  await login.getByRole('button',{name:'Resend confirmation'}).click();
  // Waits for the expected browser state using login.getByText(/If confirmation is needed/).waitFor().
  await login.getByText(/If confirmation is needed/).waitFor();
  // Clicks the selected control using login.getByRole('button',{name:'Forgot password?'}).click().
  await login.getByRole('button',{name:'Forgot password?'}).click();
  // Enters the test input using login.getByRole('dialog').getByLabel('Email address').fill('owner@example.invalid').
  await login.getByRole('dialog').getByLabel('Email address').fill('owner@example.invalid');
  // Clicks the selected control using login.getByRole('button',{name:'Send reset link'}).click().
  await login.getByRole('button',{name:'Send reset link'}).click();
  // Waits for the expected browser state using login.getByText(/If this account exists/).waitFor().
  await login.getByText(/If this account exists/).waitFor();
  // Checks that these values are equal — await login.locator('#local-email-link').count(),0.
  assert.equal(await login.locator('#local-email-link').count(),0);
  await login.close();  // Closes the test resource using login.close().
  for (const width of [1440, 390]) {  // Repeats the block for const width of [1440, 390]).
    // Waits for and stores page using browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' }).
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];  // Sets errors to [].
    page.on('pageerror', error => errors.push(error.message));  // Calls page.on in checkPan() with 'pageerror', error => errors.push(error.message.
    let throughId = 0;  // Sets throughId to 0.
    let dashboardFailure = '';  // Sets dashboardFailure to ''.
    // Sets entries to [{ id: '41', action: 'Server registered', detail: 'Forge', timestamp: '2026-11-20T10:00:00Z' }].
    const entries = [{ id: '41', action: 'Server registered', detail: 'Forge', timestamp: '2026-11-20T10:00:00Z' }];

    // Only API responses are fixtures. The HTML, styles, artwork and controls are served from this checkout.
    await page.route('**/api/**', async route => {  // Intercepts a request with the test response using page.route('** /api/**', async route => {.
      const path = new URL(route.request().url()).pathname;  // Sets path to new URL(route.request().url()).pathname.
      // Checks (path === '/api/auth/me') before continuing this branch.
      if (path === '/api/auth/me') return route.fulfill({ json: { user: { id: 'test', name: 'Student' } } });
      // Checks (path === '/api/dashboard' && dashboardFailure === 'network') before continuing this branch.
      if (path === '/api/dashboard' && dashboardFailure === 'network') return route.abort('internetdisconnected');
      // Checks (path === '/api/dashboard' && dashboardFailure === 'server') before continuing this branch.
      if (path === '/api/dashboard' && dashboardFailure === 'server') return route.fulfill({ status: 500, json: { error: 'The service could not complete this request.' } });
      if (path === '/api/dashboard') return route.fulfill({ json: {  // Checks (path === '/api/dashboard') before continuing this branch.
        // Set servers in the test data so the check can exercise this case.
        servers: [], telemetry: [], audit: entries.map(row => ({ ...row, cleared: Number(row.id) <= throughId })),
      } });  // Finish the nested callback and close the call.
      // Checks (path === '/api/audit/clear' && route.request().method() === 'POST') before continuing this branch.
      if (path === '/api/audit/clear' && route.request().method() === 'POST') {
        throughId = Number(route.request().postDataJSON().throughId);  // Sets throughId to Number(route.request().postDataJSON().throughId).
        return route.fulfill({ json: { throughId: String(throughId) } });  // Returns route.fulfill({ json: { throughId: String(throughId) } }).
      }  // End this block in checkPan().
      // Returns route.fulfill({ status: 404, json: { error: 'Unexpected test request' } }).
      return route.fulfill({ status: 404, json: { error: 'Unexpected test request' } });
    });  // End the callback in checkPan().

    await page.goto('http://127.0.0.1:4173/#home');  // Loads the test page using page.goto('http://127.0.0.1:4173/#home').
    const scene = page.locator('.home-panorama');  // Sets scene to page.locator('.home-panorama').
    await scene.evaluate(img => img.decode());  // Runs the check inside the browser page using scene.evaluate(img => img.decode()).
    // Waits for the expected browser state using page.getByRole('heading', { name: 'Under development' }).waitFor().
    await page.getByRole('heading', { name: 'Under development' }).waitFor();
    // Checks that these values are equal — await page.locator('#development details').count(), 4.
    assert.equal(await page.locator('#development details').count(), 4);
    // Checks that these values are equal — await page.locator('.block-slots img').count(), 3.
    assert.equal(await page.locator('.block-slots img').count(), 3);
    // Waits for page.locator('.block-slots img').evaluateAll(images => Promise.all(images.map(img => img.decode()))) before continuing checkPan().
    await page.locator('.block-slots img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
    // Requires this condition to pass — await scene.evaluate(el => getComputedStyle(el).cursor), /crosshair.png/.
    assert.doesNotMatch(await scene.evaluate(el => getComputedStyle(el).cursor), /crosshair.png/);
    // Waits for page.emulateMedia({ reducedMotion: 'no-preference' }) before continuing checkPan().
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await checkPan(scene);  // Waits for checkPan(scene) before continuing checkPan().
    await page.emulateMedia({ reducedMotion: 'reduce' });  // Waits for page.emulateMedia({ reducedMotion: 'reduce' }) before continuing checkPan().
    await page.goto('http://127.0.0.1:4173/#minecraft');  // Loads the test page using page.goto('http://127.0.0.1:4173/#minecraft').
    // Waits for the expected browser state using page.getByRole('heading', { name: 'Server overview' }).waitFor().
    await page.getByRole('heading', { name: 'Server overview' }).waitFor();
    // Runs the check inside the browser page using page.locator('.connection-block').evaluate(image => image.decode()).
    await page.locator('.connection-block').evaluate(image => image.decode());
    await page.evaluate(() => document.fonts.ready);  // Runs the check inside the browser page using page.evaluate(() => document.fonts.ready).
    // Requires this condition to pass — await page.evaluate(() => document.fonts.check('24px VT323'.
    assert.ok(await page.evaluate(() => document.fonts.check('24px VT323')));
    // Requires this condition to pass — await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth.
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // Checks that these values are equal — await page.locator('.overworld-view').evaluate(el => getComputedStyle(el).animationName), 'none'.
    assert.equal(await page.locator('.overworld-view').evaluate(el => getComputedStyle(el).animationName), 'none');
    // Waits for page.emulateMedia({ reducedMotion: 'no-preference' }) before continuing checkPan().
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const panorama = page.locator('.overworld-view');  // Sets panorama to page.locator('.overworld-view').
    await checkPan(panorama);  // Waits for checkPan(panorama) before continuing checkPan().
    // Checks (await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)) before continuing this branch.
    if (await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)) {
      // Checks the text against a pattern — await panorama.evaluate(el => getComputedStyle(el).cursor), /crosshair\.png/.
      assert.match(await panorama.evaluate(el => getComputedStyle(el).cursor), /crosshair\.png/);
      // Checks the text against a pattern — await page.locator('#connect-server').evaluate(el => getComputedStyle(el).cursor), /pickaxe-cursor\.png/.
      assert.match(await page.locator('#connect-server').evaluate(el => getComputedStyle(el).cursor), /pickaxe-cursor\.png/);
    }  // End this block in checkPan().
    if (width === 1440) {  // Checks (width === 1440) before continuing this branch.
      const original = await panorama.elementHandle();  // Waits for and stores original using panorama.elementHandle().
      dashboardFailure = 'server';  // Sets dashboardFailure to 'server'.
      // Waits for the expected browser state using page.getByText('The server returned HTTP 500.', { exact: false }).waitFor().
      await page.getByText('The server returned HTTP 500.', { exact: false }).waitFor();
      dashboardFailure = 'network';  // Sets dashboardFailure to 'network'.
      // Clicks the selected control using page.getByRole('button', { name: 'Try again' }).click().
      await page.getByRole('button', { name: 'Try again' }).click();
      // Waits for the expected browser state using page.getByText('The workspace service is unreachable.', { exact: false }).waitFor().
      await page.getByText('The workspace service is unreachable.', { exact: false }).waitFor();
      dashboardFailure = '';  // Sets dashboardFailure to ''.
      // Clicks the selected control using page.getByRole('button', { name: 'Try again' }).click().
      await page.getByRole('button', { name: 'Try again' }).click();
      // Waits for the expected browser state using page.getByRole('heading', { name: 'Server overview' }).waitFor().
      await page.getByRole('heading', { name: 'Server overview' }).waitFor();
      // Requires this condition to pass — await original.evaluate(el => el === document.querySelector('.overworld-view'.
      assert.ok(await original.evaluate(el => el === document.querySelector('.overworld-view')));
    }  // End this block in checkPan().
    await page.emulateMedia({ reducedMotion: 'reduce' });  // Waits for page.emulateMedia({ reducedMotion: 'reduce' }) before continuing checkPan().

    await page.locator('#connect-server').click();  // Clicks the selected control using page.locator('#connect-server').click().
    // Clicks the selected control using page.getByRole('button', {name:'Manual setup'}).click().
    await page.getByRole('button', {name:'Manual setup'}).click();
    // Compares the contents of both structures — await page.locator('#server-loader option').evaluateAll(options => options.map(option => option.value)), ['', 'Forg….
    assert.deepEqual(await page.locator('#server-loader option').evaluateAll(options => options.map(option => option.value)), ['', 'Forge', 'Fabric']);
    // Compares the contents of both structures — await page.locator('#minecraft-version option').evaluateAll(options => options.map(option => option.value)), [.
    assert.deepEqual(await page.locator('#minecraft-version option').evaluateAll(options => options.map(option => option.value)), [
      '',  // Include the empty choice before the versions.
      '1.20.1', '1.20.2', '1.20.3', '1.20.4', '1.20.5', '1.20.6',  // Include these game versions in the expected selector order.
      '1.21', '1.21.1', '1.21.2', '1.21.3', '1.21.4', '1.21.5',  // Include these game versions in the expected selector order.
      '1.21.6', '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11',  // Include these game versions in the expected selector order.
      '26.1', '26.1.1', '26.1.2', '26.2', '26.3',  // Include these game versions in the expected selector order.
    ]);  // Finish the list of values.
    // Clicks the selected control using page.getByRole('button', { name: 'Cancel' }).click().
    await page.getByRole('button', { name: 'Cancel' }).click();
    // Clicks the selected control using page.getByRole('button', { name: 'Remediation' }).click().
    await page.getByRole('button', { name: 'Remediation' }).click();
    // Sets clear to page.getByRole('button', { name: 'Clear history', exact: true }).
    const clear = page.getByRole('button', { name: 'Clear history', exact: true });
    await clear.click();  // Clicks the selected control using clear.click().
    // Clicks the selected control using page.getByRole('button', { name: 'Cancel' }).click().
    await page.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(throughId, 0);  // Checks that these values are equal — throughId, 0.
    await clear.click();  // Clicks the selected control using clear.click().
    // Clicks the selected control using page.getByRole('dialog').getByRole('button', { name: 'Clear history' }).click().
    await page.getByRole('dialog').getByRole('button', { name: 'Clear history' }).click();
    // Waits for the expected browser state using page.getByText('History cleared. New actions will appear here.').waitFor().
    await page.getByText('History cleared. New actions will appear here.').waitFor();
    assert.equal(throughId, 41);  // Checks that these values are equal — throughId, 41.
    // Clicks the selected control using page.getByRole('button', { name: 'Show cleared entries' }).click().
    await page.getByRole('button', { name: 'Show cleared entries' }).click();
    // Waits for the expected browser state using page.getByRole('cell', { name: 'Server registered', exact: false }).waitFor().
    await page.getByRole('cell', { name: 'Server registered', exact: false }).waitFor();

    // Calls entries.unshift in checkPan() with { ...entries[0], id: '42', action: 'Policy saved' }.
    entries.unshift({ ...entries[0], id: '42', action: 'Policy saved' });
    await page.reload();  // Waits for page.reload() before continuing checkPan().
    // Clicks the selected control using page.getByRole('button', { name: 'Remediation' }).click().
    await page.getByRole('button', { name: 'Remediation' }).click();
    // Waits for the expected browser state using page.getByRole('cell', { name: 'Policy saved', exact: true }).waitFor().
    await page.getByRole('cell', { name: 'Policy saved', exact: true }).waitFor();
    // Checks that these values are equal — await page.getByRole('cell', { name: 'Server registered', exact: false }).count(), 0.
    assert.equal(await page.getByRole('cell', { name: 'Server registered', exact: false }).count(), 0);
    assert.deepEqual(errors, []);  // Compares the contents of both structures — errors, [].
    await page.close();  // Closes the test resource using page.close().
    console.log(`Workspace passed at ${width}px`);  // Reports the operation result — `Workspace passed at ${width}px`.
  }  // End this block in checkPan().
} finally {  // Starts cleanup that runs even if the preceding step failed.
  await browser.close();  // Closes the test resource using browser.close().
}  // End this block in checkPan().
