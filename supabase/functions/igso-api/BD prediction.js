// Load the weights and scaling values exported by the offline training script.
import model from './crash-model.json' with { type: 'json' };  // Import model from crash-model.json.

// Convert the five-second spacing used during training to timestamp units.
const stepMs = model.stepSeconds * 1000;  // Set stepMs to model.stepSeconds times 1000.
// Map a raw output to a value between zero and one. Clamping keeps the exponential bounded.
// [Sync] Map a bounded model input to a score between zero and one.
const sigmoid = x => 1 / (1 + Math.exp(-Math.max(-60, Math.min(60, x))));

// Rows of each saved Keras matrix correspond to inputs, columns to outputs.
// [Sync] Accumulate weighted inputs into the recurrent model’s output vector.
function addProjection(output, input, weights) {
  // Take one feature from the input vector at a time.
  for (let i = 0; i < input.length; i++) {  // Run the loop while i is below input.length. Set i to 0.
    // This row holds the connections leaving the current feature.
    const row = weights[i];  // Set row to weights[i].
    // Add its weighted contribution to every destination unit.
    // Run the loop while j is below output.length. Set j to 0. Add to output[j] using input[i] times row[j].
    for (let j = 0; j < output.length; j++) output[j] += input[i] * row[j];
  }  // End this block in addProjection().
}  // End this block in addProjection().

// Run a complete sequence through the saved LSTM and its output layers.
// [Sync] Run the crash model over an ordered sequence of measurements.
function scoreWindow(window) {
  // The recurrent matrix has one row for each memory unit.
  const units = model.recurrentKernel.length;  // Set units to model.recurrentKernel.length.
  // Start a new window with empty long-term memory.
  const memory = new Float64Array(units);  // Set memory to a new Float64Array instance initialized with units.
  // The hidden vector carries the previous step’s visible output.
  const hidden = new Float64Array(units);  // Set hidden to a new Float64Array instance initialized with units.
  // Process the observations in chronological order.
  for (const sample of window) {  // Iterate over window, binding each element to sample. Declare sample for later assignment.
    // Keep the training field order and scale each measurement using the training statistics.
    // Set normalized to model.fields.map(a callback receiving field, i). Transform each entry on model.fields using a callback receiving field, i.
    const normalized = model.fields.map((field, i) => (sample[field] - model.mean[i]) / model.scale[i]);
    // Copy the learned biases so updates leave the saved model unchanged.
    const gates = model.gateBias.slice();  // Set gates to model.gateBias.slice(). Take a portion of the sequence on model.gateBias.
    // Add the influence of the current measurements to the gates.
    addProjection(gates, normalized, model.inputKernel);  // Call addProjection with gates, normalized, model.inputKernel.
    // Add the influence of the preceding hidden state.
    addProjection(gates, hidden, model.recurrentKernel);  // Call addProjection with gates, hidden, model.recurrentKernel.
    // Keras stores the input, forget, candidate and output gates in this order.
    for (let j = 0; j < units; j++) {  // Run the loop while j is below units. Set j to 0.
      // The forget gate retains part of the old memory and the input gate admits a new candidate.
      // Set memory[j] to sigmoid(gates[units+j]) times memory[j] plus sigmoid(gates[j]) times Math.tanh(gates[2*units+j]).
      memory[j] = sigmoid(gates[units+j]) * memory[j] + sigmoid(gates[j]) * Math.tanh(gates[2*units+j]);
      // The output gate decides how much of that memory the next step can see.
      hidden[j] = sigmoid(gates[3*units+j]) * Math.tanh(memory[j]);  // Set hidden[j] to sigmoid(gates[3*units+j]) times Math.tanh(memory[j]).
    }  // End this block in scoreWindow().
  }  // End this block in scoreWindow().
  // Prepare the biases for the dense layer that follows the final time step.
  const features = model.hiddenBias.slice();  // Set features to model.hiddenBias.slice(). Take a portion of the sequence on model.hiddenBias.
  // Project the last hidden state into the features used by the classifier.
  addProjection(features, hidden, model.hiddenKernel);  // Call addProjection with features, hidden, model.hiddenKernel.
  // Start the classifier with its learned intercept.
  let score = model.outputBias;  // Set score to model.outputBias.
  // The ReLU keeps positive features, then the output weights combine them into one value.
  // Run the loop while i is below features.length. Set i to 0. Add to score using Math.max(0, features[i]) times model.outputKernel[i].
  for (let i = 0; i < features.length; i++) score += Math.max(0, features[i]) * model.outputKernel[i];
  // Convert the final value into the experimental risk score.
  return sigmoid(score);  // Return sigmoid(score) to the caller.
}  // End this block in scoreWindow().

