package edu.petra.igso.mods;

import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Sends snapshots on a worker so a slow dashboard cannot delay a game tick. */
final class TelemetrySender implements AutoCloseable {
    private static final System.Logger LOG = System.getLogger("IGSO");
    private final LinkSettings settings;
    private final ArrayBlockingQueue<String> waiting = new ArrayBlockingQueue<>(120);
    private final Thread worker;
    private volatile boolean running = true;
    private long nextWarning;
    volatile int interval;
    final java.util.concurrent.atomic.AtomicBoolean slowLink = new java.util.concurrent.atomic.AtomicBoolean();
    final java.util.concurrent.atomic.AtomicReference<String> instruction=new java.util.concurrent.atomic.AtomicReference<>();

    // [Sync] Initialize the queue and start the background delivery thread.
    TelemetrySender(LinkSettings settings) {
        this.settings = settings;
        interval=settings.seconds;
        worker = new Thread(this::run, "igso-delivery");
        worker.setDaemon(true);
        worker.start();
    }

    // [Sync] Enqueue a sample without waiting for HTTP and discard the oldest entry if full.
    void offer(String json) {
        if (!running || waiting.offer(json)) return;
        // Keep recent readings when an outage fills the queue.
        waiting.poll();
        waiting.offer(json);
        warn("Telemetry queue full. Dropped the oldest waiting sample.");
    }

    // [Sync] Limit repeated warnings from the delivery worker.
    private synchronized void warn(String message) {
        long now = System.nanoTime();
        if (nextWarning != 0 && now - nextWarning < 0) return;
        LOG.log(System.Logger.Level.WARNING, message);
        nextWarning = now + TimeUnit.MINUTES.toNanos(1);
    }

    // [Sync] Send one diagnostic payload and return the HTTP status.
    static int post(LinkSettings settings, byte[] payload) throws IOException {
        return send(settings,payload,null);
    }

    // [Sync on worker] Perform a blocking HTTP exchange and capture any returned instruction.
    private static int send(LinkSettings settings, byte[] payload, TelemetrySender receiver) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) settings.endpoint.toURL().openConnection();
        try {
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(3000);
            connection.setReadTimeout(4000);
            // The credential belongs only to the endpoint the owner configured.
            connection.setInstanceFollowRedirects(false);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Authorization", "Bearer " + settings.agentKey);
            connection.setFixedLengthStreamingMode(payload.length);
            try (OutputStream body = connection.getOutputStream()) {
                body.write(payload);
            }
            int status=connection.getResponseCode();
            if (status>=200 && status<300 && receiver!=null && receiver.running) {
                String period=connection.getHeaderField("X-IGSO-Interval");
                if (period!=null && period.matches("[1-5]")) {
                    receiver.interval=Integer.parseInt(period);
                    receiver.slowLink.set(false);
                } else if (receiver.interval == 1 && receiver.waiting.size() >= 5) {
                    receiver.slowLink.set(true);
                }
                String action=connection.getHeaderField("X-IGSO-Distance");
                if (settings.hostPaired && action!=null && action.length()<=220) receiver.instruction.set(action);
            }
            return status;
        } finally {
            connection.disconnect();
        }
    }

    // [Sync on worker] Drain the queue on the worker thread and retry the same payload when needed.
    private void run() {
        boolean announced = false;
        try {
            while (running) {
                // Encode once. A retry must keep the original sample ID and capture time.
                byte[] payload = waiting.take().getBytes(StandardCharsets.UTF_8);
                int delay = 1;
                while (running) {
                    int status = -1;
                    try {
                        status = send(settings, payload, this);
                    } catch (IOException unavailable) {
                        // A timeout can also mean that only the acknowledgement was lost.
                    }
                    if (status >= 200 && status < 300) {
                        if (!announced) LOG.log(System.Logger.Level.INFO, "IGSO connection established. First sample accepted.");
                        announced = true;
                        break;
                    }
                    if (status == 401 || status == 403 || status == 409) {
                        LOG.log(System.Logger.Level.WARNING, "IGSO connection rejected (HTTP " + status
                                + "). Check the key and loader in the dashboard, then reopen the world.");
                        return;
                    }
                    if (status >= 300 && status < 500 && status != 408 && status != 429) {
                        warn("IGSO endpoint rejected this sample (HTTP " + status + ").");
                        break;
                    }
                    warn("IGSO endpoint unavailable. Queued measurements will retry.");
                    TimeUnit.SECONDS.sleep(delay);
                    delay = Math.min(8, delay * 2);
                }
            }
        } catch (InterruptedException stopping) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException unavailable) {
            LOG.log(System.Logger.Level.WARNING, "IGSO sender stopped. Check network access and reopen the world.");
        } finally {
            running = false;
            waiting.clear();
        }
    }

    // [Sync] Interrupt delivery and clear the waiting queue.
    @Override public void close() {
        running = false;
        worker.interrupt();
        waiting.clear();
    }
}
// ★ Core | Queue readings off the tick thread and retry delivery with the same sample ID.
