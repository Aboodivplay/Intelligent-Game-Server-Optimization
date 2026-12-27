package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import java.io.IOException;  // Use IOException from java.io.
import java.io.OutputStream;  // Use OutputStream from java.io.
import java.net.HttpURLConnection;  // Use HttpURLConnection from java.net.
import java.nio.charset.StandardCharsets;  // Use StandardCharsets from java.nio.charset.
import java.util.concurrent.ArrayBlockingQueue;  // Use ArrayBlockingQueue from java.util.concurrent.
import java.util.concurrent.TimeUnit;  // Use TimeUnit from java.util.concurrent.

/** Sends snapshots on a worker so a slow dashboard cannot delay a game tick. */
final class TelemetrySender implements AutoCloseable {  // Declare the TelemetrySender class.
    // Declare LOG and initialize it with System.getLogger("IGSO"). Invoke System.getLogger.
    private static final System.Logger LOG = System.getLogger("IGSO");
    private final LinkSettings settings;  // Keep settings as a field of type LinkSettings.
    // Declare waiting and initialize it with new ArrayBlockingQueue<>(120). Construct a new ArrayBlockingQueue<> instance.
    private final ArrayBlockingQueue<String> waiting = new ArrayBlockingQueue<>(120);
    private final Thread worker;  // Keep worker as a field of type Thread.
    private volatile boolean running = true;  // Declare running and initialize it with true.
    private long nextWarning;  // Keep nextWarning as a field of type long.
    volatile int interval;  // Declare interval with the declared Java type.
    // Declare slowLink and initialize it with new java.util.concurrent.atomic.AtomicBoolean(). Construct a new java.util.concurrent.atomic.AtomicBoolean instance.
    final java.util.concurrent.atomic.AtomicBoolean slowLink = new java.util.concurrent.atomic.AtomicBoolean();
    // Use thread-safe storage for instruction so callback results are visible to the test.
    final java.util.concurrent.atomic.AtomicReference<String> instruction=new java.util.concurrent.atomic.AtomicReference<>();

    // [Sync] Initialize the queue and start the background delivery thread.
    TelemetrySender(LinkSettings settings) {
        this.settings = settings;  // Update this.settings = settings.
        interval=settings.seconds;  // Update interval = settings.seconds.
        worker = new Thread(this::run, "igso-delivery");  // Update worker = new Thread(this::run, "igso-delivery"). Construct a new Thread instance.
        worker.setDaemon(true);  // Invoke worker.setDaemon.
        worker.start();  // Start the worker thread (worker.start).
    }  // End this block in TelemetrySender().

    // [Sync] Enqueue a sample without waiting for HTTP and discard the oldest entry if full.
    void offer(String json) {
        if (!running || waiting.offer(json)) return;  // Return if stopped or if the queue accepted the sample.
        // Keep recent readings when an outage fills the queue.
        waiting.poll();  // Remove the oldest sample still waiting.
        waiting.offer(json);  // Try to enqueue the new sample in the freed slot.
        warn("Telemetry queue full. Dropped the oldest waiting sample.");  // Record that the full queue dropped a waiting sample.
    }  // End this block in offer().

    // [Sync] Limit repeated warnings from the delivery worker.
    private synchronized void warn(String message) {
        long now = System.nanoTime();  // Declare now and initialize it with System.nanoTime(). Invoke System.nanoTime.
        // Handle the case where (nextWarning != 0 && now - nextWarning < 0). Exit this method immediately.
        if (nextWarning != 0 && now - nextWarning < 0) return;
        LOG.log(System.Logger.Level.WARNING, message);  // Invoke LOG.log.
        nextWarning = now + TimeUnit.MINUTES.toNanos(1);  // Update nextWarning = now + TimeUnit.MINUTES.toNanos(1). Invoke TimeUnit.MINUTES.toNanos.
    }  // End this block in warn().

    // [Sync] Send one diagnostic payload and return the HTTP status.
    static int post(LinkSettings settings, byte[] payload) throws IOException {
        return send(settings,payload,null);  // Return send(settings, payload, null) to the caller. Invoke send.
    }  // End this block in post().

