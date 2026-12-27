package edu.petra.igso.mods;  // Places this class in the Java package edu.petra.igso.mods.

import com.google.gson.JsonObject;  // Use JsonObject from com.google.gson.
import com.google.gson.JsonParser;  // Use JsonParser from com.google.gson.
import com.sun.net.httpserver.HttpServer;  // Use HttpServer from com.sun.net.httpserver.
import java.net.InetSocketAddress;  // Use InetSocketAddress from java.net.
import java.nio.charset.StandardCharsets;  // Use StandardCharsets from java.nio.charset.
import java.nio.file.Files;  // Use Files from java.nio.file.
import java.nio.file.Path;  // Use Path from java.nio.file.
import java.util.UUID;  // Use UUID from java.util.
import java.util.HexFormat;  // Use HexFormat from java.util.
import java.security.MessageDigest;  // Use MessageDigest from java.security.
import java.util.Properties;  // Use Properties from java.util.
import java.util.concurrent.TimeUnit;  // Use TimeUnit from java.util.concurrent.
// Use ClientReceiveMessageEvents from net.fabricmc.fabric.api.client.message.v1.
import net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents;
import java.util.concurrent.atomic.AtomicReference;  // Use AtomicReference from java.util.concurrent.atomic.
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;  // Use FabricClientGameTest from net.fabricmc.fabric.api.client.gametest.v1.
// Use ClientGameTestContext from net.fabricmc.fabric.api.client.gametest.v1.context.
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;

public final class LocalWorldCheck implements FabricClientGameTest {  // Group the checks for LocalWorldCheck in this class.
    @Override public void runTest(ClientGameTestContext context) {  // Define the runTest routine. It runs for its effects and returns no value.
        try {  // Start the operation whose errors are handled below.
            checkWorld(context);  // Calls checkWorld in runTest() with context.
        } catch (Exception error) {  // Handles a failure from the previous operation in runTest().
            // Stops this path with throw new AssertionError("Local world did not connect", error).
            throw new AssertionError("Local world did not connect", error);
        }  // End this block in runTest().
    }  // End this block in runTest().

