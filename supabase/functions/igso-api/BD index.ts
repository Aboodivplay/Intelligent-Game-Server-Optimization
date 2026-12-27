import { sharedHistoryExport } from './BD shared-history.js';  // Imports sharedHistoryExport() to retrieve shared server history.
import { hasHeartbeat } from './BD heartbeat.js';  // Imports hasHeartbeat() to check whether a server is online.
// Imports modelValid() and reviewMetrics() to validate machine learning models and evaluation metrics.
import { modelValid, reviewMetrics } from './BD slowdown.js';
// Imports saveReading(), recordCrash() and monitorView() for server monitoring.
import { saveReading, recordCrash, monitorView } from './BD monitoring.ts';
import { worldPairing } from './BD world-pairing.ts';  // Imports worldPairing() to connect Minecraft worlds to IGSO.
import { minecraftVersions, minecraftLoaders } from './BD minecraft-versions.js';  // Imports supported Minecraft versions and loaders.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';  // Imports createClient() from the Supabase library, version 2.118.0.

// Database admin credentials are injected by Supabase, never sent to GitHub.
const projectUrl = Deno.env.get('SUPABASE_URL')!;  // Retrieves the Supabase project URL from environment variables.
const publicKey = Deno.env.get('SUPABASE_ANON_KEY')!;  // Retrieves the public anonymous API key.
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;  // Retrieves the private service-role key.
// Creates an administrative Supabase client with session persistence and automatic token refresh disabled.
const admin = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const allowedOrigin = 'https://aboodivplay.github.io';  // Defines the allowed website origin for browser requests.
// Keep owner_id for the private monitor check. presentServer selects the public dashboard fields.
// Defines the database columns that are retrieved when accessing server information.
const serverFields = 'id,owner_id,name,threshold,manual_override,last_seen,minecraft_version,loader,sample_interval,risk_email';

// [Sync] Build a JSON response with the requested HTTP status and origin headers.
function reply(data: unknown, status = 200, origin = '') {
  return new Response(JSON.stringify(data), { status, headers: {  // Converts the data to JSON and creates an HTTP response.
    'Content-Type': 'application/json',  // Identifies the response content type as JSON.
    'Cache-Control': 'no-store',  // Prevents the response from being cached.
    'Pragma': 'no-cache',  // Adds a legacy no-cache instruction.
    'Referrer-Policy': 'no-referrer',  // Prevents referrer information from being sent.
    'X-Content-Type-Options': 'nosniff',  // Prevents browsers from guessing the content type.
    'Vary': 'Origin',  // Indicates that the response may vary by request origin.
    ...(origin === allowedOrigin ? {  // Checks whether the origin matches the allowed website.
      'Access-Control-Allow-Origin': allowedOrigin,  // Adds permission for the allowed website to access the response.
      'Access-Control-Allow-Headers': 'authorization,apikey,content-type',  // Defines which HTTP request headers are allowed.
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',  // Defines which HTTP request methods are allowed.
    } : {}),  // Adds an empty object instead of CORS headers when the origin does not match.
  } });  // Closes and returns the HTTP response.
}  // Ends the function.

// [Sync] Stop request processing with an error and the intended HTTP status.
function reject(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });  // Creates and throws an error containing the message and HTTP status.
}  // Ends the function.

// [Async] Read the request body and parse its JSON.
async function body(request: Request) {
  // Rejects the request if its content type is not JSON.
  if (!request.headers.get('content-type')?.startsWith('application/json')) reject('JSON is required.', 415);
  const reader = request.body?.getReader();  // Creates a reader for the request body.
  if (!reader) return {};  // Returns an empty object if no body reader exists.
  const decoder = new TextDecoder();  // Creates a decoder to convert binary data into text.
  let text = '';  // Creates an empty string to store the incoming text.
  let size = 0;  // Creates a variable to count incoming bytes.
  while (true) {  // Starts a continuous loop to read the request.
    const chunk = await reader.read();  // Waits for the next chunk of data.
    if (chunk.done) break;  // Stops the loop when all data has been received.
    size += chunk.value.byteLength;  // Adds the number of received bytes to the total size.
    if (size > 131072) { await reader.cancel(); reject('Request too large.', 413); }  // Cancels and rejects requests larger than 128 KiB.
    text += decoder.decode(chunk.value, { stream: true });  // Decodes the received chunk and adds it to the text variable.
  }  // Ends the loop.
  text += decoder.decode();  // Completes the decoding of any remaining bytes.
  try {  // Starts a try block.
    const parsed = JSON.parse(text);  // Converts the text into a JavaScript value using JSON.parse().
    // Rejects null values, arrays and non-object values.
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) reject('Invalid JSON.');
    return parsed;  // Returns the validated JSON object.
  } catch { reject('Invalid JSON.'); }  // Catches invalid JSON errors and rejects the request.
}  // Ends the function.

// [Async] Compute the SHA-256 digest of the supplied credential value.
async function hash(value: string) {
  // Converts the string into bytes and calculates its SHA-256 hash.
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  // Converts the hash bytes into a 64-character hexadecimal string.
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}  // Ends the function.

// [Sync] Generate a random connector credential.
function newKey() {
  // Generates 32 cryptographically secure random bytes and converts them into a 64-character hexadecimal string.
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}  // Ends the function.

// [Sync] Return the database result or stop on a storage error.
function checked(result: { error: unknown; data: any }) {
  if (result.error) reject('The request could not be completed.', 500);  // Throws an error if the database operation failed.
  return result.data;  // Returns the database result's data.
}  // Ends the function.

// Older clients omit the target. Their saved connections can pick a release later.
// [Sync] Reject unsupported Minecraft releases.
function checkMinecraftVersion(version: unknown) {
  // Checks whether a supplied version is a string and exists in the supported versions list.
  if (version !== undefined && (typeof version !== 'string' || !minecraftVersions.includes(version))) {
    reject('Choose a listed Minecraft Java release from 1.20.1 through 26.3.');  // Rejects an unsupported version.
  }  // Ends the condition.
}  // Ends the function.

