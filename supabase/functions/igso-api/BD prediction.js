// Load the weights and scaling values exported by the offline training script.
import model from './crash-model.json' with { type: 'json' };

// Convert the five-second spacing used during training to timestamp units.
const stepMs = model.stepSeconds * 1000;
// Map a raw output to a value between zero and one. Clamping keeps the exponential bounded.
// [Sync] Map a bounded model input to a score between zero and one.
const sigmoid = x => 1 / (1 + Math.exp(-Math.max(-60, Math.min(60, x))));

// Rows of each saved Keras matrix correspond to inputs, columns to outputs.
// [Sync] Accumulate weighted inputs into the recurrent model’s output vector.
function addProjection(output, input, weights) {
  // Take one feature from the input vector at a time.
  for (let i = 0; i < input.length; i++) {
    // This row holds the connections leaving the current feature.
    const row = weights[i];
    // Add its weighted contribution to every destination unit.
    for (let j = 0; j < output.length; j++) output[j] += input[i] * row[j];
  }
}

// Run a complete sequence through the saved LSTM and its output layers.
// [Sync] Run the crash model over an ordered sequence of measurements.
function scoreWindow(window) {
  // The recurrent matrix has one row for each memory unit.
  const units = model.recurrentKernel.length;
  // Start a new window with empty long-term memory.
  const memory = new Float64Array(units);
  // The hidden vector carries the previous step’s visible output.
  const hidden = new Float64Array(units);
  // Process the observations in chronological order.
  for (const sample of window) {
    // Keep the training field order and scale each measurement using the training statistics.
    const normalized = model.fields.map((field, i) => (sample[field] - model.mean[i]) / model.scale[i]);
    // Copy the learned biases so updates leave the saved model unchanged.
    const gates = model.gateBias.slice();
    // Add the influence of the current measurements to the gates.
    addProjection(gates, normalized, model.inputKernel);
    // Add the influence of the preceding hidden state.
    addProjection(gates, hidden, model.recurrentKernel);
    // Keras stores the input, forget, candidate and output gates in this order.
    for (let j = 0; j < units; j++) {
      // The forget gate retains part of the old memory and the input gate admits a new candidate.
      memory[j] = sigmoid(gates[units+j]) * memory[j] + sigmoid(gates[j]) * Math.tanh(gates[2*units+j]);
      // The output gate decides how much of that memory the next step can see.
      hidden[j] = sigmoid(gates[3*units+j]) * Math.tanh(memory[j]);
    }
  }
  // Prepare the biases for the dense layer that follows the final time step.
  const features = model.hiddenBias.slice();
  // Project the last hidden state into the features used by the classifier.
  addProjection(features, hidden, model.hiddenKernel);
  // Start the classifier with its learned intercept.
  let score = model.outputBias;
  // The ReLU keeps positive features, then the output weights combine them into one value.
  for (let i = 0; i < features.length; i++) score += Math.max(0, features[i]) * model.outputKernel[i];
  // Convert the final value into the experimental risk score.
  return sigmoid(score);
}

// Decide whether one server has enough current readings to calculate a forecast.
// [Sync] Check the reading window and calculate crash risk and contributing signals.
export function predictServerRisk(readings, server, now = Date.now()) {
  // Include the model identity, horizon and required number of steps with each status.
  const info = { modelVersion: model.version, horizonMinutes: model.horizonMinutes, required: model.steps };
  // An inactive server or an empty history cannot produce a live forecast.
  if (!server?.online || !readings.length) return { ...info, state: 'offline' };
  // Use the newest sample as the endpoint of the input sequence.
  const last = readings.at(-1);
  // Convert its timestamp to milliseconds for age and spacing checks.
  const end = Date.parse(last.timestamp);
  // Use the interval reported by the connector when judging freshness.
  const interval = last.intervalSeconds;
  // Reject invalid intervals, stale readings and a clock more than five seconds ahead.
  if (!Number.isInteger(interval) || interval < 1 || interval > 5 || !Number.isFinite(end) ||
      now - end >= 3000 * interval || end - now > 5000) return { ...info, state: 'offline' };
  // Compare the running game with the server selected in Settings.
  if (server.loader !== last.platform || (server.minecraftVersion && server.minecraftVersion !== last.minecraftVersion)) {
    // Explain a configuration mismatch without publishing a score.
    return { ...info, state: 'version_mismatch' };
  }

  // Start a fresh window after a gap, a change of configuration, or a missing measurement.
  const recent = [];
  // Track the time of the next newer sample as we walk backwards.
  let next = end;
  // Scan backwards only as far as the model needs.
  for (let i = readings.length - 1; i >= 0; i--) {
    // Read the candidate sample from the current server’s history.
    const row = readings[i];
    // Parse its capture time rather than its upload time.
    const time = Date.parse(row.timestamp);
    // End the sequence on reversed time, a long gap, a settings change or an invalid metric.
    if (!Number.isFinite(time) || (recent.length && time >= next) ||
        next-time > interval*1600 + 250 || row.platform !== last.platform ||
        row.worldSession !== last.worldSession || row.minecraftVersion !== last.minecraftVersion || row.intervalSeconds !== interval ||
        !model.fields.every(key => Number.isFinite(row[key]))) break;
    // Keep the accepted measurement and its parsed time together.
    recent.push({ time, row });
    // Compare the next candidate with this timestamp.
    next = time;
    // Stop once the sequence covers the oldest required grid point.
    if (time <= end - (model.steps - 1)*stepMs) break;
  }
  // Count the five-second grid points covered by the continuous observations.
  const available = recent.length ? Math.min(model.steps, 1 + Math.floor((end-next)/stepMs)) : 0;
  // Report progress while the model waits for a complete window.
  if (available < model.steps) return { ...info, state: 'collecting', available };

  // Agents can send every 1–5 seconds. Choose the nearest measured row to each training timestamp.
  recent.reverse();
  // Build the model input with one measured row per grid point.
  const window = [];
  // Begin the nearest-sample search at the oldest available observation.
  let index = 0;
  // Visit every target time in order, including the newest reading.
  for (let n = 0; n < model.steps; n++) {
    // Count back from the latest observation in steps of the learned spacing.
    const time = end - (model.steps-1-n)*stepMs;
    // Advance only while the following measurement is closer to the target time.
    while (index+1 < recent.length && Math.abs(recent[index+1].time-time) < Math.abs(recent[index].time-time)) index++;
    // Use the actual measurement at that position.
    window.push(recent[index].row);
  }
  // Calculate the score from the completed sequence.
  const score = scoreWindow(window);
  // Convert the owner’s threshold percentage to the scale of the model output.
  const threshold = server.threshold / 100;
  // Store the score, its comparison with the threshold and the source timestamp together.
  // Compare the score with each signal held at its training mean across the same window.
  const signals=score>=threshold?model.fields.map((name,i)=>({name,value:last[name],
    contribution:score-scoreWindow(window.map(r=>({...r,[name]:model.mean[i]})))})).sort((a,b)=>b.contribution-a.contribution):[];
  return { ...info, state: 'ready', score, threshold, elevated: score >= threshold, observedAt: last.timestamp,
    generatedAt:new Date(now).toISOString(),interpretation:'Experimental crash score',signals };
}
// ◆ Feature | Run the crash LSTM and measure how each input changes the score.
