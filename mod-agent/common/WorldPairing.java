package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import com.google.gson.JsonObject;  // Use JsonObject from com.google.gson.
import com.google.gson.JsonParser;  // Use JsonParser from com.google.gson.
import java.io.*;  // Use * from java.io.
import java.net.HttpURLConnection;  // Use HttpURLConnection from java.net.
import java.net.URI;  // Use URI from java.net.
import java.nio.charset.StandardCharsets;  // Use StandardCharsets from java.nio.charset.
import java.nio.file.*;  // Use * from java.nio.file.
import java.security.MessageDigest;  // Use MessageDigest from java.security.
import java.security.NoSuchAlgorithmException;  // Use NoSuchAlgorithmException from java.security.
import java.security.SecureRandom;  // Use SecureRandom from java.security.
import java.time.Instant;  // Use Instant from java.time.
import java.util.*;  // Use * from java.util.
import java.util.concurrent.*;  // Use * from java.util.concurrent.
import net.minecraft.network.chat.Component;  // Use Component from net.minecraft.network.chat.
import net.minecraft.network.chat.ComponentUtils;  // Use ComponentUtils from net.minecraft.network.chat.
import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.
import net.minecraft.server.level.ServerPlayer;  // Use ServerPlayer from net.minecraft.server.level.

