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
    private final Set<UUID> notified = new HashSet<>();
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "igso-pairing");
        thread.setDaemon(true);
        return thread;
    });
    private Future<String> request;
    private long issued;
    private long nextCheck;
    private long nextPoll;
    // Remember which code was written so a dedicated host only needs a file update on rotation.
    private long published = -1;

    private WorldPairing(Path file, Properties values) {
        this.file = file;
        secret = values.getProperty("pairing-secret", "");
        if (!secret.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("Invalid pending configuration");
        issued = Long.parseLong(values.getProperty("pairing-issued", "0"));
        telemetry = LinkSettings.endpoint(values.getProperty("endpoint", ""));
        if (!telemetry.getPath().endsWith("/telemetry") || telemetry.getQuery() != null)
            throw new IllegalArgumentException("Invalid pairing endpoint");
    }

    static boolean cloud(URI endpoint) {
        return endpoint.toString().equals(System.getProperty("igso.api.url",API)+"/telemetry");
    }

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
    static boolean isHost(MinecraftServer server, ServerPlayer player) {
        // A dedicated server has no local player who can prove ownership through chat.
        return !server.isDedicatedServer() && player.getGameProfile().equals(server.getSingleplayerProfile());
    }

    // Use Minecraft's effective operator check so changes take effect on the next sample.
    static boolean isOperator(MinecraftServer server, ServerPlayer player) {
        // The build script adapts this lookup for releases using NameAndId.
        return server.getPlayerList().isOp(player.getGameProfile());
    }

    static long waitSeconds(Path file, long now) throws IOException {
        if (!Files.exists(file)) return 0;
        long last = Long.parseLong(read(file).getProperty("pairing-command-at", "0"));
        long elapsed = Math.max(0L, now - last);
        return elapsed >= 60000L ? 0L : (60000L - elapsed + 999L) / 1000L;
    }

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

    static WorldPairing renew(Path file, int seconds) throws IOException {
        Properties values = newProof(seconds);
        values.setProperty("pairing-command-at", Long.toString(System.currentTimeMillis()));
        write(file, values, true);
        return new WorldPairing(file, values);
    }

    boolean hasRequest() { return request != null; }

    static WorldPairing load(Path file) throws IOException {
        if (!Files.exists(file)) {
            Files.createDirectories(file.getParent());
            Properties values = newProof(1);
            try { write(file, values, false); } catch (FileAlreadyExistsException raced) { /* Use the existing file. */ }
        }
        Properties values = read(file);
        if (!values.containsKey("pairing-secret")) return null; // Existing manually provisioned files also work.
        // Discard any pending proof that an older connector might have shown to an operator.
        if (!"host-v1".equals(values.getProperty("pairing-access"))) {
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

    private static Properties read(Path file) throws IOException {
        Properties values = new Properties();
        try (Reader input = Files.newBufferedReader(file)) { values.load(input); }
        return values;
    }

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

    private static long minute() { return Instant.now().getEpochSecond() / 60; }

    static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }

    private String displayCode() {
        String proof = digest("igso-pair-v1/" + issued + "/" + secret).substring(0, 16);
        return (Long.toString(issued, 36) + "-" + proof.substring(0,4) + "-" + proof.substring(4,8) + "-" + proof.substring(8,12) + "-" + proof.substring(12)).toUpperCase(Locale.ROOT);
    }

    // This method runs only on the game thread. HTTP runs on the private worker.
    boolean tick(MinecraftServer server, String loader, boolean allowPoll) throws IOException {
        long now = System.nanoTime();
        if (nextCheck != 0 && now - nextCheck < 0) return false;
        nextCheck = now + TimeUnit.SECONDS.toNanos(1);
        if (request != null && request.isDone()) {
            try {
                String id = request.get();
                if (id != null) {
                    Properties values = read(file);
                    if (!secret.equals(values.getProperty("pairing-secret"))) return true;
                    values.remove("pairing-secret");
                    values.remove("pairing-issued");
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
        List<ServerPlayer> admins = new ArrayList<>();
        for (ServerPlayer player : server.getPlayerList().getPlayers()) {
            // Only the local game host can receive the code in chat.
            if (isHost(server, player)) admins.add(player);
        }
        notified.retainAll(admins.stream().map(ServerPlayer::getUUID).toList());
        // A dedicated host can pair from disk without a player joining.
        if (admins.isEmpty() && !server.isDedicatedServer()) return false;
        long current = minute();
        if (issued > current + 1 || current >= issued + 10) {
            Properties values = read(file);
            if (!secret.equals(values.getProperty("pairing-secret"))) return true;
            issued = current;
            values.setProperty("pairing-issued", Long.toString(issued));
            write(file, values, true);
            notified.clear();
        }
        // Publish the current dedicated code only to the private host configuration.
        if (server.isDedicatedServer() && published != issued) {
            // Read the current file in case the host installed a manual configuration.
            Properties values = read(file);
            // Reopen the link when the config has changed externally.
            if (!secret.equals(values.getProperty("pairing-secret"))) return true;
            // Only this short-lived value should be pasted into the dashboard.
            values.setProperty("pairing-code", displayCode());
            // Use the existing private temporary file and replace the old config in one move.
            write(file, values, true);
            // Avoid touching disk again until the code expires.
            published = issued;
        }
        for (ServerPlayer player : admins) {
            if (notified.add(player.getUUID())) {
                player.sendSystemMessage(Component.literal("IGSO pairing code (click to copy). Existing dashboard? Settings > Pair this world. New server? Connect server. ")
                        .append(ComponentUtils.copyOnClickText(displayCode())));
            }
        }
        if (allowPoll && request == null && (nextPoll == 0 || now - nextPoll >= 0)) {
            long codeMinute = issued;
            request = worker.submit(() -> poll(loader, codeMinute));
            nextPoll = now + TimeUnit.SECONDS.toNanos(5);
        }
        return false;
    }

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

    @Override public void close() { worker.shutdownNow(); }
}
