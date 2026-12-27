// Evaluate every model on the same eligible windows, with one-to-one episode matching.
import {score} from '../supabase/functions/igso-api/BD slowdown.js';  // Import score from BD slowdown.js.

// [Sync] Find the requested percentile of an ordered sample.
function quantile(sorted, p) {
  if (!sorted.length) return null;  // Run this branch if the negation of sorted.length. Return null to the caller.
  const index = p * (sorted.length - 1);  // Set index to p times sorted.length minus 1.
  const low = Math.floor(index);  // Set low to Math.floor(index). Round down on Math using index.
  // Return sorted[low] plus index minus low times sorted[Math.ceil(…)] minus sorted[low] to the caller.
  return sorted[low] + (index - low) * (sorted[Math.ceil(index)] - sorted[low]);
}  // End this block in quantile().

// [Sync] Match warnings to slowdown events within a single server launch.
function evaluateLaunch(launch, isWarning) {
  // Set result to an object with events, excluded, warnings, windows, positives, normalSeconds, leads.
  const result = {events:0, excluded:0, warnings:0, windows:0, positives:0, normalSeconds:0, leads:[]};
  let warnedAt = -Infinity;  // Set warnedAt to the negative of Infinity.
  let active = false;  // Set active to false.
  for (const part of launch.parts) {  // Iterate over launch.parts, binding each element to part. Declare part for later assignment.
    // Set eligible to a new Set instance initialized with part.out.flatMap(a callback receiving row).
    const eligible = new Set(part.out.flatMap(row => row.future));
    const matched = new Set();  // Set matched to a new Set instance.
    result.events += eligible.size;  // Add to result.events using eligible.size.
    result.excluded += part.events.length - eligible.size;  // Add to result.excluded using part.events.length minus eligible.size.
    for (const row of part.out) {  // Iterate over part.out, binding each element to row. Declare row for later assignment.
      result.windows++;  // Increase result.windows by one.
      result.positives += row.y;  // Add to result.positives using row.y.
      // Eligible windows have a healthy current condition, including the time before an onset.
      result.normalSeconds += row.seconds;  // Add to result.normalSeconds using row.seconds.
      if (!isWarning(row)) {  // Run this branch if the negation of isWarning(row).
        active = false;  // Set active to false.
        continue;  // Skip the rest of this iteration and advance the loop.
      }  // End this block in evaluateLaunch().
      // Run this branch if active or row.t minus warnedAt is below 300000. Skip the rest of this iteration and advance the loop.
      if (active || row.t - warnedAt < 300000) continue;
      active = true;  // Set active to true.
      warnedAt = row.t;  // Set warnedAt to row.t.
      result.warnings++;  // Increase result.warnings by one.
      // Set hit to row.future.find(a callback receiving onset). Take the first matching entry on row.future using a callback receiving onset.
      const hit = row.future.find(onset => !matched.has(onset));
      if (hit !== undefined) {  // Run this branch if hit differs in type or value from undefined.
        matched.add(hit);  // Call matched.add with hit.
        result.leads.push((hit - row.t) / 1000);  // Append to the array on result.leads using hit minus row.t divided by 1000.
      }  // End this block in evaluateLaunch().
    }  // End this block in evaluateLaunch().
  }  // End this block in evaluateLaunch().
  return result;  // Return result to the caller.
}  // End this block in evaluateLaunch().

// Resample whole launches. Consecutive windows from one world are not independent trials.
// [Sync] Estimate metric intervals by resampling whole launches.
function uncertainty(launches) {
  if (launches.length < 2) return null;  // Run this branch if launches.length is below 2. Return null to the caller.
  let seed = 1297;  // Set seed to 1297.
  const precision = [], recall = [];  // Set precision to an empty array. Set recall to an empty array.
  for (let draw = 0; draw < 1000; draw++) {  // Run the loop while draw is below 1000. Set draw to 0.
    let events = 0, warnings = 0, hits = 0;  // Set events to 0. Set warnings to 0. Set hits to 0.
    for (let i = 0; i < launches.length; i++) {  // Run the loop while i is below launches.length. Set i to 0.
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;  // Set seed to Math.imul(1664525, seed) plus 1013904223 >>> 0.
      const launch = launches[Math.floor(seed / 4294967296 * launches.length)];  // Set launch to launches[Math.floor(…)].
      events += launch.events;  // Add to events using launch.events.
      warnings += launch.warnings;  // Add to warnings using launch.warnings.
      hits += launch.leads.length;  // Add to hits using launch.leads.length.
    }  // End this block in uncertainty().
    if (warnings) precision.push(hits / warnings);  // Run this branch if warnings. Append to the array on precision using hits divided by warnings.
    if (events) recall.push(hits / events);  // Run this branch if events. Append to the array on recall using hits divided by events.
  }  // End this block in uncertainty().
  // [Sync] Extract the lower and upper limits from the resampled results.
  const bounds = values => {
    values.sort((a,b) => a-b);  // Order the entries on values using a callback receiving a, b.
    // Return a list containing quantile(values, 0.025), quantile(values, 0.975) when values.length, otherwise null to the caller.
    return values.length ? [quantile(values,.025),quantile(values,.975)] : null;
  };  // End this block in uncertainty().
  // Return an object with method, draws, precision, recall to the caller.
  return {method:'launch-percentile-bootstrap', draws:1000, precision:bounds(precision), recall:bounds(recall)};
}  // End this block in uncertainty().