// [Sync] Select the dashboard fields and calculate the connection status.
function presentServer(server: any) {
  return {  // Starts creating the object that will be returned to the dashboard.
    // Includes the server ID, name, threshold, Minecraft version, loader and sampling interval.
    id: server.id, name: server.name, threshold: server.threshold, minecraftVersion: server.minecraft_version, loader: server.loader, intervalSeconds: server.sample_interval,
    // Includes email preference, manual override and last heartbeat timestamp.
    riskEmail:server.risk_email, manualOverride: server.manual_override, lastSeen: server.last_seen,
    // Calls hasHeartbeat() to determine whether the server is online, using 10 seconds as a fallback interval.
    online: hasHeartbeat(server.last_seen, server.sample_interval || 10),
  };  // Closes the returned object.
}  // Ends the function.

// [Async] Save an account activity entry for the owner.
async function recordAudit(owner: string, action: string, detail: string) {
  // Inserts the information into the igso_audit table and checks for database errors.
  checked(await admin.from('igso_audit').insert({ owner_id: owner, action, detail }));
}  // Ends the function.

// [Sync] Check the types and ranges of the submitted performance metrics.
function validateSample(sample: any) {
  // Loops through CPU, memory, TPS, entity count and player count with their maximum allowed values.
  for (const [key, maximum] of Object.entries({ cpu: 100, memory: 100, tps: 20, entities: 10000000, players: 1000000 })) {
    if(key==='cpu' && sample.cpu===null)continue;  // Skips CPU validation if CPU usage is null.
    // Rejects values that are non-numeric, negative or above their maximum limit.
    if (!Number.isFinite(sample[key]) || sample[key] < 0 || sample[key] > maximum) reject('Invalid telemetry.');
  }  // Ends the loop.
  // Ensures player and entity counts are whole numbers.
  if (!Number.isInteger(sample.entities) || !Number.isInteger(sample.players)) reject('Invalid entity or player count.');
  // Validates optional used-memory and maximum-memory measurements.
  for (const key of ['memoryUsedMb', 'memoryMaxMb']) if (sample[key] !== undefined && (!Number.isFinite(sample[key]) || sample[key] < 0 || sample[key] > 1000000000)) reject('Invalid memory reading.');
  if (sample.minecraftVersion !== undefined &&  // Checks whether the sample includes a Minecraft version.
      // Validates the Minecraft version's format using a regular expression.
      (typeof sample.minecraftVersion !== 'string' || !/^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(sample.minecraftVersion))) {
    reject('Invalid reported Minecraft version.');  // Rejects incorrectly formatted versions.
  }  // Ends the condition.
  // Ensures the optional platform is a string no longer than 120 characters.
  if (sample.platform !== undefined && (typeof sample.platform !== 'string' || sample.platform.length > 120)) reject('Invalid platform.');
}  // Ends the function.

const shareScopes = ['overview', 'history', 'players'];  // Defines three shareable sections: overview, history and players.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;  // Defines a regular expression to validate UUID-shaped identifiers.

// [Sync] Validate the sections an owner grants to an observer.
function selectedScopes(value: unknown) {
  // Checks that the permissions are an array containing one to three supported sections.
  if (!Array.isArray(value) || !value.length || value.length > 3 || value.some(s => !shareScopes.includes(s))) {
    reject('Choose at least one valid dashboard section.');  // Rejects invalid permissions.
  }  // Ends the condition.
  return [...new Set(value)];  // Removes duplicate permissions using Set and returns an array.
}  // Ends the function.

// [Sync] Reject loader names outside the supported list.
function checkLoader(loader: unknown) {
  // Rejects loaders that are not strings or are outside the supported list.
  if (typeof loader !== 'string' || !minecraftLoaders.includes(loader)) reject('Choose Forge or Fabric as the server software.');
}  // Ends the function.

