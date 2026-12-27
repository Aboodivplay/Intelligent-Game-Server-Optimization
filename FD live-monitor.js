import {escapeHtml as safe} from './FD api.js?v=accounts-live-22';  // Import escapeHtml as safe from FD api.js.
// Set titles to an object with server_error, server_tick, ticking_entity, ticking_block, watchdog.
const titles={server_error:'Server exception',server_tick:'Exception during a server tick',ticking_entity:'Exception while updating an entity',ticking_block:'Exception while updating a block',watchdog:'Minecraft watchdog stopped an unresponsive server'};

// [Sync] Render the available crash evidence for the selected server.
export function crashPanel(data) {
  // Set mail to “Owner warning emails are off.” when data.emailEnabled equals (same type and value) false, otherwise “Elevated risk triggers an email to the verified owner.
  const mail=data.emailConfigured ? (data.emailEnabled===false?'Owner warning emails are off.':'Elevated risk triggers an email to the verified owner. Repeat emails are limited to one per 30 minutes.') : 'Warning email delivery is waiting for a verified sender.';
  // Set items to logical expression.map(…).join(“”). Join entries into text on logical expression.map(…) using “”.
  const items=(data.crashes || []).map(r=>{
    // Set e to r.log. Set exception to e.exceptions.at(the negative of 1). Read an entry at the index on e.exceptions using the negative of 1.
    const e=r.log, exception=e.exceptions.at(-1);
    // Sets causes to [['OutOfMemoryError','The Java runtime ran out of memory.'],['StackOverflowError','The server thread exhausted its ….
    const causes=[['OutOfMemoryError','The Java runtime ran out of memory.'],['StackOverflowError','The server thread exhausted its call stack.'],['NoSuchMethodError','Code called a method missing from the installed classes.'],['NoSuchFieldError','Code referenced a field missing from the installed classes.'],['NullPointerException','Server code tried to use an object that was missing.']];
    // Set cause to causes.find(a callback receiving type). Take the first matching entry on causes using a callback receiving type.
    const cause=causes.find(([type])=>e.exceptions.some(x=>x.endsWith(type)));
    // Set reason to titles[e.category] plus · plus e.entityType when e.entityType, otherwise “” plus “· Missing attribute” plus e.missingAttribute when e.missingAttribut….
    const reason=titles[e.category]+(e.entityType?' · '+e.entityType:'')+(e.missingAttribute?' · Missing attribute '+e.missingAttribute:cause?' · '+cause[1]:'');
    let outcome;  // Reserve outcome for a value assigned later.
    // Run this branch if r.warnings is above 0. Set outcome to “The model crossed the warning threshold during the five minutes before thi…”.
    if (r.warnings>0) outcome='The model crossed the warning threshold during the five minutes before this crash.';
    // Run this branch if r.scored is above 0.
    else if (r.scored>0) outcome='Recorded forecasts stayed below the warning threshold. The last score was '+Math.round(r.lastScore*100)+'% against '+Math.round(r.lastThreshold*100)+'%. The readings cannot establish the exact reason the model missed it.';
    // Run this branch if the negation of r.samples. Set outcome to “No telemetry reached the dashboard in the five minutes before this crash.”.
    else if (!r.samples) outcome='No telemetry reached the dashboard in the five minutes before this crash.';
    // Run this branch if r.lastState equals (same type and value) “collecting”. Set outcome to “The model did not have a continuous five-minute input window.”.
    else if (r.lastState==='collecting') outcome='The model did not have a continuous five-minute input window.';
    // Run this branch if r.lastState equals (same type and value) “version_mismatch”.
    else if (r.lastState==='version_mismatch') outcome='The reported Minecraft version or loader differed from the dashboard settings.';
    // Set outcome to “There was no usable saved forecast in the five minutes before this crash.”.
    else outcome='There was no usable saved forecast in the five minutes before this crash.';
    // Return markup to the caller.
    return '<article><h3>'+safe(reason)+'</h3><p>'+safe(new Date(r.time).toLocaleString())+(exception?' · '+safe(exception):'')+'</p><p>'+safe(outcome)+'</p><details><summary>Server crash log excerpt</summary><pre class="code">'+safe([...e.exceptions,...e.frames.map(x=>'at '+x)].join('\n'))+'</pre></details></article>';
  }).join('');  // Finish the callback and join its returned fragments into a single string.
  // Return markup to the caller.
  return '<section class="panel panel-pad"><h2>Server crash reports</h2><p>'+safe(mail)+'</p>'+(items||'<p>No server crash reports received.</p>')+'</section>';
}  // End this block in crashPanel().

