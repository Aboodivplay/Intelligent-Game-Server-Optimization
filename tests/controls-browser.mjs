import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'}),site='http://127.0.0.1:4173';
try{
  for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:820}});
    const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));
    const observe=r=>network.push(new URL(r.url()).pathname);
    page.on('request',observe);
    await page.goto(site+'/demo.html');
    await page.getByText('IGSO / SIMULATION MODE').waitFor();
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    await click('Approve');await page.getByText('Simulated distance · 7 chunks').waitFor();
    await click('Restore');await page.getByText('Simulated request restored').waitFor();
    await click('Reset simulation');await click('Reject');
    await page.getByText('Simulated request rejected').waitFor();
    assert.ok(network.every(x=>['/demo.html','/FD%20demo.js','/favicon.ico'].includes(x)));
    page.off('request',observe);
    const d={fresh:true,eligible:true,actions:[],alerts:[],policy:{distance:8,gap_count:0,lo:4,hi:10,cooldown:300,session:'launch',enabled:true}};
    const metrics={sessions:1,events:2,warnings:2,matched:1,positives:8,windows:120,normalHours:1};
    const result={...metrics,leadSeconds:{p10:40,p50:70,p90:100},baselines:{trend:metrics,
      currentCondition:{...metrics,matched:0,warnings:0}}};
    d.policy.candidate={version:'fixture-model',dataset:'fixture',validation:result,test:result};
    await page.route('**/api/servers/example/controls',route=>{
      if(route.request().method()==='POST'){
        const {op,arg}=route.request().postDataJSON();
        if(op==='reduce'||op==='restore'){
          assert.equal(arg.session,'launch');const before=d.policy.distance;
          d.actions.unshift({id:d.actions.length+1,kind:op,before_value:before,requested:op==='reduce'?before-1:before+1,status:'proposed'});
        }else if(op==='approve'||op==='reject'){
          const a=d.actions[0];assert.equal(arg.id,a.id);
          if(op==='approve'){d.policy.distance=a.requested;d.policy.restore=a.kind==='restore'?null:8;}
          a.status=op==='approve'?'applied':'rejected';
        }else if(op==='policy')Object.assign(d.policy,arg);
      }
      return route.fulfill({json:d});
    });
    await page.route('**/api/servers/example/records?*',route=>route.fulfill({json:{rows:d.actions,next:null}}));
    await page.route('**/review-test',route=>route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="FD%20styles.css"><main></main>'}));
    await page.goto(site+'/review-test');
    await page.evaluate(async()=>(await import('/FD%20controls.js')).mount(document.querySelector('main'),'example'));
    await click('Propose one chunk less');await click('Reject');
    await page.getByRole('heading',{name:'Request #1 · rejected'}).waitFor();
    await click('Propose one chunk less');await click('Approve this change');await click('Propose restoration');await click('Approve this change');
    await page.getByRole('heading',{name:'Request #3 · applied'}).waitFor();
    await page.getByText('Sampling and intervention policy').click();
    await page.getByLabel('Sample interval (s)').fill('3');await click('Save controls');
    await page.locator('details:not([open]) > summary').filter({hasText:'Sampling and intervention policy'}).waitFor();
    assert.equal(d.policy.cadence,3);
    await page.getByText('Slowdown model review').click();
    await page.getByRole('heading',{name:'Held-out test'}).waitFor();
    assert.equal(await page.getByText('Trend baseline',{exact:true}).count(),2);
    assert.equal(await page.getByText(/Median 70 s/).count(),2);
    assert.equal(await page.getByText(/Between-launch uncertainty is unavailable/).count(),2);
    await page.getByText('Export server records').click();
    for(const ext of ['CSV','JSON']){
      const wait=page.waitForEvent('download');await click('Download '+ext);
      assert.ok((await wait).suggestedFilename().endsWith('.'+ext.toLowerCase()));
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);await page.close();
  }
}finally{await browser.close();}
