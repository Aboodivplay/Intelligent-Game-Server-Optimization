// Check the measurement time even when the next network request is still pending.
// [Sync] Hide expired scores before the next network response arrives.
export function currentForecast(prediction, seconds=1, now=Date.now()){ // # Check the two cards against the same clock.
  for(const card of [prediction, prediction?.slowdown]){ // # Inspect both the crash score and the slowdown score.
    if(card?.state!=='ready') continue; // # A waiting card has no active score to expire.
    const age=now-Date.parse(card.observedAt); // # Measure age from the reading, not the browser's last refresh.
    if(!(age>=-1000 && age<3000*seconds)) return {state:'offline'}; // # Hide missing, future or stale scores together.
  } // # Finish checking the two timestamps.
  return prediction; // # Keep the scores only while their input is current.
} // # End the freshness check.

// Explain what the server has actually confirmed about a distance request.
// [Sync] Translate an action receipt into a readable execution result.
export function receiptMessage(action){ // # Translate the latest decision into a next step for the owner.
  if(!action) return 'No changes requested yet.'; // # A new world has no action history.
  if(action.status==='applied'){ // # Compare the recorded outcome with the requested setting.
    if(action.actual!==action.requested || !Number.isInteger(action.actual)) return 'Result unverified. Check the distance in Minecraft.'; // # Never infer a receipt from approval alone.
    return (action.kind==='restore'?'Restoration confirmed':'Reduction confirmed')+' at '+action.actual+' chunks.'; // # Show the value returned by the connector.
  } // # Finish handling a successful receipt.
  const messages={ // # Keep the wording tied to the current database state.
    proposed:'Review the before and after values before approving.', // # The owner still has a choice.
    approved:'Approved. Waiting for the server to request the change.', // # No permit has been sent yet.
    sent:'Sent to Minecraft. Waiting for a receipt.', // # Delivery does not prove the setting changed.
    unknown:'Receipt missing. Check Minecraft before trying again.', // # A timeout can hide a successful change.
    unconfirmed:'The launch ended without confirmation. Check the new launch.', // # A restart prevents confirmation of the old request.
    rejected:'Request rejected. No change was approved.', // # Explain the rejection.
    cancelled:'Request cancelled before dispatch.', // # Override or policy changes can cancel pending work.
    expired:'The approval window closed. Refresh before proposing another change.' // # Tell the owner how to recover.
  }; // # End the list of known results.
  return messages[action.status] ?? 'Check the reported value in Minecraft.'; // # Treat unfamiliar outcomes cautiously.
} // # End the receipt explanation.
// ◆ Feature | Hide stale scores and translate action receipts into readable outcomes.