// Set mapMods to an object with xaerominimap, xaeroworldmap, journeymap.
const mapMods={xaerominimap:["Xaero’s Minimap","xaeros-minimap"],xaeroworldmap:["Xaero’s World Map","xaeros-world-map"],journeymap:["JourneyMap","journeymap"]};
// [Sync] Build the private player cards and map canvases.
export function playersPanel(map,server,count) {
  // Set names to Object.entries(…).filter(…).map(a callback receiving id, version).
  const names=Object.entries(map?.addons||{}).filter(([id])=>mapMods[id]).map(([id,version])=>{
    const [label,slug]=mapMods[id];  // Extract label,slug from the returned data.
    // Set url to https://modrinth.com/mod/+slug plus /versions?g= plus encodeURIComponent(server.minecraftVersion) plus “&l=” plus encodeURIComponent(server.loader.to….
    const url='https://modrinth.com/mod/'+slug+'/versions?g='+encodeURIComponent(server.minecraftVersion)+'&l='+encodeURIComponent(server.loader.toLowerCase());
    // Return markup to the caller. Builds link. targets '+safe(url)+'. visible text includes “'+safe(label)+' '+safe(version)+'”. styled by .text-link.
    return '<a class="text-link" target="_blank" rel="noopener noreferrer" href="'+safe(url)+'">'+safe(label)+' '+safe(version)+'</a>';
  });  // End the callback in playersPanel().
  // Legacy links omit OPs until the host pairs once with the current connector.
  // Set privacy to “Only the paired owner can view this map.” when the negation of map, otherwise “The connector sent metrics without a player map.
  const privacy = !map ? 'Only the paired owner can view this map.' : !Array.isArray(map.players) ? 'The connector sent metrics without a player map. Install the current host connector, then reopen this world.' : map.hostPaired === true
    // A verified owner may read the paired host and operator cards.
    // Combine the surrounding condition with ? 'Owner view. Your map includes regular players, operators and the LAN host.'.
    ? 'Owner view. Your map includes regular players, operators and the LAN host.'
    // Legacy monitoring continues while the host decides whether to enable OP locations.
    // Combine the surrounding condition with : 'OP locations are off for this connection. See Agent setup to upgrade and pair this world once.'.
    : 'OP locations are off for this connection. See Agent setup to upgrade and pair this world once.';
  // Render the private cards from the latest accepted snapshot.
  // Set cards to logical expression.map(…).join(“”). Join entries into text on logical expression.map(…) using “”.
  const cards=(map?.players || []).map(p=>{
    // Set detail to p.mapSource equals (same type and value) xaero-world-map and list.includes(p.xaeroSize) and the runtime type of p.xaeroPixels equals (same type and v….
    const detail=p.mapSource==='xaero-world-map' && [40,80].includes(p.xaeroSize)
      // Round up on Math using p.xaeroSize times p.xaeroSize times 4 divided by 3.
      && typeof p.xaeroPixels==='string' && p.xaeroPixels.length===4*Math.ceil(p.xaeroSize*p.xaeroSize*4/3);
    // Builds drawing surface. control attributes: data-xaero-pixels='+safe(p.xaeroPixels)+'.
    const cells=detail ? '<canvas width="'+p.xaeroSize+'" height="'+p.xaeroSize+'" data-xaero-pixels="'+safe(p.xaeroPixels)+'"></canvas>'
      // Builds drawing surface. control attributes: data-map-pixels='+safe(p.terrain)+'.
      : p.terrain ? '<canvas width="20" height="20" data-map-pixels="'+safe(p.terrain)+'"></canvas>' : '';
    // Set x to 32 plus p.x%16+16%16 plus 0.5 divided by 80 times 100. Set z to 32 plus p.z%16+16%16 plus 0.5 divided by 80 times 100.
    const x=(32+((p.x%16+16)%16)+.5)/80*100,z=(32+((p.z%16+16)%16)+.5)/80*100;
    const yaw=Number.isInteger(p.heading) ? p.heading : null;  // Set yaw to p.heading when Number.isInteger(p.heading), otherwise null.
    // Builds i element.
    const marker='<i class="'+(yaw===null?'':'direction-marker')+'" style="left:'+x+'%;top:'+z+'%;'+(yaw===null?'':'transform:translate(-50%,-50%) rotate('+(yaw+180)+'deg)')+'"></i>';
    // Set label to “Xaero’s World Map” when p.mapSource equals (same type and value) “xaero-world-map”, otherwise “Legacy connector terrain”.
    const label=p.mapSource==='xaero-world-map'?'Xaero’s World Map':'Legacy connector terrain';
    // Builds container, figcaption element. control attributes: role=img, aria-label='+label+', north up. visible text includes “'+cells+marker+', '+label+'”.
    const mapImage=cells ? '<figure><div class="igso-chunks" role="img" aria-label="'+label+', north up">'+cells+marker+'</div><figcaption>'+label+'</figcaption></figure>' :
      // Builds paragraph. visible text includes “Waiting for Xaero’s saved surface map for this area.”.
      '<p>Waiting for Xaero’s saved surface map for this area.</p>';
    // Builds button. control attributes: data-xaero-waypoint='+safe(JSON.stringify({name:p.name,x:p.x,y:p.…. visible text includes “Export Xaero waypoint”.
    const wp=map.addons?.xaerominimap ? '<button class="button small" data-xaero-waypoint="'+safe(JSON.stringify({name:p.name,x:p.x,y:p.y,z:p.z,version:map.addons.xaerominimap}))+'">Export Xaero waypoint</button>' : '';
    // Label operators so the host can identify their positions at a glance.
    // Set badge to “· Host” when p.host equals (same type and value) true, otherwise “” plus “· OP” when p.operator equals (same type and value) true, otherwise “”.
    const badge = (p.host === true ? ' · Host' : '') + (p.operator === true ? ' · OP' : '');
    // Keep the name escaped next to its role and coordinates.
    // Return markup to the caller.
    return '<article><h3>'+safe(p.name)+badge+'</h3><p>X '+p.x+' · Y '+p.y+' · Z '+p.z+' · '+safe(p.dimension)+'</p>'+mapImage+wp+'</article>';
  }).join('');  // Finish the callback and join its returned fragments into a single string.
  // Explain the pairing policy even when there are no visible players.
  // Return markup to the caller.
  return '<section class="panel panel-pad"><h2>Live player map</h2><p>'+(Number.isInteger(count)?count+' online. ':'')+privacy+(map?.pages>1?' Showing group '+Number(map.page)+' of '+Number(map.pages)+'. Groups rotate with each new sample.':'')+'</p>'+(names.length?'<p>Installed on this host · '+names.join(' · ')+'</p>':'')+(cards?'<p>North is up. Each map covers 80 × 80 blocks. The checkerboard marks areas without map data.</p><div class="player-maps">'+cards+'</div>':'<p>'+(Array.isArray(map?.players)?'No visible players.':'Waiting for a current map from a linked connector.')+'</p>')+'</section>';
}  // End this block in playersPanel().

