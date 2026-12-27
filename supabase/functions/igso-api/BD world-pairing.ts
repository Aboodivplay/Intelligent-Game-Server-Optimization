// The owner enters a time-limited code. Only the original world knows the secret that proves it.
const minuteMs = 60_000;  // Set minuteMs to 60000.

// [Async] Handle connector registration, owner claims and pairing status requests.
export async function worldPairing(request: Request, path: string, token: string, actor: string | null, api: any) {
  // Extract admin, body, hash, checked, reject, checkLoader, checkMinecraftVersion, reply from the returned data.
  const { admin, body, hash, checked, reject, checkLoader, checkMinecraftVersion, reply } = api;
  // Run this branch if path equals (same type and value) “/pairings/finish” and request.method equals (same type and value) “POST” and actor equals (same type and value) nu….
  if (path === '/pairings/finish' && request.method === 'POST' && actor === null) {
    // Run this branch if the negation of /^[a-f0-9]{64}$/.test(token). Call reject with “Invalid world credentials.”, 401.
    if (!/^[a-f0-9]{64}$/.test(token)) reject('Invalid world credentials.',401);
    const input = await body(request);  // Set input to the result of body(request).
    // Run this branch if the negation of Number.isSafeInteger(input.minute) or input.minute is below 0 or input.minute is above Math.floor(Date.now(…)/minuteMs) plus 1.
    if (!Number.isSafeInteger(input.minute) || input.minute < 0 || input.minute > Math.floor(Date.now()/minuteMs)+1) reject('Invalid world clock.');
    checkLoader(input.loader);  // Call checkLoader with input.loader.
    // Run this branch if the negation of input.minecraftVersion. Call reject with “Minecraft version is required.”.
    if (!input.minecraftVersion) reject('Minecraft version is required.');
    checkMinecraftVersion(input.minecraftVersion);  // Call checkMinecraftVersion with input.minecraftVersion.
    // Set proof to await expression.slice(0, 16). Take a portion of the sequence on await expression using 0, 16.
    const proof = (await hash('igso-pair-v1/'+input.minute+'/'+token)).slice(0,16);
    const digest = await hash(input.minute.toString(36)+proof);  // Set digest to the result of hash(input.minute.toString(36) plus proof).
    if (input.boundServerId !== undefined) {  // Run this branch if input.boundServerId differs in type or value from undefined.
      // Run this branch if the runtime type of input.boundServerId differs in type or value from “string” or the negation of /^[0-9a-f-]{36}$/i.test(input.boundServerId).
      if (typeof input.boundServerId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.boundServerId))
        reject('Invalid existing server.',400);  // Call reject with “Invalid existing server.”, 400.
      // Set claim to checked(the result of admin.from(…).select(…).eq(…).maybeSingle()).
      const claim = checked(await admin.from('igso_world_pairings').select('server_id,create_server')
        .eq('code_hash',digest).maybeSingle());  // Require the column to match the comparison value using 'code_hash',digest).maybeSingle(.
      // Run this branch if the negation of claim or claim.create_server or claim.server_id differs in type or value from input.boundServerId.
      if (!claim || claim.create_server || claim.server_id !== input.boundServerId)
        return reply({state:'pending'},202);  // Return reply(an object with state, 202) to the caller.
    }  // End this block in worldPairing().
    // Set credential to the result of hash(the result of hash(igso-agent-v1/+token)).
    const credential = await hash(await hash('igso-agent-v1/'+token));
    // Set id to checked(the result of admin.rpc(“igso_pair_finish”, an object wit…).
    const id = checked(await admin.rpc('igso_pair_finish',{digest,credential,platform:input.loader,game:input.minecraftVersion}));
    // Return reply(an object with serverId, 200) when id, otherwise reply(an object with state, 202) to the caller.
    return id ? reply({serverId:id},200) : reply({state:'pending'},202);
  }  // End this block in worldPairing().
  if (!actor) return null;  // Run this branch if the negation of actor. Return null to the caller.
  // Run this branch if path equals (same type and value) “/pairings” and request.method equals (same type and value) “POST”.
  if (path === '/pairings' && request.method === 'POST') {
    const input = await body(request);  // Set input to the result of body(request).
    // Set code to input.code.toLowerCase(…).replace(“/[\s-]/g”, “”) when the runtime type of input.code equals (same type and value) “string”, otherwise “”.
    const code = typeof input.code === 'string' ? input.code.toLowerCase().replace(/[\s-]/g,'') : '';
    // Run this branch if the negation of /^[0-9a-z]{5,7}[0-9a-f]{16}$/.test(code). Call reject with “Enter the complete code shown in Minecraft.”.
    if (!/^[0-9a-z]{5,7}[0-9a-f]{16}$/.test(code)) reject('Enter the complete code shown in Minecraft.');
    // Set prefix to code.slice(0, the negative of 16). Take a portion of the sequence on code using 0, the negative of 16. Set issued to parseInt(prefix, 36).
    const prefix = code.slice(0,-16), issued = parseInt(prefix,36);
    const expires = (issued+10)*minuteMs;  // Set expires to issued plus 10 times minuteMs.
    // Run this branch if issued.toString(36) differs in type or value from prefix or expires is at most Date.now() or issued times minuteMs is above Date.now() plus minuteMs.
    if (issued.toString(36)!==prefix || expires<=Date.now() || issued*minuteMs>Date.now()+minuteMs) reject('That code expired or the world clock is incorrect. Use the current code in Minecraft.');
    const target = input.serverId ?? null;  // Set target to input.serverId or, if null or missing, null.
    // Run this branch if target differs in type or value from null and the runtime type of target differs in type or value from “string” or the negation of /^[a-f0-9]{8}(?:-[….
    if (target!==null && (typeof target!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(target))) reject('Invalid server.');
    // Set name to input.name.trim() when the runtime type of input.name equals (same type and value) “string”, otherwise “”.
    const name = typeof input.name==='string' ? input.name.trim() : '';
    // Run this branch if target equals (same type and value) null and name.length is below 2 or name.length is above 60.
    if (target===null && (name.length<2 || name.length>60)) reject('Enter a server name between 2 and 60 characters.');
    // Set result to checked(the result of admin.rpc(“igso_pair_claim”, an object with…).
    const result = checked(await admin.rpc('igso_pair_claim',{actor,digest:await hash(code),expires:new Date(expires).toISOString(),label:target?'':name,target}));
    // Run this branch if result.state equals (same type and value) “limit”. Call reject with “Server or pending pairing limit reached.”, 429.
    if (result.state==='limit') reject('Server or pending pairing limit reached.',429);
    // Run this branch if result.state differs in type or value from “pending”. Call reject with “That code is unavailable. Use the current code from your world.”, 409.
    if (result.state!=='pending') reject('That code is unavailable. Use the current code from your world.',409);
    // Return reply(an object with requestId, expiresAt, 202) to the caller.
    return reply({requestId:result.id,expiresAt:new Date(expires).toISOString()},202);
  }  // End this block in worldPairing().
  // Set match to path.match(“/^\/pairings\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i”).
  const match = path.match(/^\/pairings\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i);
  if (match && request.method==='GET') {  // Run this branch if match and request.method equals (same type and value) “GET”.
    // Set p to checked(the result of admin.from(…).select(…).eq(…).eq(…).maybeSi…).
    const p = checked(await admin.from('igso_world_pairings').select('server_id,completed_at,expires_at').eq('request_id',match[1]).eq('owner_id',actor).maybeSingle());
    // Run this branch if the negation of p. Call reject with “This pairing is unavailable.”, 404.
    if (!p) reject('This pairing is unavailable.',404);
    // Run this branch if p.completed_at. Return reply(an object with state, serverId, 200) to the caller.
    if (p.completed_at) return reply({state:'connected',serverId:p.server_id},200);
    return reply({state:Date.parse(p.expires_at)<=Date.now()?'expired':'pending'},200);  // Return reply(an object with state, 200) to the caller.
  }  // End this block in worldPairing().
  return null;  // Signal that no usable result is available to the caller.
}  // End this block in worldPairing().
// ◆ Feature | Handle the service side of one-time world registration, claiming and polling.
