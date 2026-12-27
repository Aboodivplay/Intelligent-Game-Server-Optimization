import { hasHeartbeat, hasCurrentMap } from './BD heartbeat.js';  // Import hasHeartbeat, hasCurrentMap from BD heartbeat.js.
import { forecast } from './BD slowdown.js';  // Import forecast from BD slowdown.js.
import { predictServerRisk } from './BD prediction.js';  // Import predictServerRisk from BD prediction.js.

// Set key to Deno.env.get(“RESEND_API_KEY”). Set from to Deno.env.get(“IGSO_ALERT_FROM”).
const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('IGSO_ALERT_FROM');
export const mailReady = Boolean(key && from);  // Set mailReady to Boolean(key and from).
const fiveMinutes = 300000;  // Set fiveMinutes to 300000.
// [Sync] Return monitoring data or raise a storage error.
function data(result:any) { if (result.error) throw new Error('Monitoring storage unavailable'); return result.data; }
// [Sync] Reject malformed diagnostic data with HTTP 400.
function invalid():never { throw Object.assign(new Error('Invalid diagnostic data.'),{status:400}); }

// These locations are stored separately from telemetry and training exports. Ignore unrecognized fields.
// [Sync] Validate the private player snapshot before storing its permitted fields.
export function privateMap(value:any) {
  if (!value) return null;  // Run this branch if the negation of value. Return null to the caller.
  // Run this branch if the negation of Array.isArray(value.players) or value.players.length is above 32. Return null to the caller.
  if (!Array.isArray(value.players) || value.players.length>32) return null;
  // Older connectors omit this flag and already exclude operators.
  const hostPaired = value.hostPaired === true;  // Set hostPaired to value.hostPaired equals (same type and value) true.
  // Check the role before accepting coordinates from a host-paired connector.
  // Set players to value.players.filter(…).map(a callback receiving name, x, y, z, dimension, heights, terrain, op…).
  const players = value.players.filter((p:any) => p &&
    (p.host !== true || hostPaired) &&  // Combine the surrounding condition with (p.host !== true || hostPaired) &&.
    // A missing role is valid only for a legacy map, which contains regular players.
    // Choose p.operator equals (same type and value) true when hostPaired, otherwise p.operator equals (same type and value) undefined.
    (p.operator === false || (hostPaired ? p.operator === true : p.operator === undefined)) &&
    // Minecraft names are short identifiers that can be displayed on cards.
    /^[A-Za-z0-9_]{1,16}$/.test(p.name) &&  // Call /^[A-Za-z0-9_]{1,16}$/.test with p.name.
    [p.x,p.y,p.z].every(x=>Number.isInteger(x) && Math.abs(x)<=30000000) &&  // Check whether all entries pass on list using a callback receiving x.
    // Call /^[a-z0-9_.-]+:[a-z0-9_./-]{1,100}$/.test with p.dimension.
    typeof p.dimension==='string' && /^[a-z0-9_.-]+:[a-z0-9_./-]{1,100}$/.test(p.dimension) &&
    // Check whether the value is an array on Array using p.heights.
    Array.isArray(p.heights) && p.heights.length===25 && p.heights.every((h:any)=>h===null || Number.isInteger(h)&&Math.abs(h)<=32768))
    // Copy only display fields and normalize the operator badge to a boolean.
    .map(({name,x,y,z,dimension,heights,terrain,operator,host,mapSource,heading,xaeroPixels,xaeroSize}:any)=>{  // Set the name field to name.
      // Set source to mapSource when list.includes(mapSource), otherwise undefined.
      const source = ['xaero-world-map','xaero-unavailable'].includes(mapSource) ? mapSource : undefined;
      // Set detailed to source===xaero-world-map and list.includes(…) and unary expression equals (same type and value) string and xaeroPixels.length equals (same type and v….
      const detailed = source === 'xaero-world-map' && [40,80].includes(xaeroSize) &&
        // Round up on Math using xaeroSize times xaeroSize times 4 divided by 3.
        typeof xaeroPixels === 'string' && xaeroPixels.length === 4*Math.ceil(xaeroSize*xaeroSize*4/3) &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(xaeroPixels);  // Call /^[A-Za-z0-9+/]+={0,2}$/.test with xaeroPixels.
      // Return an object with name, x, y, z, dimension, heights, operator and 6 more to the caller.
      return {name,x,y,z,dimension,heights,operator:operator === true,host:hostPaired && host === true,
        mapSource:source,heading:Number.isInteger(heading) && heading>=0 && heading<360 ? heading : undefined,  // Set the mapSource field to source.
        // Set the xaeroPixels field to xaeroPixels when detailed, otherwise undefined.
        xaeroPixels:detailed ? xaeroPixels : undefined,xaeroSize:detailed ? xaeroSize : undefined,
        // Set the terrain field to terrain when the runtime type of terrain equals (same type and value) “string” and /^(?:[0-9a-f]{3}|---){400}$/.test(terrain), otherwise undefined.
        terrain:typeof terrain==='string' && /^(?:[0-9a-f]{3}|---){400}$/.test(terrain) ? terrain : undefined};
    });  // End the callback in privateMap().
  const addons:Record<string,string> = {};  // Set addons to an empty object.
  // Iterate over a list containing “xaerominimap”, “xaeroworldmap”, “journeymap”, binding each element to id. Declare id for later assignment.
  for (const id of ['xaerominimap','xaeroworldmap','journeymap']) {
    const version=value.addons?.[id];  // Set version to value.addons[id].
    // Run this branch if the runtime type of version equals (same type and value) “string” and /^[a-z0-9+._-]{1,64}$/i.test(version). Set addons[id] to version.
    if (typeof version==='string' && /^[a-z0-9+._-]{1,64}$/i.test(version)) addons[id]=version;
  }  // End this block in privateMap().
  // This flag explains restricted visibility. It never authorizes a dashboard reader.
  // Set pages to value.pages when Number.isSafeInteger(value.pages) and value.pages is above 0, otherwise 1.
  const pages=Number.isSafeInteger(value.pages) && value.pages>0 ? value.pages : 1;
  // Set page to value.page when Number.isSafeInteger(value.page) and value.page is at least 1 and value.page is at most pages, otherwise 1.
  const page=Number.isSafeInteger(value.page) && value.page>=1 && value.page<=pages ? value.page : 1;
  return {players,addons,hostPaired,page,pages};  // Return an object with players, addons, hostPaired, page, pages to the caller.
}  // End this block in privateMap().

