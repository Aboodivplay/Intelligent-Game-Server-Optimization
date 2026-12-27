// Read the accepted invitation and its server's permitted measurements in one database statement.
// [Async] Check the observer grant before returning permitted history fields.
export async function sharedHistoryExport(db, member, serverId, hours, now = Date.now()) {
  // Set fields to “record_id:id::text,server_id,captured_at:recorded_at,cpu_percent:payload->…” plus “jvm_heap_percent:payload->memory,ticks_per_second:payload->tps,ms….
  const fields = 'record_id:id::text,server_id,captured_at:recorded_at,cpu_percent:payload->cpu,' +
    // Supply the literal 'jvm_heap_percent:payload->memory,ticks_per_second:payload->tps,ms_per_tick:payload->mspt' to the enclosing sharedHistoryExport expression.
    'jvm_heap_percent:payload->memory,ticks_per_second:payload->tps,ms_per_tick:payload->mspt';
  const relation = 'server.readings';  // Set relation to “server.readings”.
  const {data, error} = await db.from('igso_invitations')  // Extract data, error from the returned data.
    // Join the server to its readings and select only the allowed columns.
    .select('server:igso_servers!inner(readings:igso_telemetry('+fields+'))')
    // Match the signed-in member, the requested server and the history scope.
    .eq('member_id',member).eq('server_id',serverId).contains('scopes',['history'])
    .gte(relation+'.recorded_at',new Date(now-hours*3600000).toISOString())  // Include readings captured on or after the requested start time.
    .lte(relation+'.recorded_at',new Date(now).toISOString())  // Exclude readings captured later than the query clock.
    .order('recorded_at',{referencedTable:relation,ascending:false})  // Set the referencedTable field to relation.
    .order('id',{referencedTable:relation,ascending:false})  // Set the referencedTable field to relation.
    .limit(301,{referencedTable:relation}).limit(1).maybeSingle();  // Read up to 301 readings and at most one qualifying invitation.
  if (error) throw new Error('Shared history is unavailable.');  // Surface a database error as a failed history request.
  if (!data) return null;  // Return no grant when the invitation query finds no match.
  const rows = data.server.readings;  // Extract the matching server readings from the joined result.
  return {rows:rows.slice(0,300),truncated:rows.length>300};  // Return the newest 300 and flag whether a further row was found.
}  // End this block in sharedHistoryExport().
// ◆ Feature | Limit history exports to the invited reader’s permitted data.
