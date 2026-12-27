import { sharedHistoryExport } from './BD shared-history.js';
import { hasHeartbeat } from './BD heartbeat.js';
import { modelValid, reviewMetrics } from './BD slowdown.js';
import { saveReading, recordCrash, monitorView } from './BD monitoring.ts';
import { worldPairing } from './BD world-pairing.ts';
import { minecraftVersions, minecraftLoaders } from './BD minecraft-versions.js';
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

// Database admin credentials are injected by Supabase, never sent to GitHub.
const projectUrl = Deno.env.get('SUPABASE_URL')!;
const publicKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const allowedOrigin = 'https://aboodivplay.github.io';
// Keep owner_id for the private monitor check. presentServer selects the public dashboard fields.
const serverFields = 'id,owner_id,name,threshold,manual_override,last_seen,minecraft_version,loader,sample_interval,risk_email';

// [Sync] Build a JSON response with the requested HTTP status and origin headers.
function reply(data: unknown, status = 200, origin = '') {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Pragma': 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin',
    ...(origin === allowedOrigin ? {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Headers': 'authorization,apikey,content-type',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    } : {}),
  } });
}

// [Sync] Stop request processing with an error and the intended HTTP status.
function reject(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}

// [Async] Read the request body and parse its JSON.
async function body(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) reject('JSON is required.', 415);
  const reader = request.body?.getReader();
  if (!reader) return {};
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 131072) { await reader.cancel(); reject('Request too large.', 413); }
    text += decoder.decode(chunk.value, { stream: true });
  }
  text += decoder.decode();
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) reject('Invalid JSON.');
    return parsed;
  } catch { reject('Invalid JSON.'); }
}

// [Async] Compute the SHA-256 digest of the supplied credential value.
async function hash(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

// [Sync] Generate a random connector credential.
function newKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}

// [Sync] Return the database result or stop on a storage error.
function checked(result: { error: unknown; data: any }) {
  if (result.error) reject('The request could not be completed.', 500);
  return result.data;
}

// Older clients omit the target. Their saved connections can pick a release later.
// [Sync] Reject unsupported Minecraft releases.
function checkMinecraftVersion(version: unknown) {
  if (version !== undefined && (typeof version !== 'string' || !minecraftVersions.includes(version))) {
    reject('Choose a listed Minecraft Java release from 1.20.1 through 26.3.');
  }
}

// [Sync] Select the dashboard fields and calculate the connection status.
function presentServer(server: any) {
  return {
    id: server.id, name: server.name, threshold: server.threshold, minecraftVersion: server.minecraft_version, loader: server.loader, intervalSeconds: server.sample_interval,
    riskEmail:server.risk_email, manualOverride: server.manual_override, lastSeen: server.last_seen,
    online: hasHeartbeat(server.last_seen, server.sample_interval || 10),
  };
}

// [Async] Save an account activity entry for the owner.
async function recordAudit(owner: string, action: string, detail: string) {
  checked(await admin.from('igso_audit').insert({ owner_id: owner, action, detail }));
}

// [Sync] Check the types and ranges of the submitted performance metrics.
function validateSample(sample: any) {
  for (const [key, maximum] of Object.entries({ cpu: 100, memory: 100, tps: 20, entities: 10000000, players: 1000000 })) {
    if(key==='cpu' && sample.cpu===null)continue;
    if (!Number.isFinite(sample[key]) || sample[key] < 0 || sample[key] > maximum) reject('Invalid telemetry.');
  }
  if (!Number.isInteger(sample.entities) || !Number.isInteger(sample.players)) reject('Invalid entity or player count.');
  for (const key of ['memoryUsedMb', 'memoryMaxMb']) if (sample[key] !== undefined && (!Number.isFinite(sample[key]) || sample[key] < 0 || sample[key] > 1000000000)) reject('Invalid memory reading.');
  if (sample.minecraftVersion !== undefined &&
      (typeof sample.minecraftVersion !== 'string' || !/^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(sample.minecraftVersion))) {
    reject('Invalid reported Minecraft version.');
  }
  if (sample.platform !== undefined && (typeof sample.platform !== 'string' || sample.platform.length > 120)) reject('Invalid platform.');
}

