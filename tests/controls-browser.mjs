import {chromium} from 'playwright-core';  // Import chromium from playwright-core.
import assert from 'node:assert/strict';  // Import assert from strict.
// Waits for and stores browser using chromium.launch({channel:'chrome'}),site='http://127.0.0.1:4173'.
const browser=await chromium.launch({channel:'chrome'}),site='http://127.0.0.1:4173';
try{  // Start the operation whose errors are handled below.
  for(const width of [390,1280]){  // Repeats the block for const width of [390,1280]).
    // Waits for and stores page using browser.newPage({viewport:{width,height:820}}).
    const page=await browser.newPage({viewport:{width,height:820}});
    // Sets errors to [],network=[];page.on('pageerror',e=>errors.push(e.message)).
    const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));
    const observe=r=>network.push(new URL(r.url()).pathname);  // Sets observe to r=>network.push(new URL(r.url()).pathname).
    page.on('request',observe);  // Calls page.on in controls browser with 'request',observe.
    await page.goto(site+'/demo.html');  // Loads the test page using page.goto(site+'/demo.html').
    // Waits for the expected browser state using page.getByText('IGSO / SIMULATION MODE').waitFor().
    await page.getByText('IGSO / SIMULATION MODE').waitFor();
    const click=name=>page.getByRole('button',{name,exact:true}).click();  // Sets click to name=>page.getByRole('button',{name,exact:true}).click().
    // Waits for the expected browser state using click('Approve');await page.getByText('Simulated distance · 7 chunks').waitFor().
    await click('Approve');await page.getByText('Simulated distance · 7 chunks').waitFor();
    // Waits for the expected browser state using click('Restore');await page.getByText('Simulated request restored').waitFor().
    await click('Restore');await page.getByText('Simulated request restored').waitFor();
    // Waits for click('Reset simulation');await click('Reject') before continuing controls browser.
    await click('Reset simulation');await click('Reject');
    // Waits for the expected browser state using page.getByText('Simulated request rejected').waitFor().
    await page.getByText('Simulated request rejected').waitFor();
    // Requires this condition to pass — network.every(x=>['/demo.html','/FD%20demo.js','/favicon.ico'].includes(x.
    assert.ok(network.every(x=>['/demo.html','/FD%20demo.js','/favicon.ico'].includes(x)));
    page.off('request',observe);  // Calls page.off in controls browser with 'request',observe.
    // Sets d to {fresh:true,eligible:true,actions:[],alerts:[],policy:{distance:8,gap_count:0,lo:4,hi:10,cooldown:300,session:'laun….
    const d={fresh:true,eligible:true,actions:[],alerts:[],policy:{distance:8,gap_count:0,lo:4,hi:10,cooldown:300,session:'launch',enabled:true}};
    // Sets metrics to {sessions:1,events:2,warnings:2,matched:1,positives:8,windows:120,normalHours:1}.
    const metrics={sessions:1,events:2,warnings:2,matched:1,positives:8,windows:120,normalHours:1};
    // Sets result to {...metrics,leadSeconds:{p10:40,p50:70,p90:100},baselines:{trend:metrics,.
    const result={...metrics,leadSeconds:{p10:40,p50:70,p90:100},baselines:{trend:metrics,
      currentCondition:{...metrics,matched:0,warnings:0}}};  // Set currentCondition in the test data so the check can exercise this case.
    // Sets d.policy.candidate to {version:'fixture-model',dataset:'fixture',validation:result,test:result}.
    d.policy.candidate={version:'fixture-model',dataset:'fixture',validation:result,test:result};
    // Intercepts a request with the test response using page.route('** /api/servers/example/controls',route=>{.
    await page.route('**/api/servers/example/controls',route=>{
      if(route.request().method()==='POST'){  // Checks (route.request().method()==='POST') before continuing this branch.
        const {op,arg}=route.request().postDataJSON();  // Extract op,arg from the returned data.
        if(op==='reduce'||op==='restore'){  // Checks (op==='reduce'||op==='restore') before continuing this branch.
          // Checks that these values are equal — arg.session,'launch');const before=d.policy.distance.
          assert.equal(arg.session,'launch');const before=d.policy.distance;
          // Calls d.actions.unshift in controls browser with {id:d.actions.length+1,kind:op,before_value:before,requested:op==='reduce'?before-1:before+1,status:'proposed'}.
          d.actions.unshift({id:d.actions.length+1,kind:op,before_value:before,requested:op==='reduce'?before-1:before+1,status:'proposed'});
        }else if(op==='approve'||op==='reject'){  // Simulate the decision recorded when an action is approved or rejected.
          const a=d.actions[0];assert.equal(arg.id,a.id);  // Sets a to d.actions[0];assert.equal(arg.id,a.id).
          // Checks (op==='approve'){d.policy.distance=a.requested;d.policy.restore=a.kind==='restore'?null:8;} before continuing this branch.
          if(op==='approve'){d.policy.distance=a.requested;d.policy.restore=a.kind==='restore'?null:8;}
          a.status=op==='approve'?'applied':'rejected';  // Sets a.status to op==='approve'?'applied':'rejected'.
        }else if(op==='policy')Object.assign(d.policy,arg);  // Apply policy changes to the simulated dashboard.
      }  // End this block in controls browser.
      return route.fulfill({json:d});  // Returns route.fulfill({json:d}).
    });  // End the callback in controls browser.
    // Intercepts a request with the test response using page.route('** /api/servers/example/records?*',route=>route.fulfill({json:{rows:d.actions,next:null}})).
    await page.route('**/api/servers/example/records?*',route=>route.fulfill({json:{rows:d.actions,next:null}}));
    // Intercepts a request with the test response using page.route('** /review-test',route=>route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="widt….
    await page.route('**/review-test',route=>route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="FD%20styles.css"><main></main>'}));
    await page.goto(site+'/review-test');  // Loads the test page using page.goto(site+'/review-test').
    // Runs the check inside the browser page using page.evaluate(async()=>(await import('/FD%20controls.js')).mount(document.querySelector('main'),'example')).
    await page.evaluate(async()=>(await import('/FD%20controls.js')).mount(document.querySelector('main'),'example'));
    // Waits for click('Propose one chunk less');await click('Reject') before continuing controls browser.
    await click('Propose one chunk less');await click('Reject');
    // Waits for the expected browser state using page.getByRole('heading',{name:'Request #1 · rejected'}).waitFor().
    await page.getByRole('heading',{name:'Request #1 · rejected'}).waitFor();
    // Waits for click('Propose one chunk less');await click('Approve this change');await click('Propose restoration');await click('… before continuing controls browser.
    await click('Propose one chunk less');await click('Approve this change');await click('Propose restoration');await click('Approve this change');
    // Waits for the expected browser state using page.getByRole('heading',{name:'Request #3 · applied'}).waitFor().
    await page.getByRole('heading',{name:'Request #3 · applied'}).waitFor();
    // Clicks the selected control using page.getByText('Sampling and intervention policy').click().
    await page.getByText('Sampling and intervention policy').click();
    // Enters the test input using page.getByLabel('Sample interval (s)').fill('3');await click('Save controls').
    await page.getByLabel('Sample interval (s)').fill('3');await click('Save controls');
    // Waits for the expected browser state using page.locator('details:not([open]) > summary').filter({hasText:'Sampling and intervention policy'}).waitFor().
    await page.locator('details:not([open]) > summary').filter({hasText:'Sampling and intervention policy'}).waitFor();
    assert.equal(d.policy.cadence,3);  // Checks that these values are equal — d.policy.cadence,3.
    await page.getByText('Slowdown model review').click();  // Clicks the selected control using page.getByText('Slowdown model review').click().
    // Waits for the expected browser state using page.getByRole('heading',{name:'Held-out test'}).waitFor().
    await page.getByRole('heading',{name:'Held-out test'}).waitFor();
    // Checks that these values are equal — await page.getByText('Trend baseline',{exact:true}).count(),2.
    assert.equal(await page.getByText('Trend baseline',{exact:true}).count(),2);
    // Checks that these values are equal — await page.getByText(/Median 70 s/).count(),2.
    assert.equal(await page.getByText(/Median 70 s/).count(),2);
    // Checks that these values are equal — await page.getByText(/Between-launch uncertainty is unavailable/).count(),2.
    assert.equal(await page.getByText(/Between-launch uncertainty is unavailable/).count(),2);
    await page.getByText('Export server records').click();  // Clicks the selected control using page.getByText('Export server records').click().
    for(const ext of ['CSV','JSON']){  // Repeats the block for const ext of ['CSV','JSON']).
      // Waits for and stores wait using page.waitForEvent('download');await click('Download '+ext).
      const wait=page.waitForEvent('download');await click('Download '+ext);
      // Requires this condition to pass — (await wait).suggestedFilename().endsWith('.'+ext.toLowerCase(.
      assert.ok((await wait).suggestedFilename().endsWith('.'+ext.toLowerCase()));
    }  // End this block in controls browser.
    // Requires this condition to pass — await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth.
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);await page.close();  // Compares the contents of both structures — errors,[]);await page.close(.
  }  // End this block in controls browser.
}finally{await browser.close();}  // Starts cleanup that runs even if the preceding step failed.
