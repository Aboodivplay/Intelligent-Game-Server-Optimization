import { hasHeartbeat, hasCurrentMap } from './BD heartbeat.js';
import { forecast } from './BD slowdown.js';
import { predictServerRisk } from './BD prediction.js';

const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('IGSO_ALERT_FROM');
export const mailReady = Boolean(key && from);
const fiveMinutes = 300000;
// [Sync] Return monitoring data or raise a storage error.
function data(result:any) { if (result.error) throw new Error('Monitoring storage unavailable'); return result.data; }
// [Sync] Reject malformed diagnostic data with HTTP 400.
function invalid():never { throw Object.assign(new Error('Invalid diagnostic data.'),{status:400}); }

// These locations are stored separately from telemetry and training exports. Ignore unrecognized fields.
// [Sync] Validate the private player snapshot before storing its permitted fields.
export function privateMap(value:any) {
  if (!value) return null;
  if (!Array.isArray(value.players) || value.players.length>32) return null;
  // Older connectors omit this flag and already exclude operators.
  const hostPaired = value.hostPaired === true;
  // Check the role before accepting coordinates from a host-paired connector.
  const players = value.players.filter((p:any) => p &&
    (p.host !== true || hostPaired) &&
    // A missing role is valid only for a legacy map, which contains regular players.
    (p.operator === false || (hostPaired ? p.operator === true : p.operator === undefined)) &&
    // Minecraft names are short identifiers that can be displayed on cards.
    /^[A-Za-z0-9_]{1,16}$/.test(p.name) &&
    [p.x,p.y,p.z].every(x=>Number.isInteger(x) && Math.abs(x)<=30000000) &&
    typeof p.dimension==='string' && /^[a-z0-9_.-]+:[a-z0-9_./-]{1,100}$/.test(p.dimension) &&
    Array.isArray(p.heights) && p.heights.length===25 && p.heights.every((h:any)=>h===null || Number.isInteger(h)&&Math.abs(h)<=32768))
    // Copy only display fields and normalize the operator badge to a boolean.
    .map(({name,x,y,z,dimension,heights,terrain,operator,host,mapSource,heading,xaeroPixels,xaeroSize}:any)=>{
      const source = ['xaero-world-map','xaero-unavailable'].includes(mapSource) ? mapSource : undefined;
      const detailed = source === 'xaero-world-map' && [40,80].includes(xaeroSize) &&
        typeof xaeroPixels === 'string' && xaeroPixels.length === 4*Math.ceil(xaeroSize*xaeroSize*4/3) &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(xaeroPixels);
      return {name,x,y,z,dimension,heights,operator:operator === true,host:hostPaired && host === true,
        mapSource:source,heading:Number.isInteger(heading) && heading>=0 && heading<360 ? heading : undefined,
        xaeroPixels:detailed ? xaeroPixels : undefined,xaeroSize:detailed ? xaeroSize : undefined,
        terrain:typeof terrain==='string' && /^(?:[0-9a-f]{3}|---){400}$/.test(terrain) ? terrain : undefined};
    });
  const addons:Record<string,string> = {};
  for (const id of ['xaerominimap','xaeroworldmap','journeymap']) {
    const version=value.addons?.[id];
    if (typeof version==='string' && /^[a-z0-9+._-]{1,64}$/i.test(version)) addons[id]=version;
  }
  // This flag explains restricted visibility. It never authorizes a dashboard reader.
  const pages=Number.isSafeInteger(value.pages) && value.pages>0 ? value.pages : 1;
  const page=Number.isSafeInteger(value.page) && value.page>=1 && value.page<=pages ? value.page : 1;
  return {players,addons,hostPaired,page,pages};
}

// [Async] Validate and store a crash report for the linked server.
export async function recordCrash(db:any,s:any,body:any) {
  const time=Date.parse(body.timestamp);
  if (!/^[a-f0-9]{64}$/.test(body.reportId) || !Number.isFinite(time) || time>Date.now()+5000 || time<Date.now()-30*86400000 ||
    !['server_error','ticking_entity','ticking_block','watchdog','server_tick'].includes(body.category)) invalid();
  // [Sync] Check the length and format of each diagnostic token.
  function tokens(list:any,max:number) {
    if (!Array.isArray(list) || list.length>max || !list.every(x=>typeof x==='string' && /^[\w.$]{1,240}$/.test(x))) invalid();
    return list;
  }
  // [Sync] Check that the identifier uses the Minecraft namespace and path format.
  const identifier=(s:any)=>typeof s==='string' && /^[a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80}$/.test(s) ? s : undefined;
  const excerpt={category:body.category,exceptions:tokens(body.exceptions,6),frames:tokens(body.frames,8),
    missingAttribute:identifier(body.missingAttribute),entityType:identifier(body.entityType)};
  if (!excerpt.exceptions.length && !excerpt.frames.length) invalid();
  data(await db.rpc('igso_record_crash',{target:s.id,report:body.reportId,happened:new Date(time).toISOString(),diagnostic:excerpt}));
}