const shareScopes = ['overview', 'history', 'players'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// [Sync] Validate the sections an owner grants to an observer.
function selectedScopes(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 3 || value.some(s => !shareScopes.includes(s))) {
    reject('Choose at least one valid dashboard section.');
  }
  return [...new Set(value)];
}

// [Sync] Reject loader names outside the supported list.
function checkLoader(loader: unknown) {
  if (typeof loader !== 'string' || !minecraftLoaders.includes(loader)) reject('Choose Forge or Fabric as the server software.');
}

// The database stores the code hash. Only the original invitation response contains the code.
// [Async] Handle invitations and restrict shared reads to the granted sections.
async function invitationRoutes(request: Request, path: string, user: any, origin: string, userClient: typeof admin) {
  if (path === '/shared' && request.method === 'GET') {
    const rows = checked(await admin.from('igso_invitations').select('server_id,igso_servers(name)').eq('member_id', user.id));
    return reply({ servers: rows.map((r: any) => ({ id: r.server_id, name: r.igso_servers.name })) }, 200, origin);
  }
  const exportPath = path.match(/^\/shared\/([0-9a-f-]{36})\/records$/i);
  if (exportPath) {
    if (request.method !== 'GET') reject('Method not allowed.',405);
    const params = new URL(request.url).searchParams;
    const hours = Number(params.get('hours'));
    if (!uuid.test(exportPath[1]) || !['json','csv'].includes(params.get('format') || '') ||
        ![1,24,168,720].includes(hours)) reject('Choose a supported time range and file format.');
    const result = await sharedHistoryExport(admin,user.id,exportPath[1],hours);
    if (!result) reject('History access for this server is unavailable.',404);
    return reply(result,200,origin);
  }
  if (path.startsWith('/shared/') && request.method === 'GET') {
    const target = path.slice('/shared/'.length);
    if (!uuid.test(target)) reject('Shared server not found.',404);
    const view = checked(await admin.rpc('igso_observer_view', { member: user.id, target }));
    if (!view) reject('Access to this server is unavailable.',404);
    return reply(view,200,origin);
  }
  if (path === '/invitations/redeem' && request.method === 'POST') {
    const { code } = await body(request);
    if (!user.email_confirmed_at || !user.email) reject('Verify your account email first.',403);
    const clean = typeof code === 'string' ? code.trim().toLowerCase().replaceAll('-','') : '';
    if (!/^[0-9a-f]{32}$/.test(clean)) reject('This invitation is invalid or unavailable.',400);
    // All conditions are part of one update, so concurrent claims cannot reuse the code.
    const row = checked(await admin.from('igso_invitations').update({ member_id: user.id, code_hash:null })
      .eq('code_hash',await hash(clean)).eq('recipient_email',user.email.toLowerCase()).is('member_id',null)
      .gt('expires_at',new Date().toISOString()).select('server_id').maybeSingle());
    if (!row) reject('This invitation is invalid or unavailable.',400);
    return reply({serverId:row.server_id},200,origin);
  }
  const match = path.match(/^\/servers\/([^/]+)\/invitations(?:\/([^/]+))?$/);
  if (!match) return null;
  const [, serverId, inviteId] = match;
  if (!uuid.test(serverId) || (inviteId && !uuid.test(inviteId))) reject('Invitation not found.',404);
  const owned = checked(await userClient.from('igso_servers').select('id').eq('id',serverId).eq('owner_id',user.id).maybeSingle());
  if (!owned) reject('Server not found.',404);
  // [Sync] Create a query builder for the invitation table.
  const invites = () => admin.from('igso_invitations');
  if (!inviteId && request.method === 'GET') {
    const rows = checked(await invites().select('id,recipient_email,scopes,expires_at,member_id').eq('server_id',serverId).order('recipient_email'));
    return reply({invitations: rows.map((r:any) => ({ id:r.id, email:r.recipient_email, scopes:r.scopes, expiresAt:r.expires_at, active:!!r.member_id }))},200,origin);
  }
  if (!inviteId && request.method === 'POST') {
    const input = await body(request);
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email===user.email?.toLowerCase()) reject('Enter the player’s account email.');
    const scopes = selectedScopes(input.scopes);
    const code = newKey().slice(0,32);
    const result = await invites().insert({server_id:serverId, recipient_email:email, scopes, code_hash:await hash(code)});
    if (result.error?.code==='23505') reject('This player already has an invitation. Edit or revoke their access first.',409);
    checked(result);
    return reply({code:code.match(/.{8}/g)!.join('-')},201,origin);
  }
  if (inviteId && (request.method==='PATCH' || request.method==='DELETE')) {
    const query = request.method==='DELETE' ? invites().delete() : invites().update({scopes:selectedScopes((await body(request)).scopes)});
    const row = checked(await query.eq('server_id',serverId).eq('id',inviteId).select('id').maybeSingle());
    if (!row) reject('Invitation not found.',404);
    return reply({saved:true},200,origin);
  }
  reject('Method not allowed.',405);
}