// The database stores the code hash. Only the original invitation response contains the code.
// [Async] Handle invitations and restrict shared reads to the granted sections.
async function invitationRoutes(request: Request, path: string, user: any, origin: string, userClient: typeof admin) {
  if (path === '/shared' && request.method === 'GET') {  // Checks for a GET request to /shared.
    // Retrieves invitations assigned to the authenticated user, including server names.
    const rows = checked(await admin.from('igso_invitations').select('server_id,igso_servers(name)').eq('member_id', user.id));
    // Returns the shared server IDs and names.
    return reply({ servers: rows.map((r: any) => ({ id: r.server_id, name: r.igso_servers.name })) }, 200, origin);
  }  // Ends the condition.
  const exportPath = path.match(/^\/shared\/([0-9a-f-]{36})\/records$/i);  // Checks whether the endpoint matches /shared/SERVER-ID/records.
  if (exportPath) {  // Continues if the endpoint matches.
    if (request.method !== 'GET') reject('Method not allowed.',405);  // Rejects request methods other than GET.
    const params = new URL(request.url).searchParams;  // Retrieves the request's URL parameters.
    const hours = Number(params.get('hours'));  // Converts the requested number of hours into a number.
    // Validates the server UUID and requested JSON or CSV format.
    if (!uuid.test(exportPath[1]) || !['json','csv'].includes(params.get('format') || '') ||
        ![1,24,168,720].includes(hours)) reject('Choose a supported time range and file format.');  // Accepts only 1, 24, 168 or 720 hours.
    const result = await sharedHistoryExport(admin,user.id,exportPath[1],hours);  // Calls sharedHistoryExport() to retrieve the requested history.
    if (!result) reject('History access for this server is unavailable.',404);  // Rejects the request if history access is unavailable.
    return reply(result,200,origin);  // Returns the historical data as a JSON response.
  }  // Ends the condition.
  if (path.startsWith('/shared/') && request.method === 'GET') {  // Checks for a GET request beginning with /shared/.
    const target = path.slice('/shared/'.length);  // Extracts the target server ID from the endpoint.
    if (!uuid.test(target)) reject('Shared server not found.',404);  // Validates the server UUID.
    // Calls the igso_observer_view database function to retrieve the permitted view.
    const view = checked(await admin.rpc('igso_observer_view', { member: user.id, target }));
    if (!view) reject('Access to this server is unavailable.',404);  // Rejects the request if access is unavailable.
    return reply(view,200,origin);  // Returns the shared dashboard information.
  }  // Ends the condition.
  if (path === '/invitations/redeem' && request.method === 'POST') {  // Checks for a POST request to /invitations/redeem.
    const { code } = await body(request);  // Extract code from the returned data.
    // Requires the invited user's email to be verified.
    if (!user.email_confirmed_at || !user.email) reject('Verify your account email first.',403);
    // Removes surrounding spaces and hyphens and converts the code to lowercase.
    const clean = typeof code === 'string' ? code.trim().toLowerCase().replaceAll('-','') : '';
    // Ensures the code contains exactly 32 hexadecimal characters.
    if (!/^[0-9a-f]{32}$/.test(clean)) reject('This invitation is invalid or unavailable.',400);
    // All conditions are part of one update, so concurrent claims cannot reuse the code.
    // Begins updating the invitation with the user's ID and sets the stored code hash to null.
    const row = checked(await admin.from('igso_invitations').update({ member_id: user.id, code_hash:null })
      // Requires the code hash and recipient email to match and the invitation to be unused.
      .eq('code_hash',await hash(clean)).eq('recipient_email',user.email.toLowerCase()).is('member_id',null)
      // Ensures the invitation has not expired and retrieves its server ID.
      .gt('expires_at',new Date().toISOString()).select('server_id').maybeSingle());
    if (!row) reject('This invitation is invalid or unavailable.',400);  // Rejects the request if no matching invitation was found.
    return reply({serverId:row.server_id},200,origin);  // Returns the invited server's ID.
  }  // Ends the condition.
  const match = path.match(/^\/servers\/([^/]+)\/invitations(?:\/([^/]+))?$/);  // Matches server invitation-management endpoints.
  if (!match) return null;  // Returns null if the endpoint does not match.
  const [, serverId, inviteId] = match;  // Extract , serverId, inviteId from the returned data.
  if (!uuid.test(serverId) || (inviteId && !uuid.test(inviteId))) reject('Invitation not found.',404);  // Validates both identifiers.
  // Checks whether the authenticated user owns the server.
  const owned = checked(await userClient.from('igso_servers').select('id').eq('id',serverId).eq('owner_id',user.id).maybeSingle());
  if (!owned) reject('Server not found.',404);  // Rejects the request if ownership cannot be verified.
  // [Sync] Create a query builder for the invitation table.
  const invites = () => admin.from('igso_invitations');
  if (!inviteId && request.method === 'GET') {  // Checks for a GET request without a specific invitation ID.
    // Retrieves the server's invitations, permissions, emails and expiry dates.
    const rows = checked(await invites().select('id,recipient_email,scopes,expires_at,member_id').eq('server_id',serverId).order('recipient_email'));
    // Returns the invitations and whether each one has been redeemed.
    return reply({invitations: rows.map((r:any) => ({ id:r.id, email:r.recipient_email, scopes:r.scopes, expiresAt:r.expires_at, active:!!r.member_id }))},200,origin);
  }  // Ends the condition.
  if (!inviteId && request.method === 'POST') {  // Checks for a POST request without an invitation ID.
    const input = await body(request);  // Reads the submitted invitation data.
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';  // Retrieves and normalizes the recipient's email.
    // Validates the email format and length and prevents self-invitations.
    if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email===user.email?.toLowerCase()) reject('Enter the player’s account email.');
    const scopes = selectedScopes(input.scopes);  // Validates the selected permissions.
    const code = newKey().slice(0,32);  // Generates a 32-character invitation code.
    // Saves the invitation with its hashed code in the database.
    const result = await invites().insert({server_id:serverId, recipient_email:email, scopes, code_hash:await hash(code)});
    // Rejects duplicate invitations when PostgreSQL returns error 23505.
    if (result.error?.code==='23505') reject('This player already has an invitation. Edit or revoke their access first.',409);
    checked(result);  // Checks whether the database insertion succeeded.
    return reply({code:code.match(/.{8}/g)!.join('-')},201,origin);  // Returns the original invitation code in groups of eight characters.
  }  // Ends the condition.
  if (inviteId && (request.method==='PATCH' || request.method==='DELETE')) {  // Checks for a PATCH or DELETE request containing an invitation ID.
    // Creates a delete query or a query to update the invitation's permissions.
    const query = request.method==='DELETE' ? invites().delete() : invites().update({scopes:selectedScopes((await body(request)).scopes)});
    // Executes the query for the specified server and invitation.
    const row = checked(await query.eq('server_id',serverId).eq('id',inviteId).select('id').maybeSingle());
    if (!row) reject('Invitation not found.',404);  // Rejects the request if the invitation was not found.
    return reply({saved:true},200,origin);  // Returns confirmation that the operation succeeded.
  }  // Ends the condition.
  reject('Method not allowed.',405);  // Rejects unsupported HTTP methods.
}  // Ends the function.

