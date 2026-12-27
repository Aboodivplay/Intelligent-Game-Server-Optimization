// Evaluate every model on the same eligible windows, with one-to-one episode matching.
import {score} from '../supabase/functions/igso-api/BD slowdown.js';

// [Sync] Find the requested percentile of an ordered sample.
function quantile(sorted, p) {
  if (!sorted.length) return null;
  const index = p * (sorted.length - 1);
  const low = Math.floor(index);
  return sorted[low] + (index - low) * (sorted[Math.ceil(index)] - sorted[low]);
}

// [Sync] Match warnings to slowdown events within a single server launch.
function evaluateLaunch(launch, isWarning) {
  const result = {events:0, excluded:0, warnings:0, windows:0, positives:0, normalSeconds:0, leads:[]};
  let warnedAt = -Infinity;
  let active = false;
  for (const part of launch.parts) {
    const eligible = new Set(part.out.flatMap(row => row.future));
    const matched = new Set();
    result.events += eligible.size;
    result.excluded += part.events.length - eligible.size;
    for (const row of part.out) {
      result.windows++;
      result.positives += row.y;
      // Eligible windows have a healthy current condition, including the time before an onset.
      result.normalSeconds += row.seconds;
      if (!isWarning(row)) {
        active = false;
        continue;
      }
      if (active || row.t - warnedAt < 300000) continue;
      active = true;
      warnedAt = row.t;
      result.warnings++;
      const hit = row.future.find(onset => !matched.has(onset));
      if (hit !== undefined) {
        matched.add(hit);
        result.leads.push((hit - row.t) / 1000);
      }
    }
  }
  return result;
}

// Resample whole launches. Consecutive windows from one world are not independent trials.
// [Sync] Estimate metric intervals by resampling whole launches.
function uncertainty(launches) {
  if (launches.length < 2) return null;
  let seed = 1297;
  const precision = [], recall = [];
  for (let draw = 0; draw < 1000; draw++) {
    let events = 0, warnings = 0, hits = 0;
    for (let i = 0; i < launches.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const launch = launches[Math.floor(seed / 4294967296 * launches.length)];
      events += launch.events;
      warnings += launch.warnings;
      hits += launch.leads.length;
    }
    if (warnings) precision.push(hits / warnings);
    if (events) recall.push(hits / events);
  }
  // [Sync] Extract the lower and upper limits from the resampled results.
  const bounds = values => {
    values.sort((a,b) => a-b);
    return values.length ? [quantile(values,.025),quantile(values,.975)] : null;
  };
  return {method:'launch-percentile-bootstrap', draws:1000, precision:bounds(precision), recall:bounds(recall)};
}

// [Sync] Combine event counts, false alarms and warning times across launches.
function summarize(set, isWarning) {
  const results = set.map(launch => evaluateLaunch(launch, isWarning));
  // [Sync] Add the selected measurement across all launch results.
  const sum = field => results.reduce((total, r) => total+r[field],0);
  const leads = results.flatMap(r => r.leads).sort((a,b) => a-b);
  const matched = leads.length, events = sum('events'), warnings = sum('warnings');
  const normalHours = sum('normalSeconds') / 3600;
  return {
    events, excluded:sum('excluded'), warnings, matched, windows:sum('windows'), positives:sum('positives'),
    sessions:set.length, launches:set.map(s => s.id), normalHours,
    precision:warnings ? matched/warnings : null, recall:events ? matched/events : null,
    f1:events+warnings ? 2*matched/(events+warnings) : null,
    falseAlertsPerNormalHour:normalHours ? (warnings-matched)/normalHours : null,
    medianLeadSeconds:quantile(leads,.5),
    leadSeconds:{p10:quantile(leads,.1),p50:quantile(leads,.5),p90:quantile(leads,.9)},
    uncertainty95:uncertainty(results)
  };
}

// [Sync] Compare the fitted model with both baselines on the same observations.
export function evaluateSplit(set, model) {
  const threshold = model.threshold;
  return {
    ...summarize(set, row => score(row.x, model).score >= threshold),
    baselines:{
      trend:summarize(set, row => score(row.x, null).score >= threshold),
      // A threshold alarm sounds at a crossing. An ongoing crossing gets no early-warning credit.
      currentCondition:summarize(set, row => row.x[0] > 2 || row.x[1] > 50)
    }
  };
}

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
