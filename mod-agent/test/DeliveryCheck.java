package edu.petra.igso.mods;  // Places this class in the Java package edu.petra.igso.mods.

import com.sun.net.httpserver.HttpServer;  // Use HttpServer from com.sun.net.httpserver.
import java.net.InetSocketAddress;  // Use InetSocketAddress from java.net.
import java.nio.charset.StandardCharsets;  // Use StandardCharsets from java.nio.charset.
import java.nio.file.Files;  // Use Files from java.nio.file.
import java.nio.file.Path;  // Use Path from java.nio.file.
import java.util.List;  // Use List from java.util.
// Use thread-safe storage for java.util.concurrent.CopyOnWriteArrayList; so callback results are visible to the test.
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;  // Use CountDownLatch from java.util.concurrent.
import java.util.concurrent.TimeUnit;  // Use TimeUnit from java.util.concurrent.

public final class DeliveryCheck {  // Group the checks for DeliveryCheck in this class.
    public static void main(String[] args) throws Exception {  // Start this check when Java runs the class from the command line.
        String id = "11111111-2222-4333-8444-555555555555";  // Sets id to "11111111-2222-4333-8444-555555555555".
        String key = "a".repeat(64);  // Sets key to "a".repeat(64).
        // Sets collector to HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0).
        HttpServer collector = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        CountDownLatch started = new CountDownLatch(1);  // Sets started to new CountDownLatch(1).
        CountDownLatch queued = new CountDownLatch(1);  // Sets queued to new CountDownLatch(1).
        CountDownLatch received = new CountDownLatch(122);  // Sets received to new CountDownLatch(122).
        List<String> bodies = new CopyOnWriteArrayList<>();  // Use thread-safe storage for bodies so callback results are visible to the test.
        List<String> headers = new CopyOnWriteArrayList<>();  // Use thread-safe storage for headers so callback results are visible to the test.
        collector.createContext("/telemetry", exchange -> {  // Calls collector.createContext in main() with "/telemetry", exchange -> {.
            try {  // Start the operation whose errors are handled below.
                // Calls bodies.add in main() with new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8.
                bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                // Calls headers.add in main() with exchange.getRequestHeaders().getFirst("Authorization".
                headers.add(exchange.getRequestHeaders().getFirst("Authorization"));
                int request = bodies.size();  // Sets request to bodies.size().
                if (request == 1) {  // Checks (request == 1) before continuing this branch.
                    started.countDown();  // Calls started.countDown in main() with no arguments.
                    // Checks (!queued.await(5, TimeUnit.SECONDS)) and reports a failed check if it holds.
                    if (!queued.await(5, TimeUnit.SECONDS)) throw new AssertionError("Producer timed out");
                }  // End this block in main().
                // Calls exchange.getResponseHeaders in main() with ).set("X-IGSO-Interval","4".
                exchange.getResponseHeaders().set("X-IGSO-Interval","4");
                // Calls exchange.getResponseHeaders in main() with ).set("X-IGSO-Distance","test permit".
                exchange.getResponseHeaders().set("X-IGSO-Distance","test permit");
                // Calls exchange.sendResponseHeaders in main() with request == 1 ? 503 : 201, -1.
                exchange.sendResponseHeaders(request == 1 ? 503 : 201, -1);
                received.countDown();  // Calls received.countDown in main() with no arguments.
            } catch (InterruptedException stopped) {  // Handles a failure from the previous operation in main().
                Thread.currentThread().interrupt();  // Calls Thread.currentThread in main() with ).interrupt(.
            } finally {  // Starts cleanup that runs even if the preceding step failed.
                exchange.close();  // Calls exchange.close in main() with no arguments.
            }  // End this block in main().
        });  // End the callback in main().
        collector.start();  // Calls collector.start in main() with no arguments.
        Path file = Files.createTempFile("igso-test-", ".properties");  // Sets file to Files.createTempFile("igso-test-", ".properties").
        try {  // Start the operation whose errors are handled below.
            // Calls Files.writeString in main() with file, "endpoint=http://127.0.0.1:" + collector.getAddress().getPort() +.
            Files.writeString(file, "endpoint=http://127.0.0.1:" + collector.getAddress().getPort() +
                    // Write the local telemetry path and connection fields into the test configuration.
                    "/telemetry\nserver-id=" + id + "\nagent-key=" + key + "\ninterval-seconds=2\n");
            // Starts an operation whose failures or cleanup are handled below.
            try (TelemetrySender delivery = new TelemetrySender(new LinkSettings(file))) {
                // Sets original to "{\"sampleId\":\"" + id + "\",\"timestamp\":\"2026-01-01T00:00:00Z\"}".
                String original = "{\"sampleId\":\"" + id + "\",\"timestamp\":\"2026-01-01T00:00:00Z\"}";
                delivery.offer(original);  // Calls delivery.offer in main() with original.
                // Checks (!started.await(8, TimeUnit.SECONDS)) and reports a failed check if it holds.
                if (!started.await(8, TimeUnit.SECONDS)) throw new AssertionError("No sample reached the collector");
                // Repeats the block for int i = 1; i <= 125; i++) delivery.offer(Integer.toString(i));.
                for (int i = 1; i <= 125; i++) delivery.offer(Integer.toString(i));
                queued.countDown();  // Calls queued.countDown in main() with no arguments.
                // Checks (!received.await(22, TimeUnit.SECONDS)) and reports a failed check if it holds.
                if (!received.await(22, TimeUnit.SECONDS)) throw new AssertionError("Backlog did not drain");
                // Checks (!bodies.get(0).equals(original) || !bodies.get(1).equals(original)) before continuing this branch.
                if (!bodies.get(0).equals(original) || !bodies.get(1).equals(original))
                    // Stops this path with throw new AssertionError("Retry changed the sample").
                    throw new AssertionError("Retry changed the sample");
                for (int i = 2; i < bodies.size(); i++) {  // Repeats the block for int i = 2; i < bodies.size(); i++).
                    // Checks (!bodies.get(i).equals(Integer.toString(i + 4))) before continuing this branch.
                    if (!bodies.get(i).equals(Integer.toString(i + 4)))
                        // Stops this path with throw new AssertionError("Unexpected sample order after overflow").
                        throw new AssertionError("Unexpected sample order after overflow");
                }  // End this block in main().
                // Checks (delivery.interval!=4 || delivery.instruction.get()!=null) and reports a failed check if it holds.
                if (delivery.interval!=4 || delivery.instruction.get()!=null) throw new AssertionError("Legacy policy or cadence");
                // Checks (headers.stream().anyMatch(header -> !("Bearer " + key).equals(header))) before continuing this branch.
                if (headers.stream().anyMatch(header -> !("Bearer " + key).equals(header)))
                    // Stops this path with throw new AssertionError("Missing server credentials").
                    throw new AssertionError("Missing server credentials");
            }  // End this block in main().
            // Reports the operation result — "Retry preserved ID and timestamp; the newest 120 queued samples arrived in order.".
            System.out.println("Retry preserved ID and timestamp; the newest 120 queued samples arrived in order.");
        } finally {  // Starts cleanup that runs even if the preceding step failed.
            queued.countDown();  // Calls queued.countDown in main() with no arguments.
            collector.stop(0);  // Calls collector.stop in main() with 0.
            Files.deleteIfExists(file);  // Calls Files.deleteIfExists in main() with file.
        }  // End this block in main().
    }  // End this block in main().
}  // End this block in main().