// One small window per recently active server; the database remains authoritative on cold starts or gaps.
const windows=new Map<string,any[]>();
// [Async] Retrieve the readings needed for the current prediction window.
async function windowFor(db:any,id:string,row:any) {
  let rows=windows.get(id);
  const t=Date.parse(row.timestamp), prior=Date.parse(rows?.at(-1)?.timestamp || '');
  if (!rows || !Number.isFinite(prior) || t<=prior || t-prior>row.intervalSeconds*1600+250) {
    const result=data(await db.from('igso_telemetry').select('payload').eq('server_id',id)
      .gte('recorded_at',new Date(t-fiveMinutes-5000).toISOString()).lte('recorded_at',row.timestamp)
      .order('recorded_at',{ascending:false}).limit(310));
    rows=result.reverse().map((r:any)=>r.payload);
  } else rows=[...rows.filter(r=>Date.parse(r.timestamp)>=t-fiveMinutes-5000),row];
  if (!windows.has(id) && windows.size>=32) windows.delete(windows.keys().next().value!);
  windows.set(id,rows);
  return rows;
}

// [Async] Score eligible data and persist the forecast with its observation.
export async function saveReading(db:any,server:any,row:any,map:any) {
  const fresh=Date.now()-Date.parse(row.timestamp)<3000*row.intervalSeconds;
  const [rows,cfg]=fresh?await Promise.all([windowFor(db,server.id,row),db.from('igso_control').select('model').eq('server_id',server.id).maybeSingle()]):[[],{data:null}];
  const crash=fresh ? predictServerRisk(rows,{online:true,loader:server.loader,
    minecraftVersion:server.minecraft_version,threshold:server.threshold}) : {state:'delayed'};
  const risk={...crash,slowdown:forecast(rows,server,data(cfg)?.model)};
  const job=data(await db.rpc('igso_save_risk',{target:server.id,sample:row.sampleId,risk,
    world_map:privateMap(map),mail_ready:mailReady}));
  if (job) await notifyOwner(db,server,job);
}

// [Async] Process a claimed warning and record the email delivery outcome.
async function notifyOwner(db:any,server:any,job:any) {
  try {
    const {data:account,error}=await db.auth.admin.getUserById(server.owner_id);
    if (error || !account?.user?.email_confirmed_at || !account.user.email) return;
    const result=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(3500),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'igso-risk/'+job.id},
      body:JSON.stringify({from,to:[account.user.email],subject:'IGSO warning: elevated Minecraft crash risk',
        text:'The model detected elevated risk for the next five minutes at '+job.observed+' on server '+server.id+
          '. Model score: '+Math.round(job.score*100)+'%. A crash is possible. Check the live Minecraft dashboard: https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/#minecraft'})});
    if (result.ok) data(await db.from('igso_risk_warnings').update({sent_at:new Date().toISOString()}).eq('id',job.id).eq('lease_id',job.lease));
  } catch { /* A later sample retries the same email while its forecast is still timely. */ }
}

// Both owner routes must check the verified account before using the privileged database client.
// [Async] Verify ownership before returning forecasts, private maps and permitted reports.
export async function monitorView(db:any, s:any, viewerId:string, withReports:boolean) {
  // A missing identity or a different owner must never reach the private map query.
  if (!viewerId || s.owner_id !== viewerId) throw Object.assign(new Error('Server not found.'), {status:404});
  const [latest,map,crashes]=await Promise.all([
    db.from('igso_telemetry').select('recorded_at,forecast,player_count:payload->players').eq('server_id',s.id).order('recorded_at',{ascending:false}).limit(1).maybeSingle(),
    db.from('igso_live_maps').select('observed_at,snapshot').eq('server_id',s.id).maybeSingle(),
    withReports ? db.rpc('igso_crash_history',{target:s.id}) : Promise.resolve({data:[]}),
  ]);
  const row=data(latest), loc=data(map);
  const fresh=!!s.last_seen && Date.now()-Date.parse(s.last_seen)<3000*(s.sample_interval||1);
  const connected = hasHeartbeat(s.last_seen, s.sample_interval || 10);
  // Another telemetry row can arrive while the map and the player count are being read.
  const mapFresh = connected && loc && row && hasCurrentMap(loc.observed_at) &&
    Date.parse(loc.observed_at) >= Math.max(Date.parse(s.last_seen), Date.parse(row.recorded_at));
  const warning=fresh && row?.forecast?.slowdown?.elevated ? data(await db.from('igso_episodes').select('id,observed')
    .eq('server_id',s.id).is('closed',null).maybeSingle()) : null;
  return {warning,prediction:fresh ? (row?.forecast || {state:'collecting',available:0,required:60}) : {state:'offline'},
    playerMap:mapFresh ? loc.snapshot : null, playerCount:connected ? row?.player_count : null, observedAt:mapFresh ? loc.observed_at : (connected ? row?.recorded_at : null),
    crashes:data(crashes),emailConfigured:mailReady,emailEnabled:s.risk_email};
}
// ★ Core | Prepare and save forecasts on ingestion and check ownership before returning private map data.
