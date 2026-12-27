// The owner enters a time-limited code. Only the original world knows the secret that proves it.
const minuteMs = 60_000;

// [Async] Handle connector registration, owner claims and pairing status requests.
export async function worldPairing(request: Request, path: string, token: string, actor: string | null, api: any) {
  const { admin, body, hash, checked, reject, checkLoader, checkMinecraftVersion, reply } = api;
  if (path === '/pairings/finish' && request.method === 'POST' && actor === null) {
    if (!/^[a-f0-9]{64}$/.test(token)) reject('Invalid world credentials.',401);
    const input = await body(request);
    if (!Number.isSafeInteger(input.minute) || input.minute < 0 || input.minute > Math.floor(Date.now()/minuteMs)+1) reject('Invalid world clock.');
    checkLoader(input.loader);
    if (!input.minecraftVersion) reject('Minecraft version is required.');
    checkMinecraftVersion(input.minecraftVersion);
    const proof = (await hash('igso-pair-v1/'+input.minute+'/'+token)).slice(0,16);
    const digest = await hash(input.minute.toString(36)+proof);
    if (input.boundServerId !== undefined) {
      if (typeof input.boundServerId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.boundServerId))
        reject('Invalid existing server.',400);
      const claim = checked(await admin.from('igso_world_pairings').select('server_id,create_server')
        .eq('code_hash',digest).maybeSingle());
      if (!claim || claim.create_server || claim.server_id !== input.boundServerId)
        return reply({state:'pending'},202);
    }
    const credential = await hash(await hash('igso-agent-v1/'+token));
    const id = checked(await admin.rpc('igso_pair_finish',{digest,credential,platform:input.loader,game:input.minecraftVersion}));
    return id ? reply({serverId:id},200) : reply({state:'pending'},202);
  }
  if (!actor) return null;
  if (path === '/pairings' && request.method === 'POST') {
    const input = await body(request);
    const code = typeof input.code === 'string' ? input.code.toLowerCase().replace(/[\s-]/g,'') : '';
    if (!/^[0-9a-z]{5,7}[0-9a-f]{16}$/.test(code)) reject('Enter the complete code shown in Minecraft.');
    const prefix = code.slice(0,-16), issued = parseInt(prefix,36);
    const expires = (issued+10)*minuteMs;
    if (issued.toString(36)!==prefix || expires<=Date.now() || issued*minuteMs>Date.now()+minuteMs) reject('That code expired or the world clock is incorrect. Use the current code in Minecraft.');
    const target = input.serverId ?? null;
    if (target!==null && (typeof target!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(target))) reject('Invalid server.');
    const name = typeof input.name==='string' ? input.name.trim() : '';
    if (target===null && (name.length<2 || name.length>60)) reject('Enter a server name between 2 and 60 characters.');
    const result = checked(await admin.rpc('igso_pair_claim',{actor,digest:await hash(code),expires:new Date(expires).toISOString(),label:target?'':name,target}));
    if (result.state==='limit') reject('Server or pending pairing limit reached.',429);
    if (result.state!=='pending') reject('That code is unavailable. Use the current code from your world.',409);
    return reply({requestId:result.id,expiresAt:new Date(expires).toISOString()},202);
  }
  const match = path.match(/^\/pairings\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i);
  if (match && request.method==='GET') {
    const p = checked(await admin.from('igso_world_pairings').select('server_id,completed_at,expires_at').eq('request_id',match[1]).eq('owner_id',actor).maybeSingle());
    if (!p) reject('This pairing is unavailable.',404);
    if (p.completed_at) return reply({state:'connected',serverId:p.server_id},200);
    return reply({state:Date.parse(p.expires_at)<=Date.now()?'expired':'pending'},200);
  }
  return null;
}
// ◆ Feature | Handle the service side of one-time world registration, claiming and polling.