    // Define the checkWorld routine. It runs for its effects and returns no value.
    private void checkWorld(ClientGameTestContext context) throws Exception {
        // This runs in the build's disposable game directory with a private loopback receiver.
        Path config = Path.of("config", "igso.properties");  // Sets config to Path.of("config", "igso.properties").
        // Checks (Files.exists(config)) and reports a failed check if it holds.
        if (Files.exists(config)) throw new IllegalStateException("Expected a clean game directory");
        String serverId = UUID.randomUUID().toString();  // Sets serverId to UUID.randomUUID().toString().
        AtomicReference<String> key = new AtomicReference<>();  // Use thread-safe storage for key so callback results are visible to the test.
        AtomicReference<String> shown = new AtomicReference<>();  // Use thread-safe storage for shown so callback results are visible to the test.
        // Calls ClientReceiveMessageEvents.GAME.register in checkWorld() with (message, overlay) -> {.
        ClientReceiveMessageEvents.GAME.register((message, overlay) -> {
            // Sets match to java.util.regex.Pattern.compile("[0-9A-Z]{5,7}(?:-[0-9A-F]{4}){4}").matcher(message.getString()).
            var match = java.util.regex.Pattern.compile("[0-9A-Z]{5,7}(?:-[0-9A-F]{4}){4}").matcher(message.getString());
            if (match.find()) shown.set(match.group());  // Checks (match.find()) shown.set(match.group()); before continuing this branch.
        });  // End the callback in checkWorld().
        // Use thread-safe storage for observed so callback results are visible to the test.
        AtomicReference<JsonObject> observed = new AtomicReference<>();
        // Use thread-safe storage for crash so callback results are visible to the test.
        AtomicReference<JsonObject> crash = new AtomicReference<>();
        // Seed a legacy per-world link to exercise the upgrade that existing hosts use.
        AtomicReference<Path> legacy=new AtomicReference<>();  // Use thread-safe storage for legacy so callback results are visible to the test.
        // Calls net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents.SERVER_STARTED.register in checkWorld() with server->{.
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents.SERVER_STARTED.register(server->{
            try {  // Start the operation whose errors are handled below.
                Path path=WorldPairing.configFor(server);  // Sets path to WorldPairing.configFor(server).
                Files.createDirectories(path.getParent());  // Calls Files.createDirectories in checkWorld() with path.getParent(.
                // Calls Files.writeString in checkWorld() with path,"server-id="+serverId+"\nagent-key="+"0".repeat(64)+"\ninterval-seconds=2\nendpoint="+System.getProperty("igso….
                Files.writeString(path,"server-id="+serverId+"\nagent-key="+"0".repeat(64)+"\ninterval-seconds=2\nendpoint="+System.getProperty("igso.api.url")+"/telemetry\n");
                legacy.set(path);  // Calls legacy.set in checkWorld() with path.
            } catch(java.io.IOException e){throw new IllegalStateException(e);}  // Handles a failure from the previous operation in checkWorld().
        });  // End the callback in checkWorld().
        // Sets commandResult to new java.util.concurrent.CompletableFuture<Integer>().
        var commandResult = new java.util.concurrent.CompletableFuture<Integer>();
        var command = new java.util.concurrent.atomic.AtomicBoolean();  // Sets command to new java.util.concurrent.atomic.AtomicBoolean().
        // Sets allowFinish to new java.util.concurrent.atomic.AtomicBoolean(true).
        var allowFinish = new java.util.concurrent.atomic.AtomicBoolean(true);
        // Use thread-safe storage for commandReply so callback results are visible to the test.
        AtomicReference<java.util.concurrent.CompletableFuture<Integer>> commandReply = new AtomicReference<>(commandResult);
        // Calls net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register in checkWorld() with server -> {.
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register(server -> {
            if (!command.getAndSet(false)) return;  // Checks (!command.getAndSet(false)) before continuing this branch.
            try {  // Start the operation whose errors are handled below.
                var host = server.getPlayerList().getPlayers().get(0);  // Sets host to server.getPlayerList().getPlayers().get(0).
                server.getPlayerList().op(host.nameAndId());  // Calls server.getPlayerList in checkWorld() with ).op(host.nameAndId(.
                var source = host.createCommandSourceStack();  // Sets source to host.createCommandSourceStack().
                var dispatcher = server.getCommands().getDispatcher();  // Sets dispatcher to server.getCommands().getDispatcher().
                var node = dispatcher.getRoot().getChild("igso");  // Sets node to dispatcher.getRoot().getChild("igso").
                if (node == null || !node.canUse(source) ||  // Checks (node == null || !node.canUse(source) || before continuing this branch.
                        // Calls node.canUse in checkWorld() with source.withSource(net.minecraft.commands.CommandSource.NULL))) {.
                        node.canUse(source.withSource(net.minecraft.commands.CommandSource.NULL))) {
                    // Stops this path with throw new AssertionError("Invalid command visibility for host or substituted output").
                    throw new AssertionError("Invalid command visibility for host or substituted output");
                }  // End this block in checkWorld().
                // Calls commandReply.get in checkWorld() with ).complete(dispatcher.execute("igso code", source.
                commandReply.get().complete(dispatcher.execute("igso code", source));
            // Handles a failure from the previous operation in checkWorld().
            } catch (Throwable failure) { commandReply.get().completeExceptionally(failure); }
        });  // End the callback in checkWorld().
        AtomicReference<JsonObject> card=new AtomicReference<>();  // Use thread-safe storage for card so callback results are visible to the test.
        // Calls net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register in checkWorld() with server->{.
        net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register(server->{
            if(card.get()!=null)return;  // Checks (card.get()!=null) before continuing this branch.
            // Repeats the block for var level:server.getAllLevels())for(var player:level.players()).
            for(var level:server.getAllLevels())for(var player:level.players()){
                var p=PlayerMap.card(level,player,true);  // Sets p to PlayerMap.card(level,player,true).
                // Checks (p.get("x").getAsInt()==player.getBlockX() && p.get("y").getAsInt()==player.getBlockY() before continuing this branch.
                if(p.get("x").getAsInt()==player.getBlockX() && p.get("y").getAsInt()==player.getBlockY()
                  // Also require p.get("z").getAsInt()==player.getBlockZ() && !p.has("terrain") for the check to pass.
                  && p.get("z").getAsInt()==player.getBlockZ() && !p.has("terrain")
                  // Also require "xaero-unavailable".equals(p.get("mapSource").getAsString()) for the check to pass.
                  && "xaero-unavailable".equals(p.get("mapSource").getAsString())
                  // Also require p.get("dimension").getAsString().equals("minecraft:overworld"))card.set(p); for the check to pass.
                  && p.get("dimension").getAsString().equals("minecraft:overworld"))card.set(p);
            }  // End this block in checkWorld().
        });  // End the callback in checkWorld().
        // Sets receiver to HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0).
        HttpServer receiver = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        // Calls receiver.createContext in checkWorld() with "/pairings/finish", exchange -> {.
        receiver.createContext("/pairings/finish", exchange -> {
            try {  // Start the operation whose errors are handled below.
                // Sets secret to exchange.getRequestHeaders().getFirst("Authorization").substring(7).
                String secret = exchange.getRequestHeaders().getFirst("Authorization").substring(7);
                // Sets body to new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8).
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                // Sets minute to JsonParser.parseString(body).getAsJsonObject().get("minute").getAsLong().
                long minute = JsonParser.parseString(body).getAsJsonObject().get("minute").getAsLong();
                // Sets code to Long.toString(minute, 36) + digest("igso-pair-v1/" + minute + "/" + secret).substring(0,16).
                String code = Long.toString(minute, 36) + digest("igso-pair-v1/" + minute + "/" + secret).substring(0,16);
                // Checks (!allowFinish.get() || shown.get() == null || !code.equalsIgnoreCase(shown.get().replace("-", ""))) before continuing this branch.
                if (!allowFinish.get() || shown.get() == null || !code.equalsIgnoreCase(shown.get().replace("-", ""))) {
                    exchange.sendResponseHeaders(202, -1);  // Calls exchange.sendResponseHeaders in checkWorld() with 202, -1.
                    return;  // Exit checkWorld() without returning a value.
                }  // End this block in checkWorld().
                key.set(digest("igso-agent-v1/" + secret));  // Calls key.set in checkWorld() with digest("igso-agent-v1/" + secret.
                // Encode the pairing response for the local HTTP client.
                byte[] reply = ("{\"serverId\":\"" + serverId + "\"}").getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, reply.length);  // Calls exchange.sendResponseHeaders in checkWorld() with 200, reply.length.
                exchange.getResponseBody().write(reply);  // Calls exchange.getResponseBody in checkWorld() with ).write(reply.
            } finally { exchange.close(); }  // Starts cleanup that runs even if the preceding step failed.
        });  // End the callback in checkWorld().
        receiver.createContext("/telemetry", exchange -> {  // Calls receiver.createContext in checkWorld() with "/telemetry", exchange -> {.
            try {  // Start the operation whose errors are handled below.
                // Sets token to exchange.getRequestHeaders().getFirst("Authorization").
                String token = exchange.getRequestHeaders().getFirst("Authorization");
                // Checks (key.get() == null || !("Bearer " + key.get()).equals(token)) before continuing this branch.
                if (key.get() == null || !("Bearer " + key.get()).equals(token)) {
                    exchange.sendResponseHeaders(401, -1);  // Calls exchange.sendResponseHeaders in checkWorld() with 401, -1.
                    return;  // Exit checkWorld() without returning a value.
                }  // End this block in checkWorld().
                // Sets body to new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8).
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                // Sets sample to JsonParser.parseString(body).getAsJsonObject().
                JsonObject sample = JsonParser.parseString(body).getAsJsonObject();
                if (sample.has("event")) crash.set(sample);  // Checks (sample.has("event")) crash.set(sample); before continuing this branch.
                else if (sample.get("players").getAsInt() >= 1) observed.set(sample);  // Handle an incoming sample that includes players.
                exchange.sendResponseHeaders(201, -1);  // Calls exchange.sendResponseHeaders in checkWorld() with 201, -1.
            } finally {  // Starts cleanup that runs even if the preceding step failed.
                exchange.close();  // Calls exchange.close in checkWorld() with no arguments.
            }  // End this block in checkWorld().
        });  // End the callback in checkWorld().
        receiver.start();  // Calls receiver.start in checkWorld() with no arguments.
        try {  // Start the operation whose errors are handled below.
            // Calls System.setProperty in checkWorld() with "igso.api.url", "http://127.0.0.1:" + receiver.getAddress().getPort(.
            System.setProperty("igso.api.url", "http://127.0.0.1:" + receiver.getAddress().getPort());
            try (var world = context.worldBuilder().create()) {  // Starts an operation whose failures or cleanup are handled below.
                // Checks (shown.get() != null) and reports a failed check if it holds.
                if (shown.get() != null) throw new AssertionError("Unsolicited pairing announcement");
                // Calls commandReply.set in checkWorld() with new java.util.concurrent.CompletableFuture<>(.
                commandReply.set(new java.util.concurrent.CompletableFuture<>());
                command.set(true);  // Calls command.set in checkWorld() with true.
                // Sets deadline to System.nanoTime() + TimeUnit.SECONDS.toNanos(45).
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(45);
                // Wait for an observation while the test still has time.
                while (observed.get() == null && System.nanoTime() < deadline) context.waitTick();
                JsonObject row = observed.get();  // Sets row to observed.get().
                // Checks (row == null || !serverId.equals(row.get("serverId").getAsString()) before continuing this branch.
                if (row == null || !serverId.equals(row.get("serverId").getAsString())
                        || !"Fabric".equals(row.get("platform").getAsString())  // Fail if the reported platform differs from Fabric.
                        || !"26.3".equals(row.get("minecraftVersion").getAsString())) {  // Fail if the reported Minecraft version differs from 26.3.
                    // Stops this path with throw new AssertionError("Missing authenticated Fabric 26.3 sample with a player").
                    throw new AssertionError("Missing authenticated Fabric 26.3 sample with a player");
                }  // End this block in checkWorld().
                // Repeats the block for String field : new String[]{"cpu", "memory", "tps", "mspt", "entities", "players"}).
                for (String field : new String[]{"cpu", "memory", "tps", "mspt", "entities", "players"}) {
                    double value = row.get(field).getAsDouble();  // Sets value to row.get(field).getAsDouble().
                    // Checks (!Double.isFinite(value) || value < 0) and reports a failed check if it holds.
                    if (!Double.isFinite(value) || value < 0) throw new AssertionError(field);
                }  // End this block in checkWorld().
                // Checks (card.get()==null) and reports a failed check if it holds.
                if(card.get()==null)throw new AssertionError("Missing terrain or XYZ in map card");
                // Checks (legacy.get()==null || Files.exists(legacy.get().resolveSibling("host-upgrade.properties"))) and reports a failed check if it holds.
                if(legacy.get()==null || Files.exists(legacy.get().resolveSibling("host-upgrade.properties")))throw new AssertionError("Legacy pairing did not finish");
                Properties saved = new Properties();  // Sets saved to new Properties().
                // Sets visiblePlayers to row.getAsJsonObject("playerMap").getAsJsonArray("players").
                var visiblePlayers = row.getAsJsonObject("playerMap").getAsJsonArray("players");
                // Checks (visiblePlayers.size()!=1) and reports a failed check if it holds.
                if (visiblePlayers.size()!=1) throw new AssertionError("Expected the paired host card");
                var ownerCard = visiblePlayers.get(0).getAsJsonObject();  // Sets ownerCard to visiblePlayers.get(0).getAsJsonObject().
                // Checks (!ownerCard.get("host").getAsBoolean() || ownerCard.has("terrain") before continuing this branch.
                if (!ownerCard.get("host").getAsBoolean() || ownerCard.has("terrain")
                        // Check that the owner card contains the expected coordinates.
                        || !ownerCard.has("x") || !ownerCard.has("y") || !ownerCard.has("z"))
                    // Stops this path with throw new AssertionError("Owner card is missing coordinates or terrain").
                    throw new AssertionError("Owner card is missing coordinates or terrain");
                // Starts an operation whose failures or cleanup are handled below.
                try (var configs = Files.walk(Path.of("config","igso-worlds"))) {
                    // Sets paired to configs.filter(p -> p.getFileName().toString().equals("igso.properties")).findFirst().orElseThrow().
                    Path paired = configs.filter(p -> p.getFileName().toString().equals("igso.properties")).findFirst().orElseThrow();
                    // Starts an operation whose failures or cleanup are handled below.
                    try (var in = Files.newBufferedReader(paired)) { saved.load(in); }
                }  // End this block in checkWorld().
                // A completed chat pairing must enable the new policy and erase its temporary code.
                // Checks (!"host-v1".equals(saved.getProperty("pairing-access")) || saved.containsKey("pairing-code")) and reports a failed check if it holds.
                if (!"host-v1".equals(saved.getProperty("pairing-access")) || saved.containsKey("pairing-code")) throw new AssertionError("Missing host policy");
                // The live map must carry the same policy as the saved host config.
                // Checks (!row.getAsJsonObject("playerMap").get("hostPaired").getAsBoolean()) and reports a failed check if it holds.
                if (!row.getAsJsonObject("playerMap").get("hostPaired").getAsBoolean()) throw new AssertionError("Missing host map flag");
                // Checks (saved.containsKey("pairing-secret") || !serverId.equals(saved.getProperty("server-id")) before continuing this branch.
                if (saved.containsKey("pairing-secret") || !serverId.equals(saved.getProperty("server-id"))
                        // Check that the saved key matches the one issued during pairing.
                        || !key.get().equals(saved.getProperty("agent-key"))) throw new AssertionError("Config was not linked");
                // Reports the operation result — "IGSO world pairing: owner chat code, automatic config and authenticated player telemetry passed.".
                System.out.println("IGSO world pairing: owner chat code, automatic config and authenticated player telemetry passed.");
                // Checks (row.get("intervalSeconds").getAsInt()!=2) and reports a failed check if it holds.
                if (row.get("intervalSeconds").getAsInt()!=2) throw new AssertionError("Existing cadence changed on renewal");
                // Sets adaptive to legacy.get().resolveSibling("cadence-test.properties").
                Path adaptive=legacy.get().resolveSibling("cadence-test.properties");
                // Sets slow to new Properties(); slow.putAll(saved); slow.setProperty("interval-seconds","1").
                Properties slow=new Properties(); slow.putAll(saved); slow.setProperty("interval-seconds","1");
                // Starts an operation whose failures or cleanup are handled below.
                try(var out=Files.newBufferedWriter(adaptive)){slow.store(out,"fixture");}
                LinkSettings before=new LinkSettings(adaptive);  // Sets before to new LinkSettings(adaptive).
                // Checks (!WorldPairing.adaptInterval(adaptive,before) || new LinkSettings(adaptive).seconds!=3 || before continuing this branch.
                if(!WorldPairing.adaptInterval(adaptive,before) || new LinkSettings(adaptive).seconds!=3 ||
                        // Verify the agent key loaded from the updated configuration.
                        !new LinkSettings(adaptive).agentKey.equals(before.agentKey) ||
                        // Calls WorldPairing.adaptInterval in checkWorld() with adaptive,before))throw new AssertionError("Adaptive config update failed".
                        WorldPairing.adaptInterval(adaptive,before))throw new AssertionError("Adaptive config update failed");
                Files.delete(adaptive);  // Calls Files.delete in checkWorld() with adaptive.
                // Advance this disposable world's cooldown to test a second request without a minute of idle ticks.
                // Calls saved.setProperty in checkWorld() with "pairing-command-at",Long.toString(System.currentTimeMillis()-61000.
                saved.setProperty("pairing-command-at",Long.toString(System.currentTimeMillis()-61000));
                // Starts an operation whose failures or cleanup are handled below.
                try (var out = Files.newBufferedWriter(legacy.get())) { saved.store(out,"fixture"); }
                commandReply.set(commandResult);  // Calls commandReply.set in checkWorld() with commandResult.
                String oldCode = shown.get();  // Sets oldCode to shown.get().
                String oldKey = key.get();  // Sets oldKey to key.get().
                allowFinish.set(false);  // Calls allowFinish.set in checkWorld() with false.
                command.set(true);  // Calls command.set in checkWorld() with true.
                long limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);  // Sets limit to System.nanoTime() + TimeUnit.SECONDS.toNanos(20).
                // Wait for the command to finish and show a different code before the deadline.
                while ((!commandResult.isDone() || oldCode.equals(shown.get())) && System.nanoTime() < limit) context.waitTick();
                // Checks (!commandResult.isDone() || commandResult.join()!=1 || oldCode.equals(shown.get())) before continuing this branch.
                if (!commandResult.isDone() || commandResult.join()!=1 || oldCode.equals(shown.get()))
                    // Stops this path with throw new AssertionError("Host command did not issue a fresh code").
                    throw new AssertionError("Host command did not issue a fresh code");
                // Sets pending to legacy.get().resolveSibling("host-upgrade.properties").
                Path pending = legacy.get().resolveSibling("host-upgrade.properties");
                Properties issued = new Properties();  // Sets issued to new Properties().
                // Starts an operation whose failures or cleanup are handled below.
                try (var input = Files.newBufferedReader(pending)) { issued.load(input); }
                // Sets start to Long.parseLong(issued.getProperty("pairing-command-at")).
                long start = Long.parseLong(issued.getProperty("pairing-command-at"));
                // Checks (WorldPairing.waitSeconds(pending,start)!=60 || WorldPairing.waitSeconds(pending,start+59999)!=1 before continuing this branch.
                if (WorldPairing.waitSeconds(pending,start)!=60 || WorldPairing.waitSeconds(pending,start+59999)!=1
                        || WorldPairing.waitSeconds(pending,start+60000)!=0)  // Check that the cooldown reaches zero after sixty seconds.
                    // Stops this path with throw new AssertionError("Incorrect regeneration boundary").
                    throw new AssertionError("Incorrect regeneration boundary");
                // Sets blocked to new java.util.concurrent.CompletableFuture<Integer>().
                var blocked = new java.util.concurrent.CompletableFuture<Integer>();
                commandReply.set(blocked);  // Calls commandReply.set in checkWorld() with blocked.
                command.set(true);  // Calls command.set in checkWorld() with true.
                observed.set(null);  // Calls observed.set in checkWorld() with null.
                limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);  // Sets limit to System.nanoTime() + TimeUnit.SECONDS.toNanos(15).
                // Wait for the blocked command and a fresh observation.
                while ((!blocked.isDone() || observed.get()==null) && System.nanoTime() < limit) context.waitTick();
                // Checks (!blocked.isDone() || blocked.join()!=0 || observed.get()==null || !oldKey.equals(key.get())) before continuing this branch.
                if (!blocked.isDone() || blocked.join()!=0 || observed.get()==null || !oldKey.equals(key.get()))
                    // Stops this path with throw new AssertionError("Cooldown or existing telemetry interrupted").
                    throw new AssertionError("Cooldown or existing telemetry interrupted");
                allowFinish.set(true);  // Calls allowFinish.set in checkWorld() with true.
                limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);  // Sets limit to System.nanoTime() + TimeUnit.SECONDS.toNanos(20).
                // Wait for a new agent key and removal of the pending pairing file.
                while ((oldKey.equals(key.get()) || Files.exists(pending)) && System.nanoTime() < limit) context.waitTick();
                // Checks (oldKey.equals(key.get()) || Files.exists(pending) || WorldPairing.waitSeconds(legacy.get(),System.currentTimeMilli… before continuing this branch.
                if (oldKey.equals(key.get()) || Files.exists(pending) || WorldPairing.waitSeconds(legacy.get(),System.currentTimeMillis())<=0)
                    // Stops this path with throw new AssertionError("Replacement pairing or saved cooldown failed").
                    throw new AssertionError("Replacement pairing or saved cooldown failed");
                // Reports the operation result — "IGSO: private operator command, silent entry, cooldown and live re-pairing passed.".
                System.out.println("IGSO: private operator command, silent entry, cooldown and live re-pairing passed.");
                // Sets clock to java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd_HH.mm.ss")).
                String clock = java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd_HH.mm.ss"));
                // Sets reports to Files.createDirectories(Path.of("crash-reports")).
                Path reports = Files.createDirectories(Path.of("crash-reports"));
                // Calls Files.writeString in checkWorld() with reports.resolve("crash-"+clock+"-server.txt"),.
                Files.writeString(reports.resolve("crash-"+clock+"-server.txt"),
                    "---- Minecraft Crash Report ----\nDescription: Ticking entity\n"  // Start a sample crash report for an entity tick.
                    // Include a missing attribute in the simulated exception.
                    +"java.lang.IllegalArgumentException: Can't find attribute example:test_attribute\n"
                    +"\tat knot//example.mob.tick(Mob.java:10)\nA detailed walkthrough\n"  // Supply the stack frame where the test error occurred.
                    // Include an entity type and private text to check filtering.
                    +"Entity Type: example:creature\nPlayer: private-example-value\n");
            }  // End this block in checkWorld().
            // Repeats the block for int i=0; i<100 && crash.get()==null; i++) Thread.sleep(100);.
            for (int i=0; i<100 && crash.get()==null; i++) Thread.sleep(100);
            JsonObject diagnostic=crash.get();  // Sets diagnostic to crash.get().
            // Checks (diagnostic==null || diagnostic.toString().contains("private-example-value") before continuing this branch.
            if (diagnostic==null || diagnostic.toString().contains("private-example-value")
                || !"example:test_attribute".equals(diagnostic.get("missingAttribute").getAsString())  // Verify the extracted attribute name.
                || !"example:creature".equals(diagnostic.get("entityType").getAsString())  // Verify the extracted entity type.
                // Check the first stack frame against the simulated method.
                || !"example.mob.tick".equals(diagnostic.getAsJsonArray("frames").get(0).getAsString()))
                // Stops this path with throw new AssertionError("Missing sanitized crash evidence").
                throw new AssertionError("Missing sanitized crash evidence");
            // Reports the operation result — "IGSO: paired host position visible, authenticated crash excerpt received.".
            System.out.println("IGSO: paired host position visible, authenticated crash excerpt received.");
        } finally {  // Starts cleanup that runs even if the preceding step failed.
            System.clearProperty("igso.api.url");  // Calls System.clearProperty in checkWorld() with "igso.api.url".
            receiver.stop(0);  // Calls receiver.stop in checkWorld() with 0.
            Files.deleteIfExists(config);  // Calls Files.deleteIfExists in checkWorld() with config.
        }  // End this block in checkWorld().
    }  // End this block in checkWorld().

    private static String digest(String input) {  // Compute a digest of the input for comparison.
        try {  // Start the operation whose errors are handled below.
            // Returns HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8))).
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8)));
        // Handles a failure from the previous operation in digest().
        } catch (java.security.NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }  // End this block in digest().
}  // End this block in digest().
