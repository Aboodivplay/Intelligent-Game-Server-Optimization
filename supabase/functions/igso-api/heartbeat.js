// Game hosts timestamp samples. Allow up to five seconds of forward clock skew.
// [Sync] Check the last sample age against clock skew and the connection timeout.
export function hasHeartbeat(timestamp, intervalSeconds = 1, now = Date.now()) {
  const age = now - Date.parse(timestamp);
  return age >= -5000 && age < Math.max(15000, 3000 * intervalSeconds);
}

// The database accepts private maps for at most 15 seconds after observation.
// [Sync] Apply the shorter map lifetime independently of the sampling interval.
export function hasCurrentMap(timestamp, now = Date.now()) {
  return hasHeartbeat(timestamp, 1, now);
}
// ◆ Feature | Check connection age and map expiry. Forecast freshness has its own shorter deadline.