// [Sync] Combine event counts, false alarms and warning times across launches.
function summarize(set, isWarning) {
  // Set results to set.map(a callback receiving launch). Transform each entry on set using a callback receiving launch.
  const results = set.map(launch => evaluateLaunch(launch, isWarning));
  // [Sync] Add the selected measurement across all launch results.
  const sum = field => results.reduce((total, r) => total+r[field],0);
  // Set leads to results.flatMap(…).sort(a callback receiving a, b). Order the entries on results.flatMap(…) using a callback receiving a, b.
  const leads = results.flatMap(r => r.leads).sort((a,b) => a-b);
  // Set matched to leads.length. Set events to sum(“events”). Set warnings to sum(“warnings”).
  const matched = leads.length, events = sum('events'), warnings = sum('warnings');
  const normalHours = sum('normalSeconds') / 3600;  // Set normalHours to sum(“normalSeconds”) divided by 3600.
  return {  // Return an object with events, excluded, warnings, matched, windows, positives, sessions and 9 more to the caller.
    events, excluded:sum('excluded'), warnings, matched, windows:sum('windows'), positives:sum('positives'),  // Set the events field to events.
    sessions:set.length, launches:set.map(s => s.id), normalHours,  // Set sessions in the test data so the check can exercise this case.
    // Set precision in the test data so the check can exercise this case.
    precision:warnings ? matched/warnings : null, recall:events ? matched/events : null,
    f1:events+warnings ? 2*matched/(events+warnings) : null,  // Set f1 in the test data so the check can exercise this case.
    // Set falseAlertsPerNormalHour in the test data so the check can exercise this case.
    falseAlertsPerNormalHour:normalHours ? (warnings-matched)/normalHours : null,
    medianLeadSeconds:quantile(leads,.5),  // Set medianLeadSeconds in the test data so the check can exercise this case.
    // Set leadSeconds in the test data so the check can exercise this case.
    leadSeconds:{p10:quantile(leads,.1),p50:quantile(leads,.5),p90:quantile(leads,.9)},
    uncertainty95:uncertainty(results)  // Set uncertainty95 in the test data so the check can exercise this case.
  };  // End this block in summarize().
}  // End this block in summarize().

// [Sync] Compare the fitted model with both baselines on the same observations.
export function evaluateSplit(set, model) {
  const threshold = model.threshold;  // Set threshold to model.threshold.
  return {  // Return an object with summarize(…), baselines to the caller.
    ...summarize(set, row => score(row.x, model).score >= threshold),  // Merge the entries from summarize(set, a callback receiving row) here.
    baselines:{  // Set baselines in the test data so the check can exercise this case.
      trend:summarize(set, row => score(row.x, null).score >= threshold),  // Set trend in the test data so the check can exercise this case.
      // A threshold alarm sounds at a crossing. An ongoing crossing gets no early-warning credit.
      // Set currentCondition in the test data so the check can exercise this case.
      currentCondition:summarize(set, row => row.x[0] > 2 || row.x[1] > 50)
    }  // End this block in evaluateSplit().
  };  // End this block in evaluateSplit().
}  // End this block in evaluateSplit().

// Compare alert thresholds on validation launches before opening the test results.
// [Sync] Compare alert thresholds using validation launches only.
export function reviewThresholds(validation, model){ // # Accept validation sessions only so the test data cannot influence the choice.
  const scores=new Map(); // # Store one score for each validation window.
  for(const launch of validation)for(const part of launch.parts)for(const row of part.out){ // # Visit only eligible windows.
    scores.set(row,score(row.x,model).score); // # Compute each score once for the full sweep.
  } // # Finish building the score lookup.
  const results=[]; // # Keep every setting, including those with no alerts.
  for(let percent=50;percent<=99;percent++){ // # Try every whole percentage allowed by the dashboard.
    const r=summarize(validation,row=>scores.get(row)>=percent/100); // # Apply the same episode and cooldown rules used during evaluation.
    const {events,warnings,matched,precision,recall,f1,medianLeadSeconds,falseAlertsPerNormalHour}=r; // # Record detection quality and warning cost.
    results.push({percent,events,warnings,matched,precision,recall,f1,medianLeadSeconds,falseAlertsPerNormalHour}); // # Save this setting for comparison.
  } // # Finish evaluating the range.
  const passing=results.filter(r=>r.precision>=.8 && r.recall>=.8); // # Require both GP2 goals and reject undefined metrics.
  passing.sort((a,b)=>b.f1-a.f1 || Math.abs(a.percent-80)-Math.abs(b.percent-80) || b.percent-a.percent); // # Prefer F1, then closeness to 80%, then the higher threshold.
  return {suggestedPercent:passing[0]?.percent??null,results}; // # Never suggest a threshold when none qualifies.
} // # End the validation comparison.
// ◆ Feature | Compare alerts against real slowdown onsets and report precision, recall and lead time.
