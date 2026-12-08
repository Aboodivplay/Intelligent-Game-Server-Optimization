package edu.petra.igso.mods;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.HexFormat;
import java.security.MessageDigest;
import java.util.Properties;
import java.util.concurrent.TimeUnit;
import net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents;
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
        AtomicReference<String> key = new AtomicReference<>();
        AtomicReference<String> shown = new AtomicReference<>();
        ClientReceiveMessageEvents.GAME.register((message, overlay) -> {
            var match = java.util.regex.Pattern.compile("[0-9A-Z]{5,7}(?:-[0-9A-F]{4}){4}").matcher(message.getString());
            if (match.find()) shown.set(match.group());
        });
        AtomicReference<JsonObject> observed = new AtomicReference<>();
        AtomicReference<JsonObject> crash = new AtomicReference<>();
        // Seed a legacy per-world link to exercise the upgrade that existing hosts use.
        AtomicReference<Path> legacy=new AtomicReference<>();
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents.SERVER_STARTED.register(server->{
            try {
                Path path=WorldPairing.configFor(server);
                Files.createDirectories(path.getParent());
                Files.writeString(path,"server-id="+serverId+"\nagent-key="+"0".repeat(64)+"\ninterval-seconds=2\nendpoint="+System.getProperty("igso.api.url")+"/telemetry\n");
                legacy.set(path);
            } catch(java.io.IOException e){throw new IllegalStateException(e);}
        });
        var commandResult = new java.util.concurrent.CompletableFuture<Integer>();
        var command = new java.util.concurrent.atomic.AtomicBoolean();
        var allowFinish = new java.util.concurrent.atomic.AtomicBoolean(true);
        AtomicReference<java.util.concurrent.CompletableFuture<Integer>> commandReply = new AtomicReference<>(commandResult);
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register(server -> {
            if (!command.getAndSet(false)) return;
            try {
                var host = server.getPlayerList().getPlayers().get(0);
                server.getPlayerList().op(host.nameAndId());
                var source = host.createCommandSourceStack();
                var dispatcher = server.getCommands().getDispatcher();
                var node = dispatcher.getRoot().getChild("igso");
                if (node == null || !node.canUse(source) ||
                        node.canUse(source.withSource(net.minecraft.commands.CommandSource.NULL))) {
                    throw new AssertionError("Invalid command visibility for host or substituted output");
                }
                commandReply.get().complete(dispatcher.execute("igso code", source));
            } catch (Throwable failure) { commandReply.get().completeExceptionally(failure); }
        });
        AtomicReference<JsonObject> card=new AtomicReference<>();
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register(server->{
            if(card.get()!=null)return;
            for(var level:server.getAllLevels())for(var player:level.players()){
                var p=PlayerMap.card(level,player,true);
                if(p.get("x").getAsInt()==player.getBlockX() && p.get("y").getAsInt()==player.getBlockY()
                  && p.get("z").getAsInt()==player.getBlockZ() && !p.has("terrain")
                  && "xaero-unavailable".equals(p.get("mapSource").getAsString())
                  && p.get("dimension").getAsString().equals("minecraft:overworld"))card.set(p);
            }
        });
        HttpServer receiver = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        receiver.createContext("/pairings/finish", exchange -> {
            try {
                String secret = exchange.getRequestHeaders().getFirst("Authorization").substring(7);
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                long minute = JsonParser.parseString(body).getAsJsonObject().get("minute").getAsLong();
                String code = Long.toString(minute, 36) + digest("igso-pair-v1/" + minute + "/" + secret).substring(0,16);
                if (!allowFinish.get() || shown.get() == null || !code.equalsIgnoreCase(shown.get().replace("-", ""))) {
                    exchange.sendResponseHeaders(202, -1);
                    return;
                }
                key.set(digest("igso-agent-v1/" + secret));
                byte[] reply = ("{\"serverId\":\"" + serverId + "\"}").getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, reply.length);
                exchange.getResponseBody().write(reply);
            } finally { exchange.close(); }
        });
        receiver.createContext("/telemetry", exchange -> {
            try {
                String token = exchange.getRequestHeaders().getFirst("Authorization");
                if (key.get() == null || !("Bearer " + key.get()).equals(token)) {
                    exchange.sendResponseHeaders(401, -1);
                    return;
                }
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                JsonObject sample = JsonParser.parseString(body).getAsJsonObject();
                if (sample.has("event")) crash.set(sample);
                else if (sample.get("players").getAsInt() >= 1) observed.set(sample);
                exchange.sendResponseHeaders(201, -1);
            } finally {
                exchange.close();
            }
        });
        receiver.start();
        try {
            System.setProperty("igso.api.url", "http://127.0.0.1:" + receiver.getAddress().getPort());
            try (var world = context.worldBuilder().create()) {
                if (shown.get() != null) throw new AssertionError("Unsolicited pairing announcement");
                commandReply.set(new java.util.concurrent.CompletableFuture<>());
                command.set(true);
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
                if(card.get()==null)throw new AssertionError("Missing terrain or XYZ in map card");
                if(legacy.get()==null || Files.exists(legacy.get().resolveSibling("host-upgrade.properties")))throw new AssertionError("Legacy pairing did not finish");
                Properties saved = new Properties();
                var visiblePlayers = row.getAsJsonObject("playerMap").getAsJsonArray("players");
                if (visiblePlayers.size()!=1) throw new AssertionError("Expected the paired host card");
                var ownerCard = visiblePlayers.get(0).getAsJsonObject();
                if (!ownerCard.get("host").getAsBoolean() || ownerCard.has("terrain")
                        || !ownerCard.has("x") || !ownerCard.has("y") || !ownerCard.has("z"))
                    throw new AssertionError("Owner card is missing coordinates or terrain");
                try (var configs = Files.walk(Path.of("config","igso-worlds"))) {
                    Path paired = configs.filter(p -> p.getFileName().toString().equals("igso.properties")).findFirst().orElseThrow();
                    try (var in = Files.newBufferedReader(paired)) { saved.load(in); }
                }
                // A completed chat pairing must enable the new policy and erase its temporary code.
                if (!"host-v1".equals(saved.getProperty("pairing-access")) || saved.containsKey("pairing-code")) throw new AssertionError("Missing host policy");
                // The live map must carry the same policy as the saved host config.
                if (!row.getAsJsonObject("playerMap").get("hostPaired").getAsBoolean()) throw new AssertionError("Missing host map flag");
                if (saved.containsKey("pairing-secret") || !serverId.equals(saved.getProperty("server-id"))
                        || !key.get().equals(saved.getProperty("agent-key"))) throw new AssertionError("Config was not linked");
                System.out.println("IGSO world pairing: owner chat code, automatic config and authenticated player telemetry passed.");
                if (row.get("intervalSeconds").getAsInt()!=2) throw new AssertionError("Existing cadence changed on renewal");
                Path adaptive=legacy.get().resolveSibling("cadence-test.properties");
                Properties slow=new Properties(); slow.putAll(saved); slow.setProperty("interval-seconds","1");
                try(var out=Files.newBufferedWriter(adaptive)){slow.store(out,"fixture");}
                LinkSettings before=new LinkSettings(adaptive);
                if(!WorldPairing.adaptInterval(adaptive,before) || new LinkSettings(adaptive).seconds!=3 ||
                        !new LinkSettings(adaptive).agentKey.equals(before.agentKey) ||
                        WorldPairing.adaptInterval(adaptive,before))throw new AssertionError("Adaptive config update failed");
                Files.delete(adaptive);
                // Advance this disposable world's cooldown to test a second request without a minute of idle ticks.
                saved.setProperty("pairing-command-at",Long.toString(System.currentTimeMillis()-61000));
                try (var out = Files.newBufferedWriter(legacy.get())) { saved.store(out,"fixture"); }
                commandReply.set(commandResult);
                String oldCode = shown.get();
                String oldKey = key.get();
                allowFinish.set(false);
                command.set(true);
                long limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
                while ((!commandResult.isDone() || oldCode.equals(shown.get())) && System.nanoTime() < limit) context.waitTick();
                if (!commandResult.isDone() || commandResult.join()!=1 || oldCode.equals(shown.get()))
                    throw new AssertionError("Host command did not issue a fresh code");
                Path pending = legacy.get().resolveSibling("host-upgrade.properties");
                Properties issued = new Properties();
                try (var input = Files.newBufferedReader(pending)) { issued.load(input); }
                long start = Long.parseLong(issued.getProperty("pairing-command-at"));
                if (WorldPairing.waitSeconds(pending,start)!=60 || WorldPairing.waitSeconds(pending,start+59999)!=1
                        || WorldPairing.waitSeconds(pending,start+60000)!=0)
                    throw new AssertionError("Incorrect regeneration boundary");
                var blocked = new java.util.concurrent.CompletableFuture<Integer>();
                commandReply.set(blocked);
                command.set(true);
                observed.set(null);
                limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
                while ((!blocked.isDone() || observed.get()==null) && System.nanoTime() < limit) context.waitTick();
                if (!blocked.isDone() || blocked.join()!=0 || observed.get()==null || !oldKey.equals(key.get()))
                    throw new AssertionError("Cooldown or existing telemetry interrupted");
                allowFinish.set(true);
                limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
                while ((oldKey.equals(key.get()) || Files.exists(pending)) && System.nanoTime() < limit) context.waitTick();
                if (oldKey.equals(key.get()) || Files.exists(pending) || WorldPairing.waitSeconds(legacy.get(),System.currentTimeMillis())<=0)
                    throw new AssertionError("Replacement pairing or saved cooldown failed");
                System.out.println("IGSO: private operator command, silent entry, cooldown and live re-pairing passed.");
                String clock = java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd_HH.mm.ss"));
                Path reports = Files.createDirectories(Path.of("crash-reports"));
                Files.writeString(reports.resolve("crash-"+clock+"-server.txt"),
                    "---- Minecraft Crash Report ----\nDescription: Ticking entity\n"
                    +"java.lang.IllegalArgumentException: Can't find attribute example:test_attribute\n"
                    +"\tat knot//example.mob.tick(Mob.java:10)\nA detailed walkthrough\n"
                    +"Entity Type: example:creature\nPlayer: private-example-value\n");
            }
            for (int i=0; i<100 && crash.get()==null; i++) Thread.sleep(100);
            JsonObject diagnostic=crash.get();
            if (diagnostic==null || diagnostic.toString().contains("private-example-value")
                || !"example:test_attribute".equals(diagnostic.get("missingAttribute").getAsString())
                || !"example:creature".equals(diagnostic.get("entityType").getAsString())
                || !"example.mob.tick".equals(diagnostic.getAsJsonArray("frames").get(0).getAsString()))
                throw new AssertionError("Missing sanitized crash evidence");
            System.out.println("IGSO: paired host position visible, authenticated crash excerpt received.");
        } finally {
            System.clearProperty("igso.api.url");
            receiver.stop(0);
            Files.deleteIfExists(config);
        }
    }

    private static String digest(String input) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }
}