// [Async] Validate and deduplicate a reading before scoring and checking for a control permit.
async function modSample(sample:any, server:any, credential:string, origin:string) {
  validateSample(sample);  // Calls validateSample() to validate the performance measurements.
  // Converts the timestamp into milliseconds or assigns NaN if it is not a string.
  const time = typeof sample.timestamp==='string' ? Date.parse(sample.timestamp) : NaN;
  // Validates the sample UUID and timestamp. Allows five seconds of future clock difference and readings up to 30 days old.
  if (!uuid.test(sample.sampleId) || !Number.isFinite(time) || time > Date.now()+5000 || time < Date.now()-30*86400000 ||
      // Ensures the sampling interval is a whole number between one and five seconds.
      !Number.isInteger(sample.intervalSeconds) || sample.intervalSeconds<1 || sample.intervalSeconds>5 ||
      // Validates MSPT and requires the reported Minecraft version.
      (sample.mspt!==null && !Number.isFinite(sample.mspt)) || sample.mspt<0 || sample.mspt>1000000 || !sample.minecraftVersion) reject('Invalid mod sample or timestamp.');
  // Extract cpu,memory,tps,entities,players,mspt,memoryUsedMb,memoryMaxMb,minecraftVersion,platform,sampleId,intervalSeconds from the returned data.
  const {cpu,memory,tps,entities,players,mspt,memoryUsedMb,memoryMaxMb,minecraftVersion,platform,sampleId,intervalSeconds} = sample;
  const timestamp = new Date(time).toISOString();  // Converts the timestamp into ISO date format.
  // Older connectors omit the launch ID. Never invent one from timestamps or a server ID.
  // Validates the world session UUID if supplied.
  if (sample.worldSession != null && (typeof sample.worldSession !== 'string' || !uuid.test(sample.worldSession))) {
    reject('Invalid world launch ID.');  // Rejects an invalid world session ID.
  }  // Ends the condition.
  const worldSession = sample.worldSession?.toLowerCase();  // Converts the world session ID to lowercase if available.
  // Checks whether distance control is supported by requiring a world session, Forge 1.20.1 and an integer distance between 2 and 32.
  const capable=worldSession && platform==='Forge' && minecraftVersion==='1.20.1' && Number.isInteger(sample.distance) && sample.distance>=2 && sample.distance<=32;
  // Creates control information containing the distance and verification status if supported.
  const control=capable?{distance:sample.distance,verified:sample.verified===true,
    // Validates the control receipt and its status: applied, refused or unknown. Otherwise, uses an empty control object when control is unsupported.
    receipt:typeof sample.receipt==='string' && /^[1-9]\d{0,17},(applied|refused|unknown),\d{1,2}$/.test(sample.receipt)?sample.receipt:undefined}:{};
  // Combines the control information and measurements into one reading object.
  const reading = {...control,worldSession,cpu,memory,tps,entities,players,mspt,memoryUsedMb,memoryMaxMb,minecraftVersion,platform,sampleId,intervalSeconds,timestamp};
  // Calls the igso_deliver_sample database function to submit the telemetry reading.
  const result = checked(await admin.rpc('igso_deliver_sample',{target:server.id,credential,sample:sampleId,observed:timestamp,seconds:intervalSeconds,reading}));
  // Rejects unauthorized agent credentials or an incompatible loader.
  if (result==='unauthorized') reject('Invalid agent credentials or loader.',401);
  let observed=reading;  // Creates a variable containing the incoming reading.
  // Retries must use the original stored payload if the first request stopped during scoring.
  if(result==='duplicate'){  // Checks whether the sample has already been received.
    // Retrieves the original stored telemetry payload using the server ID and sample ID.
    const original=checked(await admin.from('igso_telemetry').select('payload').eq('server_id',server.id).eq('sample_id',sampleId).single());
    observed=original.payload;  // Replaces the incoming reading with the original saved payload.
  }  // Ends the duplicate-handling condition.
  // Calls saveReading() to process the telemetry and player map. Duplicate samples do not resend the map.
  await saveReading(admin,server,observed,result==='duplicate'?null:sample.playerMap);
  // Creates a response with status 200 for duplicate samples or 201 for new samples.
  const response=reply({received:true,duplicate:result==='duplicate'},result==='duplicate'?200:201,origin);
  // Calls igso_control_step to retrieve or evaluate optimization control information.
  const delivery=checked(await admin.rpc('igso_control_step',{target:server.id,actor_id:null,credential,op:'sample',arg:{sample:sampleId}}));
  // Adds the requested sampling interval to the X-IGSO-Interval response header if available.
  if(delivery.cadence)response.headers.set('X-IGSO-Interval',String(delivery.cadence));
  // Adds a distance-control ticket to the X-IGSO-Distance response header if available.
  if(delivery.ticket)response.headers.set('X-IGSO-Distance',delivery.ticket);
  return response;  // Returns the completed HTTP response.
}  // Ends the function.