// [Async] Validate and deduplicate a reading before scoring and checking for a control permit.
async function modSample(sample:any, server:any, credential:string, origin:string) {
  validateSample(sample);
  const time = typeof sample.timestamp==='string' ? Date.parse(sample.timestamp) : NaN;
  if (!uuid.test(sample.sampleId) || !Number.isFinite(time) || time > Date.now()+5000 || time < Date.now()-30*86400000 ||
      !Number.isInteger(sample.intervalSeconds) || sample.intervalSeconds<1 || sample.intervalSeconds>5 ||
      (sample.mspt!==null && !Number.isFinite(sample.mspt)) || sample.mspt<0 || sample.mspt>1000000 || !sample.minecraftVersion) reject('Invalid mod sample or timestamp.');
  const {cpu,memory,tps,entities,players,mspt,memoryUsedMb,memoryMaxMb,minecraftVersion,platform,sampleId,intervalSeconds} = sample;
  const timestamp = new Date(time).toISOString();
  // Older connectors omit the launch ID. Never invent one from timestamps or a server ID.
  if (sample.worldSession != null && (typeof sample.worldSession !== 'string' || !uuid.test(sample.worldSession))) {
    reject('Invalid world launch ID.');
  }
  const worldSession = sample.worldSession?.toLowerCase();
  const capable=worldSession && platform==='Forge' && minecraftVersion==='1.20.1' && Number.isInteger(sample.distance) && sample.distance>=2 && sample.distance<=32;
  const control=capable?{distance:sample.distance,verified:sample.verified===true,
    receipt:typeof sample.receipt==='string' && /^[1-9]\d{0,17},(applied|refused|unknown),\d{1,2}$/.test(sample.receipt)?sample.receipt:undefined}:{};
  const reading = {...control,worldSession,cpu,memory,tps,entities,players,mspt,memoryUsedMb,memoryMaxMb,minecraftVersion,platform,sampleId,intervalSeconds,timestamp};
  const result = checked(await admin.rpc('igso_deliver_sample',{target:server.id,credential,sample:sampleId,observed:timestamp,seconds:intervalSeconds,reading}));
  if (result==='unauthorized') reject('Invalid agent credentials or loader.',401);
  let observed=reading;
  // Retries must use the original stored payload if the first request stopped during scoring.
  if(result==='duplicate'){
    const original=checked(await admin.from('igso_telemetry').select('payload').eq('server_id',server.id).eq('sample_id',sampleId).single());
    observed=original.payload;
  }
  await saveReading(admin,server,observed,result==='duplicate'?null:sample.playerMap);
  const response=reply({received:true,duplicate:result==='duplicate'},result==='duplicate'?200:201,origin);
  const delivery=checked(await admin.rpc('igso_control_step',{target:server.id,actor_id:null,credential,op:'sample',arg:{sample:sampleId}}));
  if(delivery.cadence)response.headers.set('X-IGSO-Interval',String(delivery.cadence));
  if(delivery.ticket)response.headers.set('X-IGSO-Distance',delivery.ticket);
  return response;
}

