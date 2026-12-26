// Game hosts timestamp samples. Allow up to five seconds of forward clock skew.
export function hasHeartbeat(timestamp, intervalSeconds = 1, now = Date.now()) {
  const age = now - Date.parse(timestamp);
  return age >= -5000 && age < Math.max(15000, 3000 * intervalSeconds);
}

// The database accepts private maps for at most 15 seconds after observation.
export function hasCurrentMap(timestamp, now = Date.now()) {
  return hasHeartbeat(timestamp, 1, now);
}
// ◆ Feature | Check connection age and map expiry. Forecast freshness has its own shorter deadline.
