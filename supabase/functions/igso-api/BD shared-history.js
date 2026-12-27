// Read the accepted invitation and its server's permitted measurements in one database statement.
// [Async] Check the observer grant before returning permitted history fields.
export async function sharedHistoryExport(db, member, serverId, hours, now = Date.now()) {
  const fields = 'record_id:id::text,server_id,captured_at:recorded_at,cpu_percent:payload->cpu,' +
    'jvm_heap_percent:payload->memory,ticks_per_second:payload->tps,ms_per_tick:payload->mspt';
  const relation = 'server.readings';
  const {data, error} = await db.from('igso_invitations')
    .select('server:igso_servers!inner(readings:igso_telemetry('+fields+'))')
    .eq('member_id',member).eq('server_id',serverId).contains('scopes',['history'])
    .gte(relation+'.recorded_at',new Date(now-hours*3600000).toISOString())
    .lte(relation+'.recorded_at',new Date(now).toISOString())
    .order('recorded_at',{referencedTable:relation,ascending:false})
    .order('id',{referencedTable:relation,ascending:false})
    .limit(301,{referencedTable:relation}).limit(1).maybeSingle();
  if (error) throw new Error('Shared history is unavailable.');
  if (!data) return null;
  const rows = data.server.readings;
  return {rows:rows.slice(0,300),truncated:rows.length>300};
}
// ◆ Feature | Limit history exports to the invited reader’s permitted data.
