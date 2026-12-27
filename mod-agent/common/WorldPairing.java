package edu.petra.igso.mods;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.ComponentUtils;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

/** Pair from the local host’s chat or the dedicated host’s private configuration file. */
final class WorldPairing implements AutoCloseable {
    private static final String API = "https://yggavdeekbljfqfyvfog.supabase.co/functions/v1/igso-api";
    private final Path file;
    private final String secret;
    private final URI telemetry;
    private final String boundServer;
    private boolean rejected;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "igso-pairing");
        thread.setDaemon(true);
        return thread;
    });
    private Future<String> request;
    private long issued;
    private long nextCheck;
    private long nextPoll;


    // [Sync] Load the private proof and endpoint for a pairing attempt.
    private WorldPairing(Path file, Properties values) {
        this.file = file;
        boundServer = values.getProperty("pairing-bound-server","");
        secret = values.getProperty("pairing-secret", "");
        if (!secret.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("Invalid pending configuration");
        issued = Long.parseLong(values.getProperty("pairing-issued", "0"));
        telemetry = LinkSettings.endpoint(values.getProperty("endpoint", ""));
        if (!telemetry.getPath().endsWith("/telemetry") || telemetry.getQuery() != null)
            throw new IllegalArgumentException("Invalid pairing endpoint");
    }

    // [Sync] Check whether the endpoint matches the configured pairing service.
    static boolean cloud(URI endpoint) {
        return endpoint.toString().equals(System.getProperty("igso.api.url",API)+"/telemetry");
    }

    // [Sync] Resolve the private configuration path for this world.
    static Path configFor(MinecraftServer server) throws IOException {
        Path save = server.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT).toRealPath();
        Path marker = save.resolve("igso-world-id");
        if (!Files.exists(marker)) {
            try { Files.writeString(marker,UUID.randomUUID().toString(),StandardOpenOption.CREATE_NEW); }
            catch (FileAlreadyExistsException existing) { /* A marker already identifies this save. */ }
        }
        UUID world = UUID.fromString(Files.readString(marker).trim());
        String binding = digest(save.toString()+"/"+world).substring(0,32);
        return Path.of("config","igso-worlds",binding,"igso.properties");
    }

    // The integrated game identifies the host by profile even when guests can use commands.
    // [Sync] Check whether the player owns the integrated server.
    static boolean isHost(MinecraftServer server, ServerPlayer player) {
        // A dedicated server has no local player who can prove ownership through chat.
        return !server.isDedicatedServer() && player.getGameProfile().equals(server.getSingleplayerProfile());
    }

    // Use Minecraft's effective operator check so changes take effect on the next sample.
    // [Sync] Check the player’s operator status on the running server.
    static boolean isOperator(MinecraftServer server, ServerPlayer player) {
        // The build script adapts this lookup for releases using NameAndId.
        return server.getPlayerList().isOp(player.getGameProfile());
    }

    // [Sync] Decide whether the host or an explicitly authorized operator can request a code.
    static boolean canIssue(MinecraftServer server, ServerPlayer player) {
        // A LAN host may enable cheats for guests without adding them to the operator list.
        return (isHost(server, player) && isOperator(server,player)) ||
                server.getPlayerList().getOps().get(player.getGameProfile()) != null;
    }

    // [Sync] Calculate how long the requester must wait before renewing a code.
    static long waitSeconds(Path file, long now) throws IOException {
        if (!Files.exists(file)) return 0;
        long last = Long.parseLong(read(file).getProperty("pairing-command-at", "0"));
        long elapsed = Math.max(0L, now - last);
        return elapsed >= 60000L ? 0L : (60000L - elapsed + 999L) / 1000L;
    }

    // [Sync] Generate private pairing properties for a new link.
    private static Properties newProof(int seconds) {
        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        Properties values = new Properties();
        values.setProperty("pairing-secret", HexFormat.of().formatHex(random));
        values.setProperty("pairing-issued", Long.toString(minute()));
        values.setProperty("pairing-access", "host-v1");
        values.setProperty("interval-seconds", Integer.toString(seconds));
        String base = System.getProperty("igso.api.url", API).replaceFirst("/+$", "");
        values.setProperty("endpoint", LinkSettings.endpoint(base + "/telemetry").toString());
        return values;
    }

    // [Sync] Save a fresh proof while preserving the requested server binding.
    static WorldPairing renew(Path file, int seconds, String bound, boolean privateMaps) throws IOException {
        Properties values = newProof(seconds);
        values.setProperty("pairing-command-at", Long.toString(System.currentTimeMillis()));
        if (bound != null) values.setProperty("pairing-bound-server",bound);
        if (!privateMaps) values.setProperty("pairing-access","op-v1");
        write(file, values, true);
        return new WorldPairing(file, values);
    }

    // [Sync] Report whether a pairing request is still being tracked.
    boolean hasRequest() { return request != null; }

    // [Sync] Read or initialize the world’s stored pairing state.
    static WorldPairing load(Path file) throws IOException {
        if (!Files.exists(file)) {
            Files.createDirectories(file.getParent());
            Properties values = newProof(1);
            try { write(file, values, false); } catch (FileAlreadyExistsException raced) { /* Use the existing file. */ }
        }
        Properties values = read(file);
        if (!values.containsKey("pairing-secret")) return null; // Existing manually provisioned files also work.
        // Discard any pending proof that an older connector might have shown to an operator.
        if (!Set.of("host-v1","op-v1").contains(values.getProperty("pairing-access",""))) {
            // Start a new proof with 256 bits of random input.
            byte[] random = new byte[32];
            // Generate locally so the dashboard never chooses the host's secret.
            new SecureRandom().nextBytes(random);
            // Keep the proof in the private config between server restarts.
            values.setProperty("pairing-secret", HexFormat.of().formatHex(random));
            // Start the ten-minute pairing window now.
            values.setProperty("pairing-issued", Long.toString(minute()));
            // Mark this proof as issued through host-only pairing.
            values.setProperty("pairing-access", "host-v1");
            // Replace only the unpaired file after generating the new proof.
            write(file, values, true);
        }
        return new WorldPairing(file, values);
    }

    // [Sync] Persist a slower sampling interval for a congested connection.
    static boolean adaptInterval(Path file, LinkSettings active) throws IOException {
        Properties values = read(file);
        if (!active.serverId.toString().equals(values.getProperty("server-id")) ||
                !active.agentKey.equals(values.getProperty("agent-key")) ||
                !"1".equals(values.getProperty("interval-seconds","1"))) return false;
        values.setProperty("interval-seconds","3");
        write(file,values,true);
        return true;
    }

    // [Sync] Read the private world settings from the properties file.
    private static Properties read(Path file) throws IOException {
        Properties values = new Properties();
        try (Reader input = Files.newBufferedReader(file)) { values.load(input); }
        return values;
    }

    // [Sync] Save the private properties through a temporary file.
    private static void write(Path file, Properties values, boolean replace) throws IOException {
        Path tmp = Files.createTempFile(file.getParent(), ".igso-", ".tmp");
        try {
            try (Writer out = Files.newBufferedWriter(tmp)) { values.store(out, "Private IGSO connector settings"); }
            if (!replace) { Files.move(tmp, file); return; }
            try {
                Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException unsupported) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally { Files.deleteIfExists(tmp); }
    }

    // [Sync] Return the current time in whole minutes for pairing.
    private static long minute() { return Instant.now().getEpochSecond() / 60; }

    // [Sync] Convert a pairing value to its digest representation.
    static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }

    // [Sync] Send the code privately to the requester or store it for the server console.
    void deliver(ServerPlayer operator) throws IOException {
        if (operator == null) {
            Properties values = read(file);
            values.setProperty("pairing-code",displayCode());
            write(file,values,true);
        } else {
            String hint = boundServer.isEmpty() ? "IGSO pairing code (click to copy): " :
                    "IGSO code for the existing owner's Settings > Pair this world (click to copy): ";
            operator.sendSystemMessage(Component.literal(hint).append(ComponentUtils.copyOnClickText(displayCode())));
        }
    }

    // [Sync] Format the pairing proof and issue time as a readable code.
    private String displayCode() {
        String proof = digest("igso-pair-v1/" + issued + "/" + secret).substring(0, 16);
        return (Long.toString(issued, 36) + "-" + proof.substring(0,4) + "-" + proof.substring(4,8) + "-" + proof.substring(8,12) + "-" + proof.substring(12)).toUpperCase(Locale.ROOT);
    }

    // This method runs only on the game thread. HTTP runs on the private worker.
    // [Sync] Check the pending result and schedule HTTP polling on the pairing worker.
    boolean tick(MinecraftServer server, String loader, boolean allowPoll) throws IOException {
        long now = System.nanoTime();
        if (nextCheck != 0 && now - nextCheck < 0) return false;
        nextCheck = now + TimeUnit.SECONDS.toNanos(1);
        if (request != null && request.isDone()) {
            try {
                String id = request.get();
                if (id != null) {
                    if (!boundServer.isEmpty() && !boundServer.equals(id)) {
                        // Older dashboards can accept a code for the wrong entry. Keep this world's owner link intact.
                        rejected = true;
                        return false;
                    }
                    Properties values = read(file);
                    if (!secret.equals(values.getProperty("pairing-secret"))) return true;
                    values.remove("pairing-secret");
                    values.remove("pairing-issued");
                    values.remove("pairing-bound-server");
                    // Remove the readable code after the dashboard confirms the connection.
                    values.remove("pairing-code");
                    values.setProperty("server-id", id);
                    values.setProperty("agent-key", digest("igso-agent-v1/" + secret));
                    write(file, values, true);
                    return true;
                }
            } catch (ExecutionException unavailable) {
                nextPoll = now + TimeUnit.SECONDS.toNanos(15);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } finally { request = null; }
        }
        if (rejected || minute() >= issued + 10 || issued > minute() + 1) return false;
        if (allowPoll && request == null && (nextPoll == 0 || now - nextPoll >= 0)) {
            long codeMinute = issued;
            request = worker.submit(() -> poll(loader, codeMinute));
            nextPoll = now + TimeUnit.SECONDS.toNanos(5);
        }
        return false;
    }

    // [Sync on worker] Contact the pairing service and return the response to the game thread.
    private String poll(String loader, long codeMinute) throws IOException {
        HttpURLConnection http = (HttpURLConnection) telemetry.resolve("pairings/finish").toURL().openConnection();
        try {
            http.setInstanceFollowRedirects(false);
            http.setRequestMethod("POST");
            http.setConnectTimeout(3000);
            http.setReadTimeout(4000);
            http.setRequestProperty("Authorization", "Bearer " + secret);
            http.setRequestProperty("Content-Type", "application/json");
            http.setDoOutput(true);
            JsonObject body = new JsonObject();
            body.addProperty("minute", codeMinute);
            if (!boundServer.isEmpty()) body.addProperty("boundServerId",boundServer);
            body.addProperty("loader", loader);
            body.addProperty("minecraftVersion", WorldMetrics.VERSION);
            try (OutputStream out = http.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            int status = http.getResponseCode();
            if (status == 202) return null;
            if (status != 200) throw new IOException("Pairing service unavailable");
            try (InputStream in = http.getInputStream()) {
                String json = new String(in.readNBytes(2048), StandardCharsets.UTF_8);
                return UUID.fromString(JsonParser.parseString(json).getAsJsonObject().get("serverId").getAsString()).toString();
            }
        } finally { http.disconnect(); }
    }

    // [Sync] Request cancellation of pending pairing work.
    @Override public void close() { worker.shutdownNow(); }
}
// ◆ Feature | Manage private pairing codes, cooldowns and the credentials for a linked world.