// [Async] Validate and store a crash report for the linked server.
export async function recordCrash(db:any,s:any,body:any) {
  const time=Date.parse(body.timestamp);  // Set time to Date.parse(body.timestamp). Parse the argument on Date using body.timestamp.
  // Run this branch if unary expression or unary expression or time is above Date.now(…)+5000 or time is below Date.now(…) minus 30*86400000 or the negation of list.include….
  if (!/^[a-f0-9]{64}$/.test(body.reportId) || !Number.isFinite(time) || time>Date.now()+5000 || time<Date.now()-30*86400000 ||
    // Call invalid without arguments.
    !['server_error','ticking_entity','ticking_block','watchdog','server_tick'].includes(body.category)) invalid();
  // [Sync] Check the length and format of each diagnostic token.
  function tokens(list:any,max:number) {
    // Run this branch if the negation of Array.isArray(list) or list.length is above max or the negation of list.every(a callback receiving x).
    if (!Array.isArray(list) || list.length>max || !list.every(x=>typeof x==='string' && /^[\w.$]{1,240}$/.test(x))) invalid();
    return list;  // Return list to the caller.
  }  // End this block in tokens().
  // [Sync] Check that the identifier uses the Minecraft namespace and path format.
  const identifier=(s:any)=>typeof s==='string' && /^[a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80}$/.test(s) ? s : undefined;
  // Set excerpt to an object with category, exceptions, frames, missingAttribute, entityType.
  const excerpt={category:body.category,exceptions:tokens(body.exceptions,6),frames:tokens(body.frames,8),
    // Set the missingAttribute field to identifier(body.missingAttribute).
    missingAttribute:identifier(body.missingAttribute),entityType:identifier(body.entityType)};
  // Run this branch if the negation of excerpt.exceptions.length and the negation of excerpt.frames.length. Call invalid without arguments.
  if (!excerpt.exceptions.length && !excerpt.frames.length) invalid();
  // Call data with the result of db.rpc(“igso_record_crash”, an object with target,….
  data(await db.rpc('igso_record_crash',{target:s.id,report:body.reportId,happened:new Date(time).toISOString(),diagnostic:excerpt}));
}  // End this block in tokens().