// [Sync] Decode the supplied terrain pixels and draw them on the map canvases.
export function drawTerrain(root) {
  // Iterate over root.querySelectorAll(“canvas[data-xaero-pixels]:not([data-drawn])”), binding each element to canvas. Declare canvas for later assignment.
  for (const canvas of root.querySelectorAll('canvas[data-xaero-pixels]:not([data-drawn])')) {
    // Set ctx to canvas.getContext(“2d”). Set bytes to atob(canvas.dataset.xaeroPixels).
    const ctx=canvas.getContext('2d'), bytes=atob(canvas.dataset.xaeroPixels);
    const pixels=ctx.createImageData(canvas.width,canvas.height);  // Set pixels to ctx.createImageData(canvas.width, canvas.height).
    // Run this branch if bytes.length differs in type or value from pixels.data.length. Skip the rest of this iteration and advance the loop.
    if (bytes.length!==pixels.data.length) continue;
    // Run the loop while i is below bytes.length. Set i to 0. Set pixels.data[i] to bytes.charCodeAt(i).
    for(let i=0;i<bytes.length;i++) pixels.data[i]=bytes.charCodeAt(i);
    ctx.putImageData(pixels,0,0);  // Call ctx.putImageData with pixels, 0.
    canvas.dataset.drawn="true";  // Set canvas.dataset.drawn to “true”.
  }  // End this block in drawTerrain().
  // Iterate over root.querySelectorAll(“canvas[data-map-pixels]”), binding each element to canvas. Declare canvas for later assignment.
  for (const canvas of root.querySelectorAll('canvas[data-map-pixels]')) {
    // Set ctx to canvas.getContext(“2d”). Set pixels to canvas.dataset.mapPixels.
    const ctx=canvas.getContext('2d'), pixels=canvas.dataset.mapPixels;
    for (let n=0;n<400;n++) {  // Run the loop while n is below 400. Set n to 0.
      // Set color to pixels.slice(3 times n, 3 times n plus 3). Take a portion of the sequence on pixels using 3 times n, 3 times n plus 3.
      const color=pixels.slice(3*n,3*n+3);
      // Run this branch if color equals (same type and value) “---”. Skip the rest of this iteration and advance the loop.
      if (color==='---') continue;
      ctx.fillStyle='#'+color;  // Set ctx.fillStyle to “#” plus color.
      ctx.fillRect(n%20,Math.floor(n/20),1,1);  // Call ctx.fillRect with n modulo 20, Math.floor(n divided by 20), 1.
    }  // End this block in drawTerrain().
  }  // End this block in drawTerrain().
}  // End this block in drawTerrain().