    // [Sync on worker] Perform a blocking HTTP exchange and capture any returned instruction.
    private static int send(LinkSettings settings, byte[] payload, TelemetrySender receiver) throws IOException {
        // Declare connection and initialize it with (HttpURLConnection)settings.endpoint.toURL().openConnection(). Invoke settings.endpoint.toURL().openConnection.
        HttpURLConnection connection = (HttpURLConnection) settings.endpoint.toURL().openConnection();
        try {  // Start the operation whose errors are handled below.
            connection.setRequestMethod("POST");  // Invoke connection.setRequestMethod.
            connection.setConnectTimeout(3000);  // Invoke connection.setConnectTimeout.
            connection.setReadTimeout(4000);  // Invoke connection.setReadTimeout.
            // The credential belongs only to the endpoint the owner configured.
            connection.setInstanceFollowRedirects(false);  // Invoke connection.setInstanceFollowRedirects.
            connection.setDoOutput(true);  // Invoke connection.setDoOutput.
            connection.setRequestProperty("Content-Type", "application/json");  // Invoke connection.setRequestProperty.
            connection.setRequestProperty("Authorization", "Bearer " + settings.agentKey);  // Invoke connection.setRequestProperty.
            connection.setFixedLengthStreamingMode(payload.length);  // Invoke connection.setFixedLengthStreamingMode.
            // Start the protected operation and close the declared resources on exit. Declare body and initialize it with connection.getOutputStream().
            try (OutputStream body = connection.getOutputStream()) {
                body.write(payload);  // Write the supplied data (body.write).
            }  // End this block in send().
            // Declare status and initialize it with connection.getResponseCode(). Read the HTTP response status (connection.getResponseCode).
            int status=connection.getResponseCode();
            // Handle the case where (status >= 200 && status < 300 && receiver != null && receiver.running).
            if (status>=200 && status<300 && receiver!=null && receiver.running) {
                // Declare period and initialize it with connection.getHeaderField("X-IGSO-Interval"). Invoke connection.getHeaderField.
                String period=connection.getHeaderField("X-IGSO-Interval");
                // Handle the case where (period != null && period.matches("[1-5]")). Invoke period.matches.
                if (period!=null && period.matches("[1-5]")) {
                    receiver.interval=Integer.parseInt(period);  // Update receiver.interval = Integer.parseInt(period). Invoke Integer.parseInt.
                    receiver.slowLink.set(false);  // Invoke receiver.slowLink.set.
                // Handle the case where (receiver.interval == 1 && receiver.waiting.size() >= 5). Invoke receiver.waiting.size.
                } else if (receiver.interval == 1 && receiver.waiting.size() >= 5) {
                    receiver.slowLink.set(true);  // Invoke receiver.slowLink.set.
                }  // End this block in send().
                // Declare action and initialize it with connection.getHeaderField("X-IGSO-Distance"). Invoke connection.getHeaderField.
                String action=connection.getHeaderField("X-IGSO-Distance");
                // Handle the case where (settings.hostPaired && action != null && action.length() <= 220). Invoke action.length.
                if (settings.hostPaired && action!=null && action.length()<=220) receiver.instruction.set(action);
            }  // End this block in send().
            return status;  // Return status to the caller.
        } finally {  // Supply } finally { as part of send.
            connection.disconnect();  // Release the HTTP connection (connection.disconnect).
        }  // End this block in send().
    }  // End this block in send().

    // [Sync on worker] Drain the queue on the worker thread and retry the same payload when needed.
    private void run() {
        boolean announced = false;  // Declare announced and initialize it with false.
        try {  // Start the operation whose errors are handled below.
            while (running) {  // Repeat the loop while (running).
                // Encode once. A retry must keep the original sample ID and capture time.
                // Declare payload and initialize it with waiting.take().getBytes(StandardCharsets.UTF_8). Encode the string using the selected character set (waiting.take().getBytes).
                byte[] payload = waiting.take().getBytes(StandardCharsets.UTF_8);
                int delay = 1;  // Declare delay and initialize it with 1.
                while (running) {  // Repeat the loop while (running).
                    int status = -1;  // Declare status and initialize it with -1.
                    try {  // Start the operation whose errors are handled below.
                        status = send(settings, payload, this);  // Update status = send(settings, payload, this). Invoke send.
                    // Handle IOException unavailable from the protected operation. Declare unavailable with the declared Java type.
                    } catch (IOException unavailable) {
                        // A timeout can also mean that only the acknowledgement was lost.
                    }  // End this block in run().
                    if (status >= 200 && status < 300) {  // Handle the case where (status >= 200 && status < 300).
                        // Handle the case where (!announced). Invoke LOG.log.
                        if (!announced) LOG.log(System.Logger.Level.INFO, "IGSO connection established. First sample accepted.");
                        announced = true;  // Update announced = true.
                        break;  // Exit the loop or switch.
                    }  // End this block in run().
                    // Handle the case where (status == 401 || status == 403 || status == 409).
                    if (status == 401 || status == 403 || status == 409) {
                        LOG.log(System.Logger.Level.WARNING, "IGSO connection rejected (HTTP " + status  // Invoke LOG.log.
                                // Combine the surrounding condition with + "). Check the key and loader in the dashboard, then reopen the world.").
                                + "). Check the key and loader in the dashboard, then reopen the world.");
                        return;  // Exit run() without returning a value.
                    }  // End this block in run().
                    // Handle the case where (status >= 300 && status < 500 && status != 408 && status != 429).
                    if (status >= 300 && status < 500 && status != 408 && status != 429) {
                        warn("IGSO endpoint rejected this sample (HTTP " + status + ").");  // Record a rate-limited warning (warn).
                        break;  // Exit the loop or switch.
                    }  // End this block in run().
                    warn("IGSO endpoint unavailable. Queued measurements will retry.");  // Record a rate-limited warning (warn).
                    TimeUnit.SECONDS.sleep(delay);  // Invoke TimeUnit.SECONDS.sleep.
                    delay = Math.min(8, delay * 2);  // Update delay = Math.min(8, delay * 2). Invoke Math.min.
                }  // End this block in run().
            }  // End this block in run().
        // Handle InterruptedException stopping from the protected operation. Declare stopping with the declared Java type.
        } catch (InterruptedException stopping) {
            Thread.currentThread().interrupt();  // Interrupt the worker thread (Thread.currentThread().interrupt). Invoke Thread.currentThread.
        // Handle RuntimeException unavailable from the protected operation. Declare unavailable with the declared Java type.
        } catch (RuntimeException unavailable) {
            LOG.log(System.Logger.Level.WARNING, "IGSO sender stopped. Check network access and reopen the world.");  // Invoke LOG.log.
        } finally {  // Supply } finally { as part of run.
            running = false;  // Update running = false.
            waiting.clear();  // Invoke waiting.clear.
        }  // End this block in run().
    }  // End this block in run().

    // [Sync] Interrupt delivery and clear the waiting queue.
    @Override public void close() {
        running = false;  // Update running = false.
        worker.interrupt();  // Interrupt the worker thread (worker.interrupt).
        waiting.clear();  // Invoke waiting.clear.
    }  // End this block in close().
}  // End this block in close().
// ★ Core | Queue readings off the tick thread and retry delivery with the same sample ID.