// One small window per recently active server; the database remains authoritative on cold starts or gaps.
const windows=new Map<string,any[]>();  // Set windows to a new Map instance.
// [Async] Retrieve the readings needed for the current prediction window.
async function windowFor(db:any,id:string,row:any) {
  let rows=windows.get(id);  // Set rows to windows.get(id).
  const t=Date.parse(row.timestamp), prior=Date.parse(rows?.at(-1)?.timestamp || '');  // Set t to Date.parse(row.timestamp).
  // Run this branch if the negation of rows or the negation of Number.isFinite(…) or t is at most prior or t minus prior is above row.intervalSeconds times 1600 plus 250.
  if (!rows || !Number.isFinite(prior) || t<=prior || t-prior>row.intervalSeconds*1600+250) {
    // Set result to data(the result of db.from(…).select(…).eq(…).gte(…).lte(…).or…).
    const result=data(await db.from('igso_telemetry').select('payload').eq('server_id',id)
      // Format the instant as an ISO UTC timestamp on new expression.
      .gte('recorded_at',new Date(t-fiveMinutes-5000).toISOString()).lte('recorded_at',row.timestamp)
      .order('recorded_at',{ascending:false}).limit(310));  // Set the ascending field to false.
    rows=result.reverse().map((r:any)=>r.payload);  // Set rows to result.reverse(…).map(a callback receiving r).
  // Set rows to a list containing the entries of rows.filter(a callback receiving r), row.
  } else rows=[...rows.filter(r=>Date.parse(r.timestamp)>=t-fiveMinutes-5000),row];
  // Run this branch if the negation of windows.has(id) and windows.size is at least 32. Call windows.delete with windows.keys(…).next(…).value.
  if (!windows.has(id) && windows.size>=32) windows.delete(windows.keys().next().value!);
  windows.set(id,rows);  // Call windows.set with id, rows.
  return rows;  // Return rows to the caller.
}  // End this block in windowFor().

// [Async] Score eligible data and persist the forecast with its observation.
export async function saveReading(db:any,server:any,row:any,map:any) {
  // Set fresh to Date.now() minus Date.parse(row.timestamp) is below 3000 times row.intervalSeconds.
  const fresh=Date.now()-Date.parse(row.timestamp)<3000*row.intervalSeconds;
  // Extract rows,cfg from the returned data.
  const [rows,cfg]=fresh?await Promise.all([windowFor(db,server.id,row),db.from('igso_control').select('model').eq('server_id',server.id).maybeSingle()]):[[],{data:null}];
  // Set crash to predictServerRisk(rows, an object with online, loader, minecraftVersion, threshold) when fresh, otherwise an object with state.
  const crash=fresh ? predictServerRisk(rows,{online:true,loader:server.loader,
    // Set the minecraftVersion field to server.minecraft_version.
    minecraftVersion:server.minecraft_version,threshold:server.threshold}) : {state:'delayed'};
  const risk={...crash,slowdown:forecast(rows,server,data(cfg)?.model)};  // Set risk to an object with crash, slowdown.
  // Set job to data(the result of db.rpc(“igso_save_risk”, an object with tar…).
  const job=data(await db.rpc('igso_save_risk',{target:server.id,sample:row.sampleId,risk,
    world_map:privateMap(map),mail_ready:mailReady}));  // Set the world_map field to privateMap(map).
  if (job) await notifyOwner(db,server,job);  // Run this branch if job. Wait for the operation to finish. Call notifyOwner with db, server, job.
}  // End this block in saveReading().