// [Sync] Prepare a waypoint export using the selected Xaero file format.
export function exportWaypoint(player,pick,download,notify) {
  // Read only the header. It describes the columns supported by this host's Xaero version.
  // [Async] Read the selected waypoint header before generating the export.
  pick.onchange=async()=>{
    try {  // Start the operation whose errors are handled below.
      const file=pick.files[0];  // Set file to pick.files[0].
      if (!file) return;  // Run this branch if the negation of file. Exit this function immediately without a result.
      const text=await file.slice(0,4096).text();  // Set text to the result of file.slice(…).text().
      // Set line to text.split(…).find(a callback receiving l). Take the first matching entry on text.split(…) using a callback receiving l.
      const line=text.split(/\r?\n/).find(l=>l.startsWith('#waypoint:name:'));
      // Run this branch if the negation of line. Return notify(“Choose a waypoints.txt file from the matching Xaero installation.”) to the caller.
      if (!line) return notify('Choose a waypoints.txt file from the matching Xaero installation.');
      // Set values to an object with name, initials, x, y, z, color, disabled and 6 more.
      const values={name:player.name,initials:player.name[0],x:player.x,y:player.y,z:player.z,color:5,disabled:false,type:0,set:'gui.xaero_default',rotate_on_tp:false,tp_yaw:0,visibility_type:0,destination:false};
      // Set columns to line.trim(…).split(…).slice(1). Take a portion of the sequence on line.trim(…).split(…) using 1.
      const columns=line.trim().split(':').slice(1);
      // Run this branch if the negation of list.every(a callback receiving c) or columns.some(a callback receiving c).
      if (!['name','x','y','z'].every(c=>columns.includes(c)) || columns.some(c=>!Object.hasOwn(values,c))) return notify('This waypoint format is unsupported. The dashboard still shows the coordinates.');
      // Call download with “igso-waypoint-” plus player.name plus “.txt”, line plus “waypoint:” plus columns.map(…).join(“:”) plus “”, “text/plain”.
      download('igso-waypoint-'+player.name+'.txt',line+'\nwaypoint:'+columns.map(c=>values[c]).join(':')+'\n','text/plain');
      // Call notify with “Waypoint entry exported for Xaero” plus player.version plus “.”.
      notify('Waypoint entry exported for Xaero '+player.version+'.');
    // Handle the preceding failure. Call notify with “Could not read the waypoint format.”.
    } catch {notify('Could not read the waypoint format.');}
  };  // End this block in exportWaypoint().
  pick.click();  // Activate the selected element on pick.
}  // End this block in exportWaypoint().
// ◆ Feature | Render private player maps, waypoints and crash details from the monitor response.
