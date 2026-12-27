import {escapeHtml as safe} from './FD api.js?v=accounts-live-22';
const titles={server_error:'Server exception',server_tick:'Exception during a server tick',ticking_entity:'Exception while updating an entity',ticking_block:'Exception while updating a block',watchdog:'Minecraft watchdog stopped an unresponsive server'};

// [Sync] Render the available crash evidence for the selected server.
export function crashPanel(data) {
  const mail=data.emailConfigured ? (data.emailEnabled===false?'Owner warning emails are off.':'Elevated risk triggers an email to the verified owner. Repeat emails are limited to one per 30 minutes.') : 'Warning email delivery is waiting for a verified sender.';
  const items=(data.crashes || []).map(r=>{
    const e=r.log, exception=e.exceptions.at(-1);
    const causes=[['OutOfMemoryError','The Java runtime ran out of memory.'],['StackOverflowError','The server thread exhausted its call stack.'],['NoSuchMethodError','Code called a method missing from the installed classes.'],['NoSuchFieldError','Code referenced a field missing from the installed classes.'],['NullPointerException','Server code tried to use an object that was missing.']];
    const cause=causes.find(([type])=>e.exceptions.some(x=>x.endsWith(type)));
    const reason=titles[e.category]+(e.entityType?' · '+e.entityType:'')+(e.missingAttribute?' · Missing attribute '+e.missingAttribute:cause?' · '+cause[1]:'');
    let outcome;
    if (r.warnings>0) outcome='The model crossed the warning threshold during the five minutes before this crash.';
    else if (r.scored>0) outcome='Recorded forecasts stayed below the warning threshold. The last score was '+Math.round(r.lastScore*100)+'% against '+Math.round(r.lastThreshold*100)+'%. The readings cannot establish the exact reason the model missed it.';
    else if (!r.samples) outcome='No telemetry reached the dashboard in the five minutes before this crash.';
    else if (r.lastState==='collecting') outcome='The model did not have a continuous five-minute input window.';
    else if (r.lastState==='version_mismatch') outcome='The reported Minecraft version or loader differed from the dashboard settings.';
    else outcome='There was no usable saved forecast in the five minutes before this crash.';
    return '<article><h3>'+safe(reason)+'</h3><p>'+safe(new Date(r.time).toLocaleString())+(exception?' · '+safe(exception):'')+'</p><p>'+safe(outcome)+'</p><details><summary>Server crash log excerpt</summary><pre class="code">'+safe([...e.exceptions,...e.frames.map(x=>'at '+x)].join('\n'))+'</pre></details></article>';
  }).join('');
  return '<section class="panel panel-pad"><h2>Server crash reports</h2><p>'+safe(mail)+'</p>'+(items||'<p>No server crash reports received.</p>')+'</section>';
}