/** Pair from the local host’s chat or the dedicated host’s private configuration file. */
final class WorldPairing implements AutoCloseable {  // Declare the WorldPairing class.
    // Declare API and initialize it with "https://yggavdeekbljfqfyvfog.supabase.co/functions/v1/igso-api".
    private static final String API = "https://yggavdeekbljfqfyvfog.supabase.co/functions/v1/igso-api";
    private final Path file;  // Keep file as a field of type Path.
    private final String secret;  // Keep secret as a field of type String.
    private final URI telemetry;  // Keep telemetry as a field of type URI.
    private final String boundServer;  // Keep boundServer as a field of type String.
    private boolean rejected;  // Keep rejected as a field of type boolean.
    // Declare worker and initialize it with Executors.newSingleThreadExecutor((task)->{ Thread thread = new Thread(task, "igso-pairing"); thread.setDaemon(true); return thread; }).
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task -> {
        // Declare thread and initialize it with new Thread(task, "igso-pairing"). Construct a new Thread instance.
        Thread thread = new Thread(task, "igso-pairing");
        thread.setDaemon(true);  // Invoke thread.setDaemon.
        return thread;  // Return thread to the caller.
    });  // End the callback in Executors.newSingleThreadExecutor().
    private Future<String> request;  // Keep request as a field of type Future<String>.
    private long issued;  // Keep issued as a field of type long.
    private long nextCheck;  // Keep nextCheck as a field of type long.
    private long nextPoll;  // Keep nextPoll as a field of type long.


    // [Sync] Load the private proof and endpoint for a pairing attempt.
    private WorldPairing(Path file, Properties values) {
        this.file = file;  // Update this.file = file.
        // Update boundServer = values.getProperty("pairing-bound-server", ""). Read the saved configuration setting (values.getProperty).
        boundServer = values.getProperty("pairing-bound-server","");
        // Update secret = values.getProperty("pairing-secret", ""). Read the saved configuration setting (values.getProperty).
        secret = values.getProperty("pairing-secret", "");
        // Handle the case where (!secret.matches("[0-9a-f]{64}")).
        if (!secret.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("Invalid pending configuration");
        // Update issued = Long.parseLong(values.getProperty("pairing-issued", "0")). Invoke Long.parseLong.
        issued = Long.parseLong(values.getProperty("pairing-issued", "0"));
        // Update telemetry = LinkSettings.endpoint(values.getProperty("endpoint", "")). Invoke LinkSettings.endpoint.
        telemetry = LinkSettings.endpoint(values.getProperty("endpoint", ""));
        // Handle the case where (!telemetry.getPath().endsWith("/telemetry") || telemetry.getQuery() != null). Invoke telemetry.getPath().endsWith.
        if (!telemetry.getPath().endsWith("/telemetry") || telemetry.getQuery() != null)
            // Abort this branch by raising new IllegalArgumentException("Invalid pairing endpoint"). Construct a new IllegalArgumentException instance.
            throw new IllegalArgumentException("Invalid pairing endpoint");
    }  // End this block in WorldPairing().

    // [Sync] Check whether the endpoint matches the configured pairing service.
    static boolean cloud(URI endpoint) {
        // Return endpoint.toString().equals(System.getProperty("igso.api.url", API) + "/telemetry") to the caller. Invoke endpoint.toString().equals.
        return endpoint.toString().equals(System.getProperty("igso.api.url",API)+"/telemetry");
    }  // End this block in cloud().

    // [Sync] Resolve the private configuration path for this world.
    static Path configFor(MinecraftServer server) throws IOException {
        // Declare save and initialize it with server.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT).toRealPath().
        Path save = server.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT).toRealPath();
        // Declare marker and initialize it with save.resolve("igso-world-id"). Resolve a child filesystem path (save.resolve).
        Path marker = save.resolve("igso-world-id");
        if (!Files.exists(marker)) {  // Handle the case where (!Files.exists(marker)). Invoke Files.exists.
            // Start the protected operation. Invoke Files.writeString.
            try { Files.writeString(marker,UUID.randomUUID().toString(),StandardOpenOption.CREATE_NEW); }
            // Handle FileAlreadyExistsException existing from the protected operation. Declare existing with the declared Java type.
            catch (FileAlreadyExistsException existing) { /* A marker already identifies this save. */ }
        }  // End this block in configFor().
        // Declare world and initialize it with UUID.fromString(Files.readString(marker).trim()). Invoke UUID.fromString.
        UUID world = UUID.fromString(Files.readString(marker).trim());
        // Declare binding and initialize it with digest(save.toString() + "/" + world).substring(0, 32). Invoke digest(save.toString() + "/" + world).substring.
        String binding = digest(save.toString()+"/"+world).substring(0,32);
        // Return Path.of("config", "igso-worlds", binding, "igso.properties") to the caller. Invoke Path.of.
        return Path.of("config","igso-worlds",binding,"igso.properties");
    }  // End this block in configFor().

    // The integrated game identifies the host by profile even when guests can use commands.
    // [Sync] Check whether the player owns the integrated server.
    static boolean isHost(MinecraftServer server, ServerPlayer player) {
        // A dedicated server has no local player who can prove ownership through chat.
        // Return !server.isDedicatedServer() && player.getGameProfile().equals(server.getSingleplayerProfile()) to the caller.
        return !server.isDedicatedServer() && player.getGameProfile().equals(server.getSingleplayerProfile());
    }  // End this block in isHost().

    // Use Minecraft's effective operator check so changes take effect on the next sample.
    // [Sync] Check the player’s operator status on the running server.
    static boolean isOperator(MinecraftServer server, ServerPlayer player) {
        // The build script adapts this lookup for releases using NameAndId.
        // Return server.getPlayerList().isOp(player.getGameProfile()) to the caller. Invoke server.getPlayerList().isOp.
        return server.getPlayerList().isOp(player.getGameProfile());
    }  // End this block in isOperator().

    // [Sync] Decide whether the host or an explicitly authorized operator can request a code.
    static boolean canIssue(MinecraftServer server, ServerPlayer player) {
        // A LAN host may enable cheats for guests without adding them to the operator list.
        // Return (isHost(server, player) && isOperator(server, player)) || server.getPlayerList().getOps().get(player.getGameProfile()) != null to the caller. Invoke isHost.
        return (isHost(server, player) && isOperator(server,player)) ||
                // Look up the requested entry (server.getPlayerList().getOps().get). Invoke server.getPlayerList().getOps.
                server.getPlayerList().getOps().get(player.getGameProfile()) != null;
    }  // End this block in canIssue().

    // [Sync] Calculate how long the requester must wait before renewing a code.
    static long waitSeconds(Path file, long now) throws IOException {
        if (!Files.exists(file)) return 0;  // Handle the case where (!Files.exists(file)). Invoke Files.exists. Return 0 to the caller.
        // Declare last and initialize it with Long.parseLong(read(file).getProperty("pairing-command-at", "0")). Invoke Long.parseLong.
        long last = Long.parseLong(read(file).getProperty("pairing-command-at", "0"));
        long elapsed = Math.max(0L, now - last);  // Declare elapsed and initialize it with Math.max(0L, now - last). Invoke Math.max.
        // Return elapsed >= 60000L ? 0L : (60000L - elapsed + 999L) / 1000L to the caller.
        return elapsed >= 60000L ? 0L : (60000L - elapsed + 999L) / 1000L;
    }  // End this block in waitSeconds().

    // [Sync] Generate private pairing properties for a new link.
    private static Properties newProof(int seconds) {
        byte[] random = new byte[32];  // Declare random and initialize it with new byte[32].
        new SecureRandom().nextBytes(random);  // Invoke new SecureRandom().nextBytes. Construct a new SecureRandom instance.
        Properties values = new Properties();  // Declare values and initialize it with new Properties(). Construct a new Properties instance.
        // Set the configuration key/value pair (values.setProperty). Invoke HexFormat.of().formatHex.
        values.setProperty("pairing-secret", HexFormat.of().formatHex(random));
        // Set the configuration key/value pair (values.setProperty). Invoke Long.toString.
        values.setProperty("pairing-issued", Long.toString(minute()));
        values.setProperty("pairing-access", "host-v1");  // Set the configuration key/value pair (values.setProperty).
        // Set the configuration key/value pair (values.setProperty). Invoke Integer.toString.
        values.setProperty("interval-seconds", Integer.toString(seconds));
        // Declare base and initialize it with System.getProperty("igso.api.url", API).replaceFirst("/+$", ""). Invoke System.getProperty("igso.api.url", API).replaceFirst.
        String base = System.getProperty("igso.api.url", API).replaceFirst("/+$", "");
        // Set the configuration key/value pair (values.setProperty). Invoke LinkSettings.endpoint(base + "/telemetry").toString.
        values.setProperty("endpoint", LinkSettings.endpoint(base + "/telemetry").toString());
        return values;  // Return values to the caller.
    }  // End this block in newProof().

    // [Sync] Save a fresh proof while preserving the requested server binding.
    static WorldPairing renew(Path file, int seconds, String bound, boolean privateMaps) throws IOException {
        Properties values = newProof(seconds);  // Declare values and initialize it with newProof(seconds). Invoke newProof.
        // Set the configuration key/value pair (values.setProperty). Invoke Long.toString.
        values.setProperty("pairing-command-at", Long.toString(System.currentTimeMillis()));
        // Handle the case where (bound != null). Set the configuration key/value pair (values.setProperty).
        if (bound != null) values.setProperty("pairing-bound-server",bound);
        // Handle the case where (!privateMaps). Set the configuration key/value pair (values.setProperty).
        if (!privateMaps) values.setProperty("pairing-access","op-v1");
        write(file, values, true);  // Write the supplied data (write).
        return new WorldPairing(file, values);  // Return new WorldPairing(file, values) to the caller. Construct a new WorldPairing instance.
    }  // End this block in renew().

    // [Sync] Report whether a pairing request is still being tracked.
    boolean hasRequest() { return request != null; }

    // [Sync] Read or initialize the world’s stored pairing state.
    static WorldPairing load(Path file) throws IOException {
        if (!Files.exists(file)) {  // Handle the case where (!Files.exists(file)). Invoke Files.exists.
            Files.createDirectories(file.getParent());  // Invoke Files.createDirectories. Invoke file.getParent.
            Properties values = newProof(1);  // Declare values and initialize it with newProof(1). Invoke newProof.
            // Start the protected operation.
            try { write(file, values, false); } catch (FileAlreadyExistsException raced) { /* Use the existing file. */ }
        }  // End this block in load().
        Properties values = read(file);  // Declare values and initialize it with read(file). Read from the supplied input or setting (read).
        // Handle the case where (!values.containsKey("pairing-secret")). Invoke values.containsKey. Return null to the caller.
        if (!values.containsKey("pairing-secret")) return null; // Existing manually provisioned files also work.
        // Discard any pending proof that an older connector might have shown to an operator.
        // Handle the case where (!Set.of("host-v1", "op-v1").contains(values.getProperty("pairing-access", ""))). Invoke Set.of("host-v1", "op-v1").contains.
        if (!Set.of("host-v1","op-v1").contains(values.getProperty("pairing-access",""))) {
            // Start a new proof with 256 bits of random input.
            byte[] random = new byte[32];  // Declare random and initialize it with new byte[32].
            // Generate locally so the dashboard never chooses the host's secret.
            new SecureRandom().nextBytes(random);  // Invoke new SecureRandom().nextBytes. Construct a new SecureRandom instance.
            // Keep the proof in the private config between server restarts.
            // Set the configuration key/value pair (values.setProperty). Invoke HexFormat.of().formatHex.
            values.setProperty("pairing-secret", HexFormat.of().formatHex(random));
            // Start the ten-minute pairing window now.
            // Set the configuration key/value pair (values.setProperty). Invoke Long.toString.
            values.setProperty("pairing-issued", Long.toString(minute()));
            // Mark this proof as issued through host-only pairing.
            values.setProperty("pairing-access", "host-v1");  // Set the configuration key/value pair (values.setProperty).
            // Replace only the unpaired file after generating the new proof.
            write(file, values, true);  // Write the supplied data (write).
        }  // End this block in load().
        return new WorldPairing(file, values);  // Return new WorldPairing(file, values) to the caller. Construct a new WorldPairing instance.
    }  // End this block in load().

    // [Sync] Persist a slower sampling interval for a congested connection.
    static boolean adaptInterval(Path file, LinkSettings active) throws IOException {
        Properties values = read(file);  // Declare values and initialize it with read(file). Read from the supplied input or setting (read).
        // Handle the case where (!active.serverId.toString().equals(values.getProperty("server-id")) || !active.agentKey.equals(values.getProperty("agent-key")) || !"1".equals(values.get….
        if (!active.serverId.toString().equals(values.getProperty("server-id")) ||
                // Invoke active.agentKey.equals. Read the saved configuration setting (values.getProperty).
                !active.agentKey.equals(values.getProperty("agent-key")) ||
                // Invoke "1".equals. Read the saved configuration setting (values.getProperty). Return false to the caller.
                !"1".equals(values.getProperty("interval-seconds","1"))) return false;
        values.setProperty("interval-seconds","3");  // Set the configuration key/value pair (values.setProperty).
        write(file,values,true);  // Write the supplied data (write).
        return true;  // Return true to the caller.
    }  // End this block in adaptInterval().

    // [Sync] Read the private world settings from the properties file.
    private static Properties read(Path file) throws IOException {
        Properties values = new Properties();  // Declare values and initialize it with new Properties(). Construct a new Properties instance.
        // Start the protected operation and close the declared resources on exit. Declare input and initialize it with Files.newBufferedReader(file).
        try (Reader input = Files.newBufferedReader(file)) { values.load(input); }
        return values;  // Return values to the caller.
    }  // End this block in read().

    // [Sync] Save the private properties through a temporary file.
    private static void write(Path file, Properties values, boolean replace) throws IOException {
        // Declare tmp and initialize it with Files.createTempFile(file.getParent(), ".igso-", ".tmp"). Invoke Files.createTempFile.
        Path tmp = Files.createTempFile(file.getParent(), ".igso-", ".tmp");
        try {  // Start the operation whose errors are handled below.
            // Start the protected operation and close the declared resources on exit. Declare out and initialize it with Files.newBufferedWriter(tmp).
            try (Writer out = Files.newBufferedWriter(tmp)) { values.store(out, "Private IGSO connector settings"); }
            if (!replace) { Files.move(tmp, file); return; }  // Handle the case where (!replace). Invoke Files.move. Exit this method immediately.
            try {  // Start the operation whose errors are handled below.
                Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);  // Invoke Files.move.
            // Handle AtomicMoveNotSupportedException unsupported from the protected operation. Declare unsupported with the declared Java type.
            } catch (AtomicMoveNotSupportedException unsupported) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);  // Invoke Files.move.
            }  // End this block in write().
        } finally { Files.deleteIfExists(tmp); }  // Invoke Files.deleteIfExists.
    }  // End this block in write().

    // [Sync] Return the current time in whole minutes for pairing.
    private static long minute() { return Instant.now().getEpochSecond() / 60; }

    // [Sync] Convert a pairing value to its digest representation.
    static String digest(String value) {
        try {  // Start the operation whose errors are handled below.
            // Return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))) to the caller. Invoke HexFormat.of().formatHex.
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        // Handle NoSuchAlgorithmException impossible from the protected operation.
        } catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }  // End this block in digest().

    // [Sync] Send the code privately to the requester or store it for the server console.
    void deliver(ServerPlayer operator) throws IOException {
        if (operator == null) {  // Handle the case where (operator == null).
            Properties values = read(file);  // Declare values and initialize it with read(file). Read from the supplied input or setting (read).
            values.setProperty("pairing-code",displayCode());  // Set the configuration key/value pair (values.setProperty). Invoke displayCode.
            write(file,values,true);  // Write the supplied data (write).
        } else {  // Handle the alternative when the preceding condition is false.
            // Declare hint and initialize it with boundServer.isEmpty() ? "IGSO pairing code (click to copy): " : "IGSO code for the existing owner\'s Settings > Pair this world (click….
            String hint = boundServer.isEmpty() ? "IGSO pairing code (click to copy): " :
                    // Continue deliver using world with IGSO, code, for, the, existing and 8 more.
                    "IGSO code for the existing owner's Settings > Pair this world (click to copy): ";
            // Send a system message directly to this recipient (operator.sendSystemMessage). Invoke Component.literal(hint).append.
            operator.sendSystemMessage(Component.literal(hint).append(ComponentUtils.copyOnClickText(displayCode())));
        }  // End this block in deliver().
    }  // End this block in deliver().

    // [Sync] Format the pairing proof and issue time as a readable code.
    private String displayCode() {
        // Declare proof and initialize it with digest("igso-pair-v1/" + issued + "/" + secret).substring(0, 16).
        String proof = digest("igso-pair-v1/" + issued + "/" + secret).substring(0, 16);
        // Return (Long.toString(issued, 36) + "-" + proof.substring(0, 4) + "-" + proof.substring(4, 8) + "-" + proof.substring(8, 12) + "-" + proof.substring(12)).to… to the caller.
        return (Long.toString(issued, 36) + "-" + proof.substring(0,4) + "-" + proof.substring(4,8) + "-" + proof.substring(8,12) + "-" + proof.substring(12)).toUpperCase(Locale.ROOT);
    }  // End this block in displayCode().

    // This method runs only on the game thread. HTTP runs on the private worker.
    // [Sync] Check the pending result and schedule HTTP polling on the pairing worker.
    boolean tick(MinecraftServer server, String loader, boolean allowPoll) throws IOException {
        long now = System.nanoTime();  // Declare now and initialize it with System.nanoTime(). Invoke System.nanoTime.
        // Handle the case where (nextCheck != 0 && now - nextCheck < 0). Return false to the caller.
        if (nextCheck != 0 && now - nextCheck < 0) return false;
        nextCheck = now + TimeUnit.SECONDS.toNanos(1);  // Update nextCheck = now + TimeUnit.SECONDS.toNanos(1). Invoke TimeUnit.SECONDS.toNanos.
        if (request != null && request.isDone()) {  // Handle the case where (request != null && request.isDone()). Invoke request.isDone.
            try {  // Start the operation whose errors are handled below.
                String id = request.get();  // Declare id and initialize it with request.get(). Look up the requested entry (request.get).
                if (id != null) {  // Handle the case where (id != null).
                    // Handle the case where (!boundServer.isEmpty() && !boundServer.equals(id)). Invoke boundServer.isEmpty.
                    if (!boundServer.isEmpty() && !boundServer.equals(id)) {
                        // Older dashboards can accept a code for the wrong entry. Keep this world's owner link intact.
                        rejected = true;  // Update rejected = true.
                        return false;  // Return false to the caller.
                    }  // End this block in tick().
                    // Declare values and initialize it with read(file). Read from the supplied input or setting (read).
                    Properties values = read(file);
                    // Handle the case where (!secret.equals(values.getProperty("pairing-secret"))). Invoke secret.equals. Return true to the caller.
                    if (!secret.equals(values.getProperty("pairing-secret"))) return true;
                    values.remove("pairing-secret");  // Invoke values.remove.
                    values.remove("pairing-issued");  // Invoke values.remove.
                    values.remove("pairing-bound-server");  // Invoke values.remove.
                    // Remove the readable code after the dashboard confirms the connection.
                    values.remove("pairing-code");  // Invoke values.remove.
                    values.setProperty("server-id", id);  // Set the configuration key/value pair (values.setProperty).
                    // Set the configuration key/value pair (values.setProperty). Invoke digest.
                    values.setProperty("agent-key", digest("igso-agent-v1/" + secret));
                    write(file, values, true);  // Write the supplied data (write).
                    return true;  // Return true to the caller.
                }  // End this block in tick().
            // Handle ExecutionException unavailable from the protected operation. Declare unavailable with the declared Java type.
            } catch (ExecutionException unavailable) {
                // Update nextPoll = now + TimeUnit.SECONDS.toNanos(15). Invoke TimeUnit.SECONDS.toNanos.
                nextPoll = now + TimeUnit.SECONDS.toNanos(15);
            // Handle InterruptedException interrupted from the protected operation. Declare interrupted with the declared Java type.
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();  // Interrupt the worker thread (Thread.currentThread().interrupt). Invoke Thread.currentThread.
            } finally { request = null; }  // Update request = null.
        }  // End this block in tick().
        // Handle the case where (rejected || minute() >= issued + 10 || issued > minute() + 1). Invoke minute. Return false to the caller.
        if (rejected || minute() >= issued + 10 || issued > minute() + 1) return false;
        // Handle the case where (allowPoll && request == null && (nextPoll == 0 || now - nextPoll >= 0)).
        if (allowPoll && request == null && (nextPoll == 0 || now - nextPoll >= 0)) {
            long codeMinute = issued;  // Declare codeMinute and initialize it with issued.
            // Update request = worker.submit(()->poll(loader, codeMinute)). Invoke worker.submit.
            request = worker.submit(() -> poll(loader, codeMinute));
            nextPoll = now + TimeUnit.SECONDS.toNanos(5);  // Update nextPoll = now + TimeUnit.SECONDS.toNanos(5). Invoke TimeUnit.SECONDS.toNanos.
        }  // End this block in tick().
        return false;  // Return false to the caller.
    }  // End this block in tick().

    // [Sync on worker] Contact the pairing service and return the response to the game thread.
    private String poll(String loader, long codeMinute) throws IOException {
        // Declare http and initialize it with (HttpURLConnection)telemetry.resolve("pairings/finish").toURL().openConnection().
        HttpURLConnection http = (HttpURLConnection) telemetry.resolve("pairings/finish").toURL().openConnection();
        try {  // Start the operation whose errors are handled below.
            http.setInstanceFollowRedirects(false);  // Invoke http.setInstanceFollowRedirects.
            http.setRequestMethod("POST");  // Invoke http.setRequestMethod.
            http.setConnectTimeout(3000);  // Invoke http.setConnectTimeout.
            http.setReadTimeout(4000);  // Invoke http.setReadTimeout.
            http.setRequestProperty("Authorization", "Bearer " + secret);  // Invoke http.setRequestProperty.
            http.setRequestProperty("Content-Type", "application/json");  // Invoke http.setRequestProperty.
            http.setDoOutput(true);  // Invoke http.setDoOutput.
            JsonObject body = new JsonObject();  // Declare body and initialize it with new JsonObject(). Construct a new JsonObject instance.
            body.addProperty("minute", codeMinute);  // Write the named scalar field into the JSON object (body.addProperty).
            // Handle the case where (!boundServer.isEmpty()). Invoke boundServer.isEmpty.
            if (!boundServer.isEmpty()) body.addProperty("boundServerId",boundServer);
            body.addProperty("loader", loader);  // Write the named scalar field into the JSON object (body.addProperty).
            body.addProperty("minecraftVersion", WorldMetrics.VERSION);  // Write the named scalar field into the JSON object (body.addProperty).
            // Start the protected operation and close the declared resources on exit. Declare out and initialize it with http.getOutputStream().
            try (OutputStream out = http.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            // Declare status and initialize it with http.getResponseCode(). Read the HTTP response status (http.getResponseCode).
            int status = http.getResponseCode();
            if (status == 202) return null;  // Handle the case where (status == 202). Return null to the caller.
            // Handle the case where (status != 200). Abort this branch by raising new IOException("Pairing service unavailable").
            if (status != 200) throw new IOException("Pairing service unavailable");
            // Start the protected operation and close the declared resources on exit. Declare in and initialize it with http.getInputStream().
            try (InputStream in = http.getInputStream()) {
                // Declare json and initialize it with new String(in.readNBytes(2048), StandardCharsets.UTF_8). Construct a new String instance.
                String json = new String(in.readNBytes(2048), StandardCharsets.UTF_8);
                // Return UUID.fromString(JsonParser.parseString(json).getAsJsonObject().get("serverId").getAsString()).toString() to the caller.
                return UUID.fromString(JsonParser.parseString(json).getAsJsonObject().get("serverId").getAsString()).toString();
            }  // End this block in poll().
        } finally { http.disconnect(); }  // Release the HTTP connection (http.disconnect).
    }  // End this block in poll().

    // [Sync] Request cancellation of pending pairing work.
    @Override public void close() { worker.shutdownNow(); }
}  // End this block in poll().
// ◆ Feature | Manage private pairing codes, cooldowns and the credentials for a linked world.