// [Async] Process a claimed warning and record the email delivery outcome.
async function notifyOwner(db:any,server:any,job:any) {
  try {  // Start the operation whose errors are handled below.
    const {data:account,error}=await db.auth.admin.getUserById(server.owner_id);  // Extract data:account,error from the returned data.
    // Run this branch if error or the negation of account.user.email_confirmed_at or the negation of account.user.email. Exit this function immediately without a result.
    if (error || !account?.user?.email_confirmed_at || !account.user.email) return;
    // Set result to the result of fetch(“https://api.resend.com/emails”, an object with method, signal, headers, body).
    const result=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(3500),
      // Set the headers field to an object with Authorization, Content-Type, Idempotency-Key.
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'igso-risk/'+job.id},
      // Set the body field to JSON.stringify(an object with from, to, subject, text).
      body:JSON.stringify({from,to:[account.user.email],subject:'IGSO warning: elevated Minecraft crash risk',
        // Set the text field to The model detected elevated risk for the next five minutes at +job.observed+ on server plus server.id plus “.
        text:'The model detected elevated risk for the next five minutes at '+job.observed+' on server '+server.id+
          // Call Math.round with job.score times 100.
          '. Model score: '+Math.round(job.score*100)+'%. A crash is possible. Check the live Minecraft dashboard: https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/#minecraft'})});
    // Run this branch if result.ok. Call data with the result of db.from(…).update(…).eq(…).eq(“lease_id”, job.lease).
    if (result.ok) data(await db.from('igso_risk_warnings').update({sent_at:new Date().toISOString()}).eq('id',job.id).eq('lease_id',job.lease));
  } catch { /* A later sample retries the same email while its forecast is still timely. */ }  // Handle the preceding failure.
}  // End this block in notifyOwner().

// Both owner routes must check the verified account before using the privileged database client.
// [Async] Verify ownership before returning forecasts, private maps and permitted reports.
export async function monitorView(db:any, s:any, viewerId:string, withReports:boolean) {
  // A missing identity or a different owner must never reach the private map query.
  // Stop with HTTP 404 if the caller is absent or is a different owner.
  if (!viewerId || s.owner_id !== viewerId) throw Object.assign(new Error('Server not found.'), {status:404});
  const [latest,map,crashes]=await Promise.all([  // Extract latest,map,crashes from the returned data.
    // Set the ascending field to false.
    db.from('igso_telemetry').select('recorded_at,forecast,player_count:payload->players').eq('server_id',s.id).order('recorded_at',{ascending:false}).limit(1).maybeSingle(),
    // Accept zero or one matching record on db.from(…).select(…).eq(…).
    db.from('igso_live_maps').select('observed_at,snapshot').eq('server_id',s.id).maybeSingle(),
    withReports ? db.rpc('igso_crash_history',{target:s.id}) : Promise.resolve({data:[]}),  // Set the target field to s.id.
  ]);  // Finish the list of values.
  const row=data(latest), loc=data(map);  // Set row to data(latest). Set loc to data(map).
  // Treat a sample as fresh for fewer than three sampling intervals.
  const fresh=!!s.last_seen && Date.now()-Date.parse(s.last_seen)<3000*(s.sample_interval||1);
  const connected = hasHeartbeat(s.last_seen, s.sample_interval || 10);  // Evaluate connection status using its separate heartbeat rule.
  // Another telemetry row can arrive while the map and the player count are being read.
  // Set mapFresh to connected and loc and row and hasCurrentMap(loc.observed_at) and Date.parse(loc.observed_at) is at least Math.max(Date.parse(s.last_seen), Date.parse….
  const mapFresh = connected && loc && row && hasCurrentMap(loc.observed_at) &&
    // Parse the argument on Date using loc.observed_at.
    Date.parse(loc.observed_at) >= Math.max(Date.parse(s.last_seen), Date.parse(row.recorded_at));
  // Set warning to data(the result of db.from(…).select(…).eq(…).is(…).maybeSingl…) when fresh and row.forecast.slowdown.elevated, otherwise null.
  const warning=fresh && row?.forecast?.slowdown?.elevated ? data(await db.from('igso_episodes').select('id,observed')
    // Require the column to match the comparison value using 'server_id',s.id).is('closed',null).maybeSingle()) : null.
    .eq('server_id',s.id).is('closed',null).maybeSingle()) : null;
  // Return an object with warning, prediction, playerMap, playerCount, observedAt, crashes, emailConfigured and 1 more to the caller.
  return {warning,prediction:fresh ? (row?.forecast || {state:'collecting',available:0,required:60}) : {state:'offline'},
    // Set the playerMap field to loc.snapshot when mapFresh, otherwise null.
    playerMap:mapFresh ? loc.snapshot : null, playerCount:connected ? row?.player_count : null, observedAt:mapFresh ? loc.observed_at : (connected ? row?.recorded_at : null),
    crashes:data(crashes),emailConfigured:mailReady,emailEnabled:s.risk_email};  // Set the crashes field to data(crashes).
}  // End this block in monitorView().
// ★ Core | Prepare and save forecasts on ingestion and check ownership before returning private map data.