// Decide whether one server has enough current readings to calculate a forecast.
// [Sync] Check the reading window and calculate crash risk and contributing signals.
export function predictServerRisk(readings, server, now = Date.now()) {
  // Include the model identity, horizon and required number of steps with each status.
  // Set info to an object with modelVersion, horizonMinutes, required.
  const info = { modelVersion: model.version, horizonMinutes: model.horizonMinutes, required: model.steps };
  // An inactive server or an empty history cannot produce a live forecast.
  // Run this branch if the negation of server.online or the negation of readings.length. Return an object with info, state to the caller.
  if (!server?.online || !readings.length) return { ...info, state: 'offline' };
  // Use the newest sample as the endpoint of the input sequence.
  const last = readings.at(-1);  // Set last to readings.at(the negative of 1). Read an entry at the index on readings using the negative of 1.
  // Convert its timestamp to milliseconds for age and spacing checks.
  const end = Date.parse(last.timestamp);  // Set end to Date.parse(last.timestamp). Parse the argument on Date using last.timestamp.
  // Use the interval reported by the connector when judging freshness.
  const interval = last.intervalSeconds;  // Set interval to last.intervalSeconds.
  // Reject invalid intervals, stale readings and a clock more than five seconds ahead.
  // Run this branch if logical expression or interval>5 or the negation of Number.isFinite(…) or now minus end is at least 3000 times interval or end minus now is above 5000.
  if (!Number.isInteger(interval) || interval < 1 || interval > 5 || !Number.isFinite(end) ||
      now - end >= 3000 * interval || end - now > 5000) return { ...info, state: 'offline' };  // Return an object with info, state to the caller.
  // Compare the running game with the server selected in Settings.
  // Run this branch if server.loader differs in type or value from last.platform or server.minecraftVersion and server.minecraftVersion differs in type or value from last.m….
  if (server.loader !== last.platform || (server.minecraftVersion && server.minecraftVersion !== last.minecraftVersion)) {
    // Explain a configuration mismatch without publishing a score.
    return { ...info, state: 'version_mismatch' };  // Return an object with info, state to the caller.
  }  // End this block in predictServerRisk().

  // Start a fresh window after a gap, a change of configuration, or a missing measurement.
  const recent = [];  // Set recent to an empty array.
  // Track the time of the next newer sample as we walk backwards.
  let next = end;  // Set next to end.
  // Scan backwards only as far as the model needs.
  for (let i = readings.length - 1; i >= 0; i--) {  // Run the loop while i is at least 0. Set i to readings.length minus 1.
    // Read the candidate sample from the current server’s history.
    const row = readings[i];  // Set row to readings[i].
    // Parse its capture time rather than its upload time.
    const time = Date.parse(row.timestamp);  // Set time to Date.parse(row.timestamp). Parse the argument on Date using row.timestamp.
    // End the sequence on reversed time, a long gap, a settings change or an invalid metric.
    // Run this branch if logical expression or row.worldSession!==last.worldSession or row.minecraftVersion differs in type or value from last.minecraftVersion or row.interva….
    if (!Number.isFinite(time) || (recent.length && time >= next) ||
        // Combine the surrounding condition with next-time > interval*1600 + 250 || row.platform !== last.platform ||.
        next-time > interval*1600 + 250 || row.platform !== last.platform ||
        // Combine the surrounding condition with row.worldSession !== last.worldSession || row.minecraftVersion !== last.minecraftVersion || row.intervalSeconds !== interval ||.
        row.worldSession !== last.worldSession || row.minecraftVersion !== last.minecraftVersion || row.intervalSeconds !== interval ||
        !model.fields.every(key => Number.isFinite(row[key]))) break;  // Exit the current loop or switch at this point.
    // Keep the accepted measurement and its parsed time together.
    recent.push({ time, row });  // Append to the array on recent using an object with time, row.
    // Compare the next candidate with this timestamp.
    next = time;  // Set next to time.
    // Stop once the sequence covers the oldest required grid point.
    // Run this branch if time is at most end minus model.steps minus 1 times stepMs. Exit the current loop or switch at this point.
    if (time <= end - (model.steps - 1)*stepMs) break;
  }  // End this block in predictServerRisk().
  // Count the five-second grid points covered by the continuous observations.
  // Set available to Math.min(model.steps, 1 plus Math.floor(end-next/stepMs)) when recent.length, otherwise 0.
  const available = recent.length ? Math.min(model.steps, 1 + Math.floor((end-next)/stepMs)) : 0;
  // Report progress while the model waits for a complete window.
  // Run this branch if available is below model.steps. Return an object with info, state, available to the caller.
  if (available < model.steps) return { ...info, state: 'collecting', available };

  // Agents can send every 1–5 seconds. Choose the nearest measured row to each training timestamp.
  recent.reverse();  // Call recent.reverse without arguments.
  // Build the model input with one measured row per grid point.
  const window = [];  // Set window to an empty array.
  // Begin the nearest-sample search at the oldest available observation.
  let index = 0;  // Set index to 0.
  // Visit every target time in order, including the newest reading.
  for (let n = 0; n < model.steps; n++) {  // Run the loop while n is below model.steps. Set n to 0.
    // Count back from the latest observation in steps of the learned spacing.
    const time = end - (model.steps-1-n)*stepMs;  // Set time to end minus model.steps minus 1 minus n times stepMs.
    // Advance only while the following measurement is closer to the target time.
    // Repeat the loop while index plus 1 is below recent.length and Math.abs(recent[index+1].time minus time) is below Math.abs(recent[index].time minus time).
    while (index+1 < recent.length && Math.abs(recent[index+1].time-time) < Math.abs(recent[index].time-time)) index++;
    // Use the actual measurement at that position.
    window.push(recent[index].row);  // Append to the array on window using recent[index].row.
  }  // End this block in predictServerRisk().
  // Calculate the score from the completed sequence.
  const score = scoreWindow(window);  // Set score to scoreWindow(window).
  // Convert the owner’s threshold percentage to the scale of the model output.
  const threshold = server.threshold / 100;  // Set threshold to server.threshold divided by 100.
  // Store the score, its comparison with the threshold and the source timestamp together.
  // Compare the score with each signal held at its training mean across the same window.
  // Set signals to model.fields.map(…).sort(a callback receiving a, b) when score is at least threshold, otherwise an empty array.
  const signals=score>=threshold?model.fields.map((name,i)=>({name,value:last[name],
    // Set the contribution field to score minus scoreWindow(window.map(a callback receiving r)).
    contribution:score-scoreWindow(window.map(r=>({...r,[name]:model.mean[i]})))})).sort((a,b)=>b.contribution-a.contribution):[];
  // Return an object with info, state, score, threshold, elevated, observedAt, generatedAt and 2 more to the caller.
  return { ...info, state: 'ready', score, threshold, elevated: score >= threshold, observedAt: last.timestamp,
    // Set the generatedAt field to new expression.toISOString().
    generatedAt:new Date(now).toISOString(),interpretation:'Experimental crash score',signals };
}  // End this block in predictServerRisk().
// ◆ Feature | Run the crash LSTM and measure how each input changes the score.