// [Async] Route each HTTP request and check the credentials required by that route.
Deno.serve(async request => {
  const origin = request.headers.get('origin') || '';
  try {
    if (origin && origin !== allowedOrigin) reject('Origin not allowed.', 403);
    if (request.method === 'OPTIONS') return reply({}, 200, origin);
    const path = new URL(request.url).pathname.split('/igso-api')[1] || '/';
    const token = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
    // [Returns a Promise] Return the world pairing request for the current caller.
    const pairing = (actor: string | null) => worldPairing(request,path,token,actor,{
      admin, body, hash, checked, reject, checkLoader, checkMinecraftVersion,
      reply: (data: unknown, status: number) => reply(data,status,origin),
    });
    if (path === '/pairings/finish' && request.method === 'POST') return (await pairing(null))!;
    if (path === '/telemetry' && request.method === 'POST') {
      // A distinct server key permits ingestion only, never dashboard access.
      if (!/^[a-f0-9]{64}$/.test(token)) reject('Invalid agent credentials.', 401);
      const sample = await body(request);
      const credential = await hash(token);
      const server = checked(await admin.from('igso_servers').select('id,loader,minecraft_version,threshold,owner_id').eq('id', String(sample.serverId || '')).eq('agent_key_hash', credential).maybeSingle());
      if (!server) reject('Invalid agent credentials.', 401);
      if (sample.event === 'server-crash') { await recordCrash(admin,server,sample); return reply({received:true},201,origin); }
      if (!minecraftLoaders.includes(server.loader) || sample.platform !== server.loader) {
        reject('Choose the matching Forge or Fabric loader in Settings.', 409);
      }
      return await modSample(sample, server, credential, origin);
    }
    // Verify JWTs with Auth, rather than trusting a decoded client-side claim.
    const userClient = createClient(projectUrl, publicKey, {
      global: { headers: { Authorization: 'Bearer ' + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const identity = await userClient.auth.getUser(token);
    if (identity.error || !identity.data.user) reject('Please log in to continue.', 401);
    // Agent traffic has its own key. Every account route below requires a current workspace session.
    const gate = await userClient.rpc('igso_workspace_session_ready');
    if (gate.error) reject('Could not verify session security.', 503);
    if (gate.data !== true) {
      return reply({ code: 'mfa_required', error: 'Sign in again and complete account verification.' }, 403, origin);
    }
    const userId = identity.data.user.id;
    if (path === '/pairings' || path.startsWith('/pairings/')) {
      const result = await pairing(userId);
      if (result) return result;
    }
    const controlPath=path.match(/^\/servers\/([a-f0-9-]{36})\/(controls|records)$/);
    if(controlPath) {
      const id=controlPath[1];
      const owns=checked(await userClient.from('igso_servers').select('id').eq('id',id).eq('owner_id',userId).maybeSingle());
      if(!owns)reject('Server not found.',404);
      if(controlPath[2]==='records'){
        if(request.method!=='GET')reject('Method not allowed.',405);
        const params=new URL(request.url).searchParams;
        const kind=params.get('kind')||'',days=Number(params.get('days'));
        const choices:Record<string,string[]>={
          telemetry:['igso_telemetry','recorded_at','id,server_id,recorded_at,payload'],
          forecasts:['igso_telemetry','recorded_at','id,server_id,recorded_at,forecast'],
          actions:['igso_interventions','created','*'],alerts:['igso_episodes','observed','*']
        };
        if(!Object.hasOwn(choices,kind) || !Number.isInteger(days) || days<1 || days>(kind==='actions'?90:30))reject('Invalid export range.');
        const [table,column,fields]=choices[kind];
        const before=params.get('before');
        if(before && !/^[1-9]\d{0,17}$/.test(before))reject('Invalid export position.');
        let query=admin.from(table).select(fields).eq('server_id',id).gte(column,new Date(Date.now()-days*86400000).toISOString()).order('id',{ascending:false}).limit(501);
        if(before)query=query.lt('id',before);
        const rows=checked(await query);
        return reply({rows:rows.slice(0,500),next:rows.length>500?rows[499].id:null},200,origin);
      }
      if(!['GET','POST'].includes(request.method))reject('Method not allowed.',405);
      const b=request.method==='GET'?{op:'view'}:await body(request);
      let arg=b.arg||{};
      if(!['view','policy','reduce','restore','approve','reject','candidate','promote','baseline'].includes(b.op))reject('Unsupported decision.');
      if(b.op==='policy' && (!['enabled','automatic'].every(k=>typeof arg[k]==='boolean') ||
          !['lo','hi','cadence','cooldown'].every(k=>Number.isInteger(arg[k]))))reject('Check policy values.');
      if(b.op==='candidate'){
        if(!modelValid(arg) || arg.serverId!==id || arg.threshold!==0.8)reject('Candidate needs matching server, valid coefficients and at least 80% event precision and recall in validation and test.');
        const seen=new Set<string>();
        // [Sync] Validate split metrics and reject reused launch identifiers.
        const summary=(r:any)=>{
          if(!r || !Array.isArray(r.launches) || !r.launches.length || r.launches.length!==r.sessions || r.launches.length>500)reject('Missing launch identifiers.');
          for(const launch of r.launches){if(typeof launch!=='string'||!uuid.test(launch)||seen.has(launch.toLowerCase()))reject('Splits must use distinct launches.');seen.add(launch.toLowerCase());}
          const metrics=reviewMetrics(r);
          if (!metrics) reject('Invalid model report.');
          const baselines:Record<string,unknown>={};
          if (r.baselines!==undefined) for (const name of ['trend','currentCondition']) {
            const baseline=reviewMetrics(r.baselines?.[name]);
            if (!baseline || ['sessions','windows','events','positives','normalHours'].some(key=>baseline[key]!==metrics[key])) {
              reject('Baseline evaluations must cover the same held-out observations.');
            }
            baselines[name]=baseline;
          }
          return {...metrics,launches:r.launches.map((id:string)=>id.toLowerCase()),baselines};
        };
        const {schema,dataset,weights,center,scale,bias}=arg;
        arg={schema,dataset,weights,center,scale,bias,training:summary(arg.training),validation:summary(arg.validation),test:summary(arg.test),
          version:'logistic-'+await hash(JSON.stringify(arg))};
      }
      const result=await admin.rpc('igso_control_step',{target:id,actor_id:userId,credential:null,op:b.op,arg});
      if(result.error)reject('Control was not saved. Check the active world, policy bounds, override, cooldown and pending decisions.',409);
      return reply(result.data,200,origin);
    }
    const monitor = path.match(/^\/servers\/([a-f0-9-]{36})\/monitor$/);
    if (monitor && request.method==='GET') {
      const s=checked(await userClient.from('igso_servers').select(serverFields).eq('id',monitor[1]).eq('owner_id',userId).maybeSingle());
      if (!s) reject('Server not found.',404);
      // Pass the verified account through to the private map reader.
      return reply(await monitorView(admin,s,userId,new URL(request.url).searchParams.get('reports')==='1'),200,origin);
    }
    const access = await invitationRoutes(request,path,identity.data.user,origin,userClient);
    if (access) return access;
    if (path === '/audit/clear' && request.method === 'POST') {
      const { throughId } = await body(request);
      if (typeof throughId !== 'string' || !/^[1-9]\d{0,18}$/.test(throughId) || BigInt(throughId) > 9223372036854775807n) {
        reject('Choose a valid audit entry.');
      }
      // Clear only through the last entry the user saw. Later actions stay visible.
      const saved = checked(await admin.rpc('igso_clear_audit_view', { target_owner: userId, last_entry: throughId }));
      if (!saved) reject('The audit history changed. Refresh the workspace and try again.', 409);
      return reply({ throughId }, 200, origin);
    }
    if (path === '/servers' && request.method === 'POST') {
      const input = await body(request);
      checkMinecraftVersion(input.minecraftVersion);
      checkLoader(input.loader);
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if (name.length < 2 || name.length > 60) reject('Use a name between 2 and 60 characters.');
      const existing = await userClient.from('igso_servers').select('id', { count: 'exact', head: true });
      if (existing.error) reject('Could not verify server limit.', 500);
      if ((existing.count || 0) >= 10) reject('Limit of ten server connections reached.');
      const key = newKey();
      const server = checked(await admin.from('igso_servers').insert({ owner_id: userId, name, loader:input.loader, minecraft_version: input.minecraftVersion, agent_key_hash: await hash(key) }).select(serverFields).single());
      await recordAudit(userId, 'Server registered', name);
      return reply({ server: presentServer(server), agentKey: key }, 201, origin);
    }
    const trainingRoute = path.match(/^\/servers\/([a-f0-9-]{36})\/(incidents|training)$/);
    if (trainingRoute) {
      const server = checked(await userClient.from('igso_servers').select('id,name').eq('id',trainingRoute[1]).maybeSingle());
      if (!server) reject('Server not found.',404);
      if (trainingRoute[2] === 'incidents' && request.method === 'POST') {
        const input = await body(request), time = Date.parse(input.occurredAt);
        if (!['crash','severe_lag'].includes(input.kind) || !Number.isFinite(time) || time > Date.now() || time < Date.now()-30*86400000) reject('Choose a real incident time within the last 30 days.');
        checked(await admin.from('igso_incidents').insert({server_id:server.id,kind:input.kind,occurred_at:new Date(time).toISOString()}));
        await recordAudit(userId,'Incident labeled',server.name + ': ' + input.kind);
        return reply({saved:true},201,origin);
      }
      if (trainingRoute[2] === 'training' && request.method === 'GET') {
        const rows=[];
        // Paginate because PostgREST caps each response at 1,000 rows.
        for (let offset=0; offset<10000; offset+=1000) {
          const page=checked(await userClient.from('igso_telemetry').select('payload').eq('server_id',server.id).order('recorded_at',{ascending:false}).range(offset,offset+999));
          rows.push(...page); if(page.length<1000)break;
        }
        const events=checked(await userClient.from('igso_incidents').select('occurred_at,kind').eq('server_id',server.id).order('occurred_at').limit(1000));
        return reply({schemaVersion:1,serverId:server.id,samples:rows.reverse().map((row:any)=>row.payload),incidents:events,coverageWarning:'Latest 10000 samples only. Unlabeled intervals are not proof of healthy operation.'},200,origin);
      }
      reject('Method not allowed.',405);
    }
    const match = path.match(/^\/servers\/([a-f0-9-]{36})(\/key)?$/);
    if (match && ['PATCH', 'POST', 'DELETE'].includes(request.method)) {
      // This lookup is constrained by both the JWT and database RLS.
      const server = checked(await userClient.from('igso_servers').select(serverFields).eq('id', match[1]).maybeSingle());
      if (!server) reject('Server not found.', 404);
      if (!match[2] && request.method === 'DELETE') {
        const input = await body(request);
        if (input.confirmName !== server.name) reject('Type the exact server name to confirm deletion.');
        checked(await admin.from('igso_servers').delete().eq('id',server.id).eq('owner_id',userId));
        await recordAudit(userId,'Server deleted',server.name);
        return reply({deleted:true},200,origin);
      }
      if (match[2] && request.method === 'POST') {
        const key = newKey();
        checked(await admin.from('igso_servers').update({ agent_key_hash: await hash(key), last_seen: null }).eq('id', server.id).eq('owner_id', userId));
        await recordAudit(userId, 'Agent key rotated', server.name);
        return reply({ server: presentServer({ ...server, last_seen: null }), agentKey: key }, 200, origin);
      }
      if (match[2] || request.method !== 'PATCH') reject('Method not allowed.', 405);
      const input = await body(request);
      checkMinecraftVersion(input.minecraftVersion);
      if (input.loader !== undefined) checkLoader(input.loader);
      const name = input.name === undefined ? server.name : input.name;
      const threshold = input.threshold === undefined ? server.threshold : input.threshold;
      const override = input.manualOverride === undefined ? server.manual_override : input.manualOverride;
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60 || !Number.isInteger(threshold) || threshold < 50 || threshold > 99 || typeof override !== 'boolean') reject('Invalid server policy.');
      // Update only supplied fields so a concurrent override cannot undo a version change.
      const changes: Record<string, unknown> = {};
      if (input.riskEmail !== undefined) {
        if (typeof input.riskEmail!=='boolean') reject('Invalid email preference.');
        changes.risk_email=input.riskEmail;
      }
      if (input.loader !== undefined) changes.loader = input.loader;
      if (input.name !== undefined) changes.name = name.trim();
      if (input.threshold !== undefined) changes.threshold = threshold;
      if (input.manualOverride !== undefined) changes.manual_override = override;
      if (input.minecraftVersion !== undefined) changes.minecraft_version = input.minecraftVersion;
      if (!Object.keys(changes).length) reject('Choose a policy setting to update.');
      checked(await userClient.from('igso_servers').update(changes).eq('id', server.id));
      const changedVersion = input.minecraftVersion && input.minecraftVersion !== server.minecraft_version;
      await recordAudit(userId, changedVersion ? 'Minecraft version changed' : 'Policy updated',
        changedVersion ? name.trim() + ' · ' + input.minecraftVersion : name.trim());
      return reply({ saved: true }, 200, origin);
    }
    if (path === '/dashboard' && request.method === 'GET') {
      const servers = checked(await userClient.from('igso_servers').select(serverFields).eq('owner_id',userId).order('created_at'));
      const id = new URL(request.url).searchParams.get('server') || servers[0]?.id;
      if (id && !servers.some((server: any) => server.id === id)) reject('Server not found.', 404);
      const oldest = new Date(Date.now() - 30 * 86400000).toISOString();
      const rows = id ? checked(await userClient.from('igso_telemetry').select('payload').eq('server_id', id).gte('recorded_at', oldest).order('recorded_at', { ascending: false }).limit(300)) : [];
      const auditStart = new Date(Date.now() - 90 * 86400000).toISOString();
      const [logResult, viewResult] = await Promise.all([
        userClient.from('igso_audit').select('id::text,recorded_at,action,detail')
          .eq('owner_id', userId).gte('recorded_at', auditStart).order('id', { ascending: false }).limit(100),
        admin.from('igso_audit_views').select('through_id::text').eq('owner_id', userId).maybeSingle(),
      ]);
      const throughId = BigInt(checked(viewResult)?.through_id || 0);
      const audit = checked(logResult).map((row: any) => ({
        id: row.id, timestamp: row.recorded_at, action: row.action, detail: row.detail,
        cleared: BigInt(row.id) <= throughId,
      }));
      // Only the signed-in owner's selected server supplies this forecast window.
      const ownedServers = servers.map(presentServer);
      const telemetry = rows.reverse().map((row: any) => row.payload);
      // Look up the selection in this account's owned servers before reading private data.
      const selected = servers.find((server:any) => server.id === id);
      // Forecasts are calculated on ingestion. An empty workspace has no forecast to read.
      const monitoring = selected ? await monitorView(admin, selected, userId, true) : {prediction:{state:'offline'}};
      // Return the saved forecast with the same map that the live polling route uses.
      return reply({ controlVersion:1, servers: ownedServers, telemetry, ...monitoring, audit }, 200, origin);
    }
    reject('Endpoint not found.', 404);
  } catch (error) {
    // Never log passwords, tokens, payloads, SQL errors or email addresses.
    const status = error instanceof Error && 'status' in error ? Number(error.status) : 500;
    return reply({ error: status < 500 && error instanceof Error ? error.message : 'The service could not complete this request.' }, status, origin);
  }
});

// ★ Core | Authenticate requests, validate readings and serve owner and observer routes.
