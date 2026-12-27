import assert from 'node:assert/strict';  // Import assert from strict.
import test from 'node:test';  // Import test from node:test.
import { predictServerRisk } from '../supabase/functions/igso-api/BD prediction.js';  // Import predictServerRisk from BD prediction.js.

const now = Date.UTC(2026,10,28,12);  // Sets now to Date.UTC(2026,10,28,12).
// Sets server to { loader:'Forge', minecraftVersion:'1.20.1', online:true, threshold:80 }.
const server = { loader:'Forge', minecraftVersion:'1.20.1', online:true, threshold:80 };
function windowRows(level, interval = 5) {  // Define windowRows() with the arguments supplied by the caller.
  // Returns Array.from({length: 1 + Math.floor(295 / interval)}, (_, index) => {.
  return Array.from({length: 1 + Math.floor(295 / interval)}, (_, index) => {
    const i = index * interval / 5;  // Sets i to index * interval / 5.
    // Returns { timestamp:new Date(now-295000+i*5000).toISOString(), platform:'Forge', minecraftVersion:'1.20.1',.
    return { timestamp:new Date(now-295000+i*5000).toISOString(), platform:'Forge', minecraftVersion:'1.20.1',
      // Set intervalSeconds in the test data so the check can exercise this case.
      intervalSeconds:interval, cpu:32+i*.1+level*47, memory:47+i*.12+level*28, tps:19.9-level*.09*i,
      // Set mspt in the test data so the check can exercise this case.
      mspt:19+.12*i+level*.8*i, entities:460+i*2+level*i*12, players:8+Math.floor(i)%5+level*11 };
  });  // End the callback in windowRows().
}  // End this block in windowRows().

// Defines an isolated test for the deployed LSTM agrees with Python on two different sequences.
test('the deployed LSTM agrees with Python on two different sequences', () => {
  // Repeats the block for const [level, expected] of [[0,.024129505883606954],[1,.543776487453336]]).
  for (const [level, expected] of [[0,.024129505883606954],[1,.543776487453336]]) {
    const result = predictServerRisk(windowRows(level), server, now);  // Sets result to predictServerRisk(windowRows(level), server, now).
    assert.equal(result.state,'ready');  // Checks that these values are equal — result.state,'ready'.
    assert.ok(Math.abs(result.score-expected) < 0.00001);  // Requires this condition to pass — Math.abs(result.score-expected) < 0.00001.
    assert.equal(result.horizonMinutes,5);  // Checks that these values are equal — result.horizonMinutes,5.
  }  // End this block in windowRows().
  // Sets fast to predictServerRisk(windowRows(1,1),{...server, threshold:50},now).
  const fast = predictServerRisk(windowRows(1,1),{...server, threshold:50},now);
  // Requires this condition to pass — fast.elevated && Math.abs(fast.score-.543776487453336) < 0.00001.
  assert.ok(fast.elevated && Math.abs(fast.score-.543776487453336) < 0.00001);
});  // End the callback in windowRows().

// Defines an isolated test for gaps, missing sensors and server changes start a new observation window.
test('gaps, missing sensors and server changes start a new observation window', () => {
  const rows=windowRows(0);  // Sets rows to windowRows(0).
  // Checks that these values are equal — predictServerRisk(rows.slice(1),server,now).available,59.
  assert.equal(predictServerRisk(rows.slice(1),server,now).available,59);
  // Checks that these values are equal — predictServerRisk(rows.filter((_,i)=>i!==35),server,now).available,24.
  assert.equal(predictServerRisk(rows.filter((_,i)=>i!==35),server,now).available,24);
  // Checks that these values are equal — predictServerRisk([...rows.slice(0,-1),{...rows.at(-1),cpu:null}],server,now).available,0.
  assert.equal(predictServerRisk([...rows.slice(0,-1),{...rows.at(-1),cpu:null}],server,now).available,0);
  // Checks that these values are equal — predictServerRisk(rows,{...server,loader:'Fabric'},now).state,'version_mismatch'.
  assert.equal(predictServerRisk(rows,{...server,loader:'Fabric'},now).state,'version_mismatch');
  // Checks that these values are equal — predictServerRisk(rows,server,now+15000).state,'offline'.
  assert.equal(predictServerRisk(rows,server,now+15000).state,'offline');
  // Checks that these values are equal — predictServerRisk(rows,{...server,online:false},now).state,'offline'.
  assert.equal(predictServerRisk(rows,{...server,online:false},now).state,'offline');
  const switched=rows.map((r,i)=>i<30?{...r,platform:'Fabric'}:r);  // Sets switched to rows.map((r,i)=>i<30?{...r,platform:'Fabric'}:r).
  // Checks that these values are equal — predictServerRisk(switched,server,now).available,30.
  assert.equal(predictServerRisk(switched,server,now).available,30);
});  // End the callback in windowRows().

// Defines an isolated test for a launch boundary resets the forecast even with uninterrupted sample timestamps.
test('a launch boundary resets the forecast even with uninterrupted sample timestamps', () => {
  const first = 'ac54f9ae-1097-468a-89c7-c533eb4fb3ab';  // Sets first to 'ac54f9ae-1097-468a-89c7-c533eb4fb3ab'.
  const second = '27d7b457-ff41-4400-8203-a70c56635bba';  // Sets second to '27d7b457-ff41-4400-8203-a70c56635bba'.
  for (const previous of [first, undefined]) {  // Repeats the block for const previous of [first, undefined]).
    // Sets rows to windowRows(0).map((r,i) => ({...r,worldSession:i<30 ? previous : second})).
    const rows = windowRows(0).map((r,i) => ({...r,worldSession:i<30 ? previous : second}));
    const result = predictServerRisk(rows,server,now);  // Sets result to predictServerRisk(rows,server,now).
    assert.equal(result.state,'collecting');  // Checks that these values are equal — result.state,'collecting'.
    assert.equal(result.available,30);  // Checks that these values are equal — result.available,30.
  }  // End this block in windowRows().
});  // End the callback in windowRows().