const mapMods={xaerominimap:["Xaero’s Minimap","xaeros-minimap"],xaeroworldmap:["Xaero’s World Map","xaeros-world-map"],journeymap:["JourneyMap","journeymap"]};
// [Sync] Build the private player cards and map canvases.
export function playersPanel(map,server,count) {
  const names=Object.entries(map?.addons||{}).filter(([id])=>mapMods[id]).map(([id,version])=>{
    const [label,slug]=mapMods[id];
    const url='https://modrinth.com/mod/'+slug+'/versions?g='+encodeURIComponent(server.minecraftVersion)+'&l='+encodeURIComponent(server.loader.toLowerCase());
    return '<a class="text-link" target="_blank" rel="noopener noreferrer" href="'+safe(url)+'">'+safe(label)+' '+safe(version)+'</a>';
  });
  // Legacy links omit OPs until the host pairs once with the current connector.
  const privacy = !map ? 'Only the paired owner can view this map.' : !Array.isArray(map.players) ? 'The connector sent metrics without a player map. Install the current host connector, then reopen this world.' : map.hostPaired === true
    // A verified owner may read the paired host and operator cards.
    ? 'Owner view. Your map includes regular players, operators and the LAN host.'
    // Legacy monitoring continues while the host decides whether to enable OP locations.
    : 'OP locations are off for this connection. See Agent setup to upgrade and pair this world once.';
  // Render the private cards from the latest accepted snapshot.
  const cards=(map?.players || []).map(p=>{
    const detail=p.mapSource==='xaero-world-map' && [40,80].includes(p.xaeroSize)
      && typeof p.xaeroPixels==='string' && p.xaeroPixels.length===4*Math.ceil(p.xaeroSize*p.xaeroSize*4/3);
    const cells=detail ? '<canvas width="'+p.xaeroSize+'" height="'+p.xaeroSize+'" data-xaero-pixels="'+safe(p.xaeroPixels)+'"></canvas>'
      : p.terrain ? '<canvas width="20" height="20" data-map-pixels="'+safe(p.terrain)+'"></canvas>' : '';
    const x=(32+((p.x%16+16)%16)+.5)/80*100,z=(32+((p.z%16+16)%16)+.5)/80*100;
    const yaw=Number.isInteger(p.heading) ? p.heading : null;
    const marker='<i class="'+(yaw===null?'':'direction-marker')+'" style="left:'+x+'%;top:'+z+'%;'+(yaw===null?'':'transform:translate(-50%,-50%) rotate('+(yaw+180)+'deg)')+'"></i>';
    const label=p.mapSource==='xaero-world-map'?'Xaero’s World Map':'Legacy connector terrain';
    const mapImage=cells ? '<figure><div class="igso-chunks" role="img" aria-label="'+label+', north up">'+cells+marker+'</div><figcaption>'+label+'</figcaption></figure>' :
      '<p>Waiting for Xaero’s saved surface map for this area.</p>';
    const wp=map.addons?.xaerominimap ? '<button class="button small" data-xaero-waypoint="'+safe(JSON.stringify({name:p.name,x:p.x,y:p.y,z:p.z,version:map.addons.xaerominimap}))+'">Export Xaero waypoint</button>' : '';
    // Label operators so the host can identify their positions at a glance.
    const badge = (p.host === true ? ' · Host' : '') + (p.operator === true ? ' · OP' : '');
    // Keep the name escaped next to its role and coordinates.
    return '<article><h3>'+safe(p.name)+badge+'</h3><p>X '+p.x+' · Y '+p.y+' · Z '+p.z+' · '+safe(p.dimension)+'</p>'+mapImage+wp+'</article>';
  }).join('');
  // Explain the pairing policy even when there are no visible players.
  return '<section class="panel panel-pad"><h2>Live player map</h2><p>'+(Number.isInteger(count)?count+' online. ':'')+privacy+(map?.pages>1?' Showing group '+Number(map.page)+' of '+Number(map.pages)+'. Groups rotate with each new sample.':'')+'</p>'+(names.length?'<p>Installed on this host · '+names.join(' · ')+'</p>':'')+(cards?'<p>North is up. Each map covers 80 × 80 blocks. The checkerboard marks areas without map data.</p><div class="player-maps">'+cards+'</div>':'<p>'+(Array.isArray(map?.players)?'No visible players.':'Waiting for a current map from a linked connector.')+'</p>')+'</section>';
}

// [Sync] Decode the supplied terrain pixels and draw them on the map canvases.
export function drawTerrain(root) {
  for (const canvas of root.querySelectorAll('canvas[data-xaero-pixels]:not([data-drawn])')) {
    const ctx=canvas.getContext('2d'), bytes=atob(canvas.dataset.xaeroPixels);
    const pixels=ctx.createImageData(canvas.width,canvas.height);
    if (bytes.length!==pixels.data.length) continue;
    for(let i=0;i<bytes.length;i++) pixels.data[i]=bytes.charCodeAt(i);
    ctx.putImageData(pixels,0,0);
    canvas.dataset.drawn="true";
  }
  for (const canvas of root.querySelectorAll('canvas[data-map-pixels]')) {
    const ctx=canvas.getContext('2d'), pixels=canvas.dataset.mapPixels;
    for (let n=0;n<400;n++) {
      const color=pixels.slice(3*n,3*n+3);
      if (color==='---') continue;
      ctx.fillStyle='#'+color;
      ctx.fillRect(n%20,Math.floor(n/20),1,1);
    }
  }
}

// [Sync] Prepare a waypoint export using the selected Xaero file format.
export function exportWaypoint(player,pick,download,notify) {
  // Read only the header. It describes the columns supported by this host's Xaero version.
  // [Async] Read the selected waypoint header before generating the export.
  pick.onchange=async()=>{
    try {
      const file=pick.files[0];
      if (!file) return;
      const text=await file.slice(0,4096).text();
      const line=text.split(/\r?\n/).find(l=>l.startsWith('#waypoint:name:'));
      if (!line) return notify('Choose a waypoints.txt file from the matching Xaero installation.');
      const values={name:player.name,initials:player.name[0],x:player.x,y:player.y,z:player.z,color:5,disabled:false,type:0,set:'gui.xaero_default',rotate_on_tp:false,tp_yaw:0,visibility_type:0,destination:false};
      const columns=line.trim().split(':').slice(1);
      if (!['name','x','y','z'].every(c=>columns.includes(c)) || columns.some(c=>!Object.hasOwn(values,c))) return notify('This waypoint format is unsupported. The dashboard still shows the coordinates.');
      download('igso-waypoint-'+player.name+'.txt',line+'\nwaypoint:'+columns.map(c=>values[c]).join(':')+'\n','text/plain');
      notify('Waypoint entry exported for Xaero '+player.version+'.');
    } catch {notify('Could not read the waypoint format.');}
  };
  pick.click();
}
// ◆ Feature | Render private player maps, waypoints and crash details from the monitor response.
