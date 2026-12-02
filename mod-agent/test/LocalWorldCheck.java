package edu.petra.igso.check;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;

public final class LocalWorldCheck implements FabricClientGameTest {
    @Override public void runTest(ClientGameTestContext context) {
        try {
            checkWorld(context);
        } catch (Exception error) {
            throw new AssertionError("Local world did not connect", error);
        }
    }

    private void checkWorld(ClientGameTestContext context) throws Exception {
        // This runs in the build's disposable game directory with a private loopback receiver.
        Path config = Path.of("config", "igso.properties");
        if (Files.exists(config)) throw new IllegalStateException("Expected a clean game directory");
        String serverId = UUID.randomUUID().toString();
        String key = UUID.randomUUID().toString().replace("-", "").repeat(2);
        AtomicReference<JsonObject> observed = new AtomicReference<>();
        HttpServer receiver = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        receiver.createContext("/telemetry", exchange -> {
            try {
                String token = exchange.getRequestHeaders().getFirst("Authorization");
                if (!("Bearer " + key).equals(token)) {
                    exchange.sendResponseHeaders(401, -1);
                    return;
                }
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                JsonObject sample = JsonParser.parseString(body).getAsJsonObject();
                if (sample.get("players").getAsInt() >= 1) observed.set(sample);
                exchange.sendResponseHeaders(201, -1);
            } finally {
                exchange.close();
            }
        });
        receiver.start();
        try {
            Files.createDirectories(config.getParent());
            Files.writeString(config, "endpoint=http://127.0.0.1:" + receiver.getAddress().getPort()
                    + "/telemetry\nserver-id=" + serverId + "\nagent-key=" + key + "\ninterval-seconds=1\n");
            try (var world = context.worldBuilder().create()) {
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(45);
                while (observed.get() == null && System.nanoTime() < deadline) context.waitTick();
                JsonObject row = observed.get();
                if (row == null || !serverId.equals(row.get("serverId").getAsString())
                        || !"Fabric".equals(row.get("platform").getAsString())
                        || !"26.3".equals(row.get("minecraftVersion").getAsString())) {
                    throw new AssertionError("Missing authenticated Fabric 26.3 sample with a player");
                }
                for (String field : new String[]{"cpu", "memory", "tps", "mspt", "entities", "players"}) {
                    double value = row.get(field).getAsDouble();
                    if (!Double.isFinite(value) || value < 0) throw new AssertionError(field);
                }
                System.out.println("IGSO local-world check: authenticated sample received with a player and six metrics.");
            }
        } finally {
            receiver.stop(0);
            Files.deleteIfExists(config);
        }
    }
}