// [Async] Route each HTTP request and check the credentials required by that route.
Deno.serve(async request => {
  const origin = request.headers.get('origin') || '';  // Retrieves the request origin or uses an empty string.
  try {  // Starts a try block for error handling.
    if (origin && origin !== allowedOrigin) reject('Origin not allowed.', 403);  // Rejects nonempty origins that do not match the allowed website.
    if (request.method === 'OPTIONS') return reply({}, 200, origin);  // Responds to browser CORS preflight requests.
    const path = new URL(request.url).pathname.split('/igso-api')[1] || '/';  // Extracts the endpoint path from the URL after /igso-api.
    // Retrieves the authorization token and removes its Bearer prefix.
    const token = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
    // [Returns a Promise] Return the world pairing request for the current caller.
    const pairing = (actor: string | null) => worldPairing(request,path,token,actor,{
      // Passes database access and validation helper functions to the pairing module.
      admin, body, hash, checked, reject, checkLoader, checkMinecraftVersion,
      // Passes a response helper that automatically includes the request origin.
      reply: (data: unknown, status: number) => reply(data,status,origin),
    });  // Completes the world-pairing helper.
    // Handles POST requests to finish world pairing before dashboard authentication.
    if (path === '/pairings/finish' && request.method === 'POST') return (await pairing(null))!;
    if (path === '/telemetry' && request.method === 'POST') {  // Checks for a POST request to /telemetry.
      // A distinct server key permits ingestion only, never dashboard access.
      // Ensures the agent key contains exactly 64 lowercase hexadecimal characters.
      if (!/^[a-f0-9]{64}$/.test(token)) reject('Invalid agent credentials.', 401);
      const sample = await body(request);  // Reads the telemetry request body.
      const credential = await hash(token);  // Calculates the SHA-256 hash of the supplied agent key.
      // Retrieves a server whose ID and stored agent-key hash match the request.
      const server = checked(await admin.from('igso_servers').select('id,loader,minecraft_version,threshold,owner_id').eq('id', String(sample.serverId || '')).eq('agent_key_hash', credential).maybeSingle());
      if (!server) reject('Invalid agent credentials.', 401);  // Rejects the request if the server credentials are invalid.
      // If the event is server-crash, calls recordCrash() and returns confirmation.
      if (sample.event === 'server-crash') { await recordCrash(admin,server,sample); return reply({received:true},201,origin); }
      // Checks that the database loader is supported and matches the platform reported by the mod.
      if (!minecraftLoaders.includes(server.loader) || sample.platform !== server.loader) {
        reject('Choose the matching Forge or Fabric loader in Settings.', 409);  // Rejects Forge or Fabric configuration mismatches.
      }  // Ends the loader-check condition.
      return await modSample(sample, server, credential, origin);  // Calls modSample() to process normal telemetry.
    }  // Ends the telemetry endpoint.
    // Verify JWTs with Auth, rather than trusting a decoded client-side claim.
    const userClient = createClient(projectUrl, publicKey, {  // Creates a Supabase database client using the public API key.
      global: { headers: { Authorization: 'Bearer ' + token } },  // Adds the user's authorization token to the database client's headers.
      auth: { persistSession: false, autoRefreshToken: false },  // Disables local session persistence and automatic token refresh.
    });  // Completes the database-client configuration.
    const identity = await userClient.auth.getUser(token);  // Calls Supabase Auth to verify the token and retrieve the authenticated user.
    if (identity.error || !identity.data.user) reject('Please log in to continue.', 401);  // Rejects the request if authentication fails.
    // Agent traffic has its own key. Every account route below requires a current workspace session.
    // Calls igso_workspace_session_ready to verify the security of the user's workspace session.
    const gate = await userClient.rpc('igso_workspace_session_ready');
    if (gate.error) reject('Could not verify session security.', 503);  // Returns a service error if session verification fails.
    if (gate.data !== true) {  // Checks whether the workspace security requirements are satisfied.
      // Returns an MFA-required response if further account verification is needed.
      return reply({ code: 'mfa_required', error: 'Sign in again and complete account verification.' }, 403, origin);
    }  // Ends the condition.
    const userId = identity.data.user.id;  // Stores the authenticated user's ID.
    if (path === '/pairings' || path.startsWith('/pairings/')) {  // Checks whether the request is for a pairing endpoint.
      const result = await pairing(userId);  // Calls the pairing helper using the authenticated user's ID.
      if (result) return result;  // Returns the pairing result if the request was handled.
    }  // Ends the pairing condition.
    const controlPath=path.match(/^\/servers\/([a-f0-9-]{36})\/(controls|records)$/);  // Matches server control or historical-record endpoints.
    if(controlPath) {  // Continues if the endpoint matches.
      const id=controlPath[1];  // Extracts the server ID from the endpoint.
      // Queries the database to confirm that the authenticated user owns the server.
      const owns=checked(await userClient.from('igso_servers').select('id').eq('id',id).eq('owner_id',userId).maybeSingle());
      if(!owns)reject('Server not found.',404);  // Rejects access if server ownership cannot be verified.
      if(controlPath[2]==='records'){  // Checks whether the requested endpoint is for records.
        if(request.method!=='GET')reject('Method not allowed.',405);  // Rejects request methods other than GET.
        const params=new URL(request.url).searchParams;  // Retrieves the request's URL parameters.
        const kind=params.get('kind')||'',days=Number(params.get('days'));  // Retrieves the requested record type and number of days.
        const choices:Record<string,string[]>={  // Creates an object mapping export types to database tables, timestamp columns and fields.
          // Defines the database fields required for telemetry exports.
          telemetry:['igso_telemetry','recorded_at','id,server_id,recorded_at,payload'],
          // Defines the database fields required for forecast exports.
          forecasts:['igso_telemetry','recorded_at','id,server_id,recorded_at,forecast'],
          // Defines the tables and timestamp columns for intervention actions and alerts.
          actions:['igso_interventions','created','*'],alerts:['igso_episodes','observed','*']
        };  // Closes the export configuration object.
        // Validates the record type and date range, permitting up to 90 days for actions and 30 days for other supported records.
        if(!Object.hasOwn(choices,kind) || !Number.isInteger(days) || days<1 || days>(kind==='actions'?90:30))reject('Invalid export range.');
        const [table,column,fields]=choices[kind];  // Extract table,column,fields from the returned data.
        const before=params.get('before');  // Retrieves the optional pagination cursor named before.
        // Checks that the pagination cursor has a valid decimal ID format.
        if(before && !/^[1-9]\d{0,17}$/.test(before))reject('Invalid export position.');
        // Builds a query restricted to the selected server and date range, sorted by descending ID and limited to 501 records.
        let query=admin.from(table).select(fields).eq('server_id',id).gte(column,new Date(Date.now()-days*86400000).toISOString()).order('id',{ascending:false}).limit(501);
        if(before)query=query.lt('id',before);  // Restricts the query to records with IDs smaller than the cursor, if provided.
        const rows=checked(await query);  // Executes the database query.
        // Returns up to 500 records and the next pagination cursor if additional records exist.
        return reply({rows:rows.slice(0,500),next:rows.length>500?rows[499].id:null},200,origin);
      }  // Ends the records condition.
      if(!['GET','POST'].includes(request.method))reject('Method not allowed.',405);  // Rejects methods other than GET and POST.
      // Uses the view operation for GET requests or reads the body for POST requests.
      const b=request.method==='GET'?{op:'view'}:await body(request);
      let arg=b.arg||{};  // Retrieves the operation arguments or uses an empty object.
      // Checks that the operation is one of the supported optimization operations.
      if(!['view','policy','reduce','restore','approve','reject','candidate','promote','baseline'].includes(b.op))reject('Unsupported decision.');
      // Requires enabled and automatic to be Boolean values for policy updates.
      if(b.op==='policy' && (!['enabled','automatic'].every(k=>typeof arg[k]==='boolean') ||
          // Requires low and high distance bounds, cadence and cooldown values to be integers.
          !['lo','hi','cadence','cooldown'].every(k=>Number.isInteger(arg[k]))))reject('Check policy values.');
      if(b.op==='candidate'){  // Checks whether the request is submitting a candidate machine learning model.
        // Validates the model, checks its server ID and requires a classification threshold of 0.8.
        if(!modelValid(arg) || arg.serverId!==id || arg.threshold!==0.8)reject('Candidate needs matching server, valid coefficients and at least 80% event precision and recall in validation and test.');
        const seen=new Set<string>();  // Creates a Set to track world launch IDs.
        // [Sync] Validate split metrics and reject reused launch identifiers.
        const summary=(r:any)=>{
          // Ensures launch IDs exist, match the reported session count and do not exceed 500 per report.
          if(!r || !Array.isArray(r.launches) || !r.launches.length || r.launches.length!==r.sessions || r.launches.length>500)reject('Missing launch identifiers.');
          // Validates each launch ID, rejects duplicate launches across dataset splits and stores each ID in the Set.
          for(const launch of r.launches){if(typeof launch!=='string'||!uuid.test(launch)||seen.has(launch.toLowerCase()))reject('Splits must use distinct launches.');seen.add(launch.toLowerCase());}
          const metrics=reviewMetrics(r);  // Calls reviewMetrics() to validate and normalize the model's evaluation metrics.
          if (!metrics) reject('Invalid model report.');  // Rejects invalid evaluation reports.
          const baselines:Record<string,unknown>={};  // Creates an empty object to store baseline metrics.
          // If baselines are provided, loops through the trend and current-condition baselines.
          if (r.baselines!==undefined) for (const name of ['trend','currentCondition']) {
            const baseline=reviewMetrics(r.baselines?.[name]);  // Validates each baseline's evaluation metrics.
            // Checks that baseline and candidate evaluations have matching observation counts.
            if (!baseline || ['sessions','windows','events','positives','normalHours'].some(key=>baseline[key]!==metrics[key])) {
              // Rejects baseline evaluations with inconsistent observations.
              reject('Baseline evaluations must cover the same held-out observations.');
            }  // Ends the validation condition.
            baselines[name]=baseline;  // Adds the validated baseline to the baselines object.
          }  // Ends the baseline loop.
          // Returns the validated metrics, lowercase launch IDs and baseline information.
          return {...metrics,launches:r.launches.map((id:string)=>id.toLowerCase()),baselines};
        };  // Ends the summary() function.
        const {schema,dataset,weights,center,scale,bias}=arg;  // Extract schema,dataset,weights,center,scale,bias from the returned data.
        // Creates a validated model object containing the training, validation and test reports.
        arg={schema,dataset,weights,center,scale,bias,training:summary(arg.training),validation:summary(arg.validation),test:summary(arg.test),
          // Generates a model version identifier by hashing the submitted model object and adding the logistic- prefix.
          version:'logistic-'+await hash(JSON.stringify(arg))};
      }  // Ends the candidate-model condition.
      // Calls igso_control_step with the selected server, authenticated user, operation and validated arguments.
      const result=await admin.rpc('igso_control_step',{target:id,actor_id:userId,credential:null,op:b.op,arg});
      // Rejects the request if the control operation fails.
      if(result.error)reject('Control was not saved. Check the active world, policy bounds, override, cooldown and pending decisions.',409);
      return reply(result.data,200,origin);  // Returns the database function's result.
    }  // Ends the optimization controls section.
    const monitor = path.match(/^\/servers\/([a-f0-9-]{36})\/monitor$/);  // Matches the /servers/SERVER-ID/monitor endpoint.
    if (monitor && request.method==='GET') {  // Checks that the endpoint matches and the method is GET.
      // Retrieves the selected server and verifies that it belongs to the authenticated owner.
      const s=checked(await userClient.from('igso_servers').select(serverFields).eq('id',monitor[1]).eq('owner_id',userId).maybeSingle());
      if (!s) reject('Server not found.',404);  // Rejects the request if the server was not found.
      // Pass the verified account through to the private map reader.
      // Calls monitorView() to retrieve monitoring data and optionally includes reports when reports=1.
      return reply(await monitorView(admin,s,userId,new URL(request.url).searchParams.get('reports')==='1'),200,origin);
    }  // Ends the monitoring condition.
    // Calls invitationRoutes() with the authenticated user's request information.
    const access = await invitationRoutes(request,path,identity.data.user,origin,userClient);
    if (access) return access;  // Returns the invitation response if that function handled the request.
    if (path === '/audit/clear' && request.method === 'POST') {  // Checks for a POST request to /audit/clear.
      const { throughId } = await body(request);  // Extract throughId from the returned data.
      // Validates its format and ensures it does not exceed the maximum signed 64-bit integer value.
      if (typeof throughId !== 'string' || !/^[1-9]\d{0,18}$/.test(throughId) || BigInt(throughId) > 9223372036854775807n) {
        reject('Choose a valid audit entry.');  // Rejects the request if the audit entry ID is invalid.
      }  // Ends the validation condition.
      // Clear only through the last entry the user saw. Later actions stay visible.
      // Calls igso_clear_audit_view to update the owner's audit clearing position.
      const saved = checked(await admin.rpc('igso_clear_audit_view', { target_owner: userId, last_entry: throughId }));
      // Rejects the request if the clearing operation fails.
      if (!saved) reject('The audit history changed. Refresh the workspace and try again.', 409);
      return reply({ throughId }, 200, origin);  // Returns the ID up to which audit entries were cleared.
    }  // Ends the audit-clearing endpoint.
    if (path === '/servers' && request.method === 'POST') {  // Checks for a POST request to /servers.
      const input = await body(request);  // Reads the new server's information.
      checkMinecraftVersion(input.minecraftVersion);  // Validates the Minecraft version.
      checkLoader(input.loader);  // Validates the Minecraft loader.
      const name = typeof input.name === 'string' ? input.name.trim() : '';  // Retrieves the server name and removes surrounding spaces.
      // Ensures the server name contains between 2 and 60 characters.
      if (name.length < 2 || name.length > 60) reject('Use a name between 2 and 60 characters.');
      // Counts the existing server records visible to the authenticated database client.
      const existing = await userClient.from('igso_servers').select('id', { count: 'exact', head: true });
      if (existing.error) reject('Could not verify server limit.', 500);  // Rejects registration if the server count cannot be verified.
      // Prevents registration if the number of server connections has reached ten.
      if ((existing.count || 0) >= 10) reject('Limit of ten server connections reached.');
      const key = newKey();  // Generates a new secret agent key.
      // Inserts the server, owner ID, loader, Minecraft version and hashed agent key into the database. Retrieves the created server record.
      const server = checked(await admin.from('igso_servers').insert({ owner_id: userId, name, loader:input.loader, minecraft_version: input.minecraftVersion, agent_key_hash: await hash(key) }).select(serverFields).single());
      await recordAudit(userId, 'Server registered', name);  // Records the server registration in the audit log.
      // Returns the new server's information and original agent key with status 201.
      return reply({ server: presentServer(server), agentKey: key }, 201, origin);
    }  // Ends the registration endpoint.
    const trainingRoute = path.match(/^\/servers\/([a-f0-9-]{36})\/(incidents|training)$/);  // Matches incident-labeling or training-data endpoints.
    if (trainingRoute) {  // Continues if either endpoint matches.
      // Retrieves the target server through the authenticated database client.
      const server = checked(await userClient.from('igso_servers').select('id,name').eq('id',trainingRoute[1]).maybeSingle());
      if (!server) reject('Server not found.',404);  // Rejects the request if the server is not accessible.
      if (trainingRoute[2] === 'incidents' && request.method === 'POST') {  // Checks for a POST request to the incidents endpoint.
        // Reads the incident information and converts its occurrence timestamp into milliseconds.
        const input = await body(request), time = Date.parse(input.occurredAt);
        // Accepts only crash or severe-lag incidents occurring within the last 30 days and not in the future.
        if (!['crash','severe_lag'].includes(input.kind) || !Number.isFinite(time) || time > Date.now() || time < Date.now()-30*86400000) reject('Choose a real incident time within the last 30 days.');
        // Stores the verified incident time and category under the selected server ID.
        checked(await admin.from('igso_incidents').insert({server_id:server.id,kind:input.kind,occurred_at:new Date(time).toISOString()}));
        await recordAudit(userId,'Incident labeled',server.name + ': ' + input.kind);  // Adds the incident label to the owner’s audit trail.
        return reply({saved:true},201,origin);  // Returns a saved confirmation and HTTP 201 for the new incident.
      }  // Ends the incident creation branch.
      if (trainingRoute[2] === 'training' && request.method === 'GET') {  // Handles a GET request for the server’s model dataset.
        const rows=[];  // Starts an empty list for the pages of telemetry.
        // Paginate because PostgREST caps each response at 1,000 rows.
        for (let offset=0; offset<10000; offset+=1000) {  // Requests 1,000 readings at a time, stopping at 10,000.
          // Retrieves the next page for this server in descending capture order.
          const page=checked(await userClient.from('igso_telemetry').select('payload').eq('server_id',server.id).order('recorded_at',{ascending:false}).range(offset,offset+999));
          rows.push(...page); if(page.length<1000)break;  // Appends the page and stops early when it contains fewer than 1,000 readings.
        }  // Ends pagination.
        // Reads the server’s incident times and categories in chronological order.
        const events=checked(await userClient.from('igso_incidents').select('occurred_at,kind').eq('server_id',server.id).order('occurred_at').limit(1000));
        // Returns the server ID, chronologically ordered samples, incidents and the dataset coverage warning.
        return reply({schemaVersion:1,serverId:server.id,samples:rows.reverse().map((row:any)=>row.payload),incidents:events,coverageWarning:'Latest 10000 samples only. Unlabeled intervals are not proof of healthy operation.'},200,origin);
      }  // Ends the dataset download branch.
      reject('Method not allowed.',405);  // Rejects unsupported methods on the incident and dataset routes with HTTP 405.
    }  // Ends the incident and dataset handler.
    const match = path.match(/^\/servers\/([a-f0-9-]{36})(\/key)?$/);  // Extracts the server ID and optional key rotation suffix from the URL.
    if (match && ['PATCH', 'POST', 'DELETE'].includes(request.method)) {  // Limits this block to supported changes to an existing server.
      // This lookup is constrained by both the JWT and database RLS.
      // Looks up the selected server using the account’s database session.
      const server = checked(await userClient.from('igso_servers').select(serverFields).eq('id', match[1]).maybeSingle());
      if (!server) reject('Server not found.', 404);  // Returns HTTP 404 if this account cannot see the server.
      if (!match[2] && request.method === 'DELETE') {  // Handles deletion only on the server URL itself.
        const input = await body(request);  // Reads the submitted confirmation from the request body.
        // Requires the supplied confirmation to match the stored server name.
        if (input.confirmName !== server.name) reject('Type the exact server name to confirm deletion.');
        // Deletes the connection only when the server ID and authenticated owner both match.
        checked(await admin.from('igso_servers').delete().eq('id',server.id).eq('owner_id',userId));
        await recordAudit(userId,'Server deleted',server.name);  // Records the deletion in the account audit log.
        return reply({deleted:true},200,origin);  // Returns HTTP 200 with a deletion confirmation.
      }  // Ends the deletion branch.
      if (match[2] && request.method === 'POST') {  // Handles a POST to rotate the connector credential.
        const key = newKey();  // Creates a replacement key.
        // Saves the key’s hash and resets the last heartbeat for this owner’s server.
        checked(await admin.from('igso_servers').update({ agent_key_hash: await hash(key), last_seen: null }).eq('id', server.id).eq('owner_id', userId));
        await recordAudit(userId, 'Agent key rotated', server.name);  // Records the key change without logging the key.
        // Returns the new credential and server details so the owner can reconnect the agent.
        return reply({ server: presentServer({ ...server, last_seen: null }), agentKey: key }, 200, origin);
      }  // Ends credential rotation.
      if (match[2] || request.method !== 'PATCH') reject('Method not allowed.', 405);  // Allows only PATCH on the remaining server settings route.
      const input = await body(request);  // Parses the submitted policy fields.
      checkMinecraftVersion(input.minecraftVersion);  // Checks the requested Minecraft version against supported versions.
      if (input.loader !== undefined) checkLoader(input.loader);  // Validates the loader only if the request supplies one.
      const name = input.name === undefined ? server.name : input.name;  // Keeps the registered name when the request omits it.
      // Keeps the existing alert threshold if it is missing from the request.
      const threshold = input.threshold === undefined ? server.threshold : input.threshold;
      // Uses the current override state unless a new value is supplied.
      const override = input.manualOverride === undefined ? server.manual_override : input.manualOverride;
      // Require a 2–60 character name, an integer threshold from 50 to 99 and a boolean override.
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60 || !Number.isInteger(threshold) || threshold < 50 || threshold > 99 || typeof override !== 'boolean') reject('Invalid server policy.');
      // Update only supplied fields so a concurrent override cannot undo a version change.
      const changes: Record<string, unknown> = {};  // Creates an empty update object so omitted fields stay unchanged.
      if (input.riskEmail !== undefined) {  // Processes the optional email preference.
        if (typeof input.riskEmail!=='boolean') reject('Invalid email preference.');  // Requires a true or false value for email notifications.
        changes.risk_email=input.riskEmail;  // Maps the browser’s riskEmail property to the risk_email database column.
      }  // Ends the email preference check.
      if (input.loader !== undefined) changes.loader = input.loader;  // Adds the new loader only if supplied.
      if (input.name !== undefined) changes.name = name.trim();  // Removes surrounding spaces before storing a submitted name.
      if (input.threshold !== undefined) changes.threshold = threshold;  // Adds the validated alert threshold when present.
      if (input.manualOverride !== undefined) changes.manual_override = override;  // Maps the optional override to manual_override.
      // Adds the selected Minecraft version if submitted.
      if (input.minecraftVersion !== undefined) changes.minecraft_version = input.minecraftVersion;
      if (!Object.keys(changes).length) reject('Choose a policy setting to update.');  // Rejects a request that changes no supported field.
      // Writes only the selected fields to the authorized server row.
      checked(await userClient.from('igso_servers').update(changes).eq('id', server.id));
      // Detects whether this update changes the Minecraft version.
      const changedVersion = input.minecraftVersion && input.minecraftVersion !== server.minecraft_version;
      // Selects a specific version-change audit event or a general policy event.
      await recordAudit(userId, changedVersion ? 'Minecraft version changed' : 'Policy updated',
        // Append the version only when it changed, so the saved name identifies the new server.
        changedVersion ? name.trim() + ' · ' + input.minecraftVersion : name.trim());
      return reply({ saved: true }, 200, origin);  // Confirms the update with HTTP 200.
    }  // Ends the server update handler.
    if (path === '/dashboard' && request.method === 'GET') {  // Handles a dashboard read requested by the browser.
      // Retrieves the signed-in owner’s servers, ordered by creation time.
      const servers = checked(await userClient.from('igso_servers').select(serverFields).eq('owner_id',userId).order('created_at'));
      // Uses the requested server ID or defaults to the first available server.
      const id = new URL(request.url).searchParams.get('server') || servers[0]?.id;
      // Rejects an ID outside the account’s server list before fetching readings.
      if (id && !servers.some((server: any) => server.id === id)) reject('Server not found.', 404);
      const oldest = new Date(Date.now() - 30 * 86400000).toISOString();  // Computes the earliest timestamp in the 30-day telemetry range.
      // Selects up to 300 recent payloads, newest first, or an empty list if no server exists.
      const rows = id ? checked(await userClient.from('igso_telemetry').select('payload').eq('server_id', id).gte('recorded_at', oldest).order('recorded_at', { ascending: false }).limit(300)) : [];
      const auditStart = new Date(Date.now() - 90 * 86400000).toISOString();  // Computes the beginning of the 90-day audit period.
      const [logResult, viewResult] = await Promise.all([  // Extract logResult, viewResult from the returned data.
        userClient.from('igso_audit').select('id::text,recorded_at,action,detail')  // Requests the audit ID, timestamp, action and detail.
          // Restricts the results to this owner and the latest 100 entries in the audit period.
          .eq('owner_id', userId).gte('recorded_at', auditStart).order('id', { ascending: false }).limit(100),
        // Looks up the owner’s cleared-history bookmark if it exists.
        admin.from('igso_audit_views').select('through_id::text').eq('owner_id', userId).maybeSingle(),
      ]);  // Completes the parallel query operation.
      // Converts the bookmark to a large integer for exact ID comparisons, defaulting to zero.
      const throughId = BigInt(checked(viewResult)?.through_id || 0);
      const audit = checked(logResult).map((row: any) => ({  // Maps the database log rows into dashboard entries.
        // Exposes each entry’s ID, event time, action and description.
        id: row.id, timestamp: row.recorded_at, action: row.action, detail: row.detail,
        cleared: BigInt(row.id) <= throughId,  // Marks entries at or below the bookmark as cleared without deleting them.
      }));  // Finishes constructing the list of audit entries.
      // Only the signed-in owner's selected server supplies this forecast window.
      const ownedServers = servers.map(presentServer);  // Converts each owned server into its public dashboard representation.
      // Reverses the newest-first results so the last payload is the latest reading.
      const telemetry = rows.reverse().map((row: any) => row.payload);
      // Look up the selection in this account's owned servers before reading private data.
      const selected = servers.find((server:any) => server.id === id);  // Locates the selected server within the verified owner list.
      // Forecasts are calculated on ingestion. An empty workspace has no forecast to read.
      // Requests the owner’s monitoring view or reports an offline forecast when no world is selected.
      const monitoring = selected ? await monitorView(admin, selected, userId, true) : {prediction:{state:'offline'}};
      // Return the saved forecast with the same map that the live polling route uses.
      // Returns the server list, telemetry, monitoring results and audit entries in a single JSON response.
      return reply({ controlVersion:1, servers: ownedServers, telemetry, ...monitoring, audit }, 200, origin);
    }  // Ends the dashboard route.
    reject('Endpoint not found.', 404);  // Returns HTTP 404 for a path that matched no route.
  } catch (error) {  // Catches a failure raised during request handling.
    // Never log passwords, tokens, payloads, SQL errors or email addresses.
    // Uses the error’s HTTP status if available and falls back to a server error.
    const status = error instanceof Error && 'status' in error ? Number(error.status) : 500;
    // Exposes an appropriate client error while keeping internal failures private.
    return reply({ error: status < 500 && error instanceof Error ? error.message : 'The service could not complete this request.' }, status, origin);
  }  // Ends error handling.
});  // Closes the asynchronous request handler registered with Deno.

// ★ Core | Authenticate requests, validate readings and serve owner and observer routes.
