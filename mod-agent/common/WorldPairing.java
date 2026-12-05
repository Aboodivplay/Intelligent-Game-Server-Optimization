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

/** While unlinked, only the world owner or an explicit dedicated-server operator sees the code. */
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

    private WorldPairing(Path file, Properties values) {
        this.file = file;
        secret = values.getProperty("pairing-secret", "");
        if (!secret.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("Invalid pending configuration");
        issued = Long.parseLong(values.getProperty("pairing-issued", "0"));
        telemetry = LinkSettings.endpoint(values.getProperty("endpoint", ""));
        if (!telemetry.getPath().endsWith("/telemetry") || telemetry.getQuery() != null)
            throw new IllegalArgumentException("Invalid pairing endpoint");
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

    static boolean hiddenPlayer(MinecraftServer server, ServerPlayer player) {
        return player.getGameProfile().equals(server.getSingleplayerProfile())
            || server.getPlayerList().isOp(player.getGameProfile());
    }

    static WorldPairing load(Path file) throws IOException {
        if (!Files.exists(file)) {
            Files.createDirectories(file.getParent());
            byte[] random = new byte[32];
            new SecureRandom().nextBytes(random);
            Properties values = new Properties();
            values.setProperty("pairing-secret", HexFormat.of().formatHex(random));
            values.setProperty("pairing-issued", Long.toString(minute()));
            values.setProperty("interval-seconds", "1");
            String base = System.getProperty("igso.api.url", API).replaceFirst("/+$", "");
            values.setProperty("endpoint", LinkSettings.endpoint(base + "/telemetry").toString());
            try { write(file, values, false); } catch (FileAlreadyExistsException raced) { /* Use the existing file. */ }
        }
        Properties values = read(file);
        if (!values.containsKey("pairing-secret")) return null; // Existing manually provisioned files also work.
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
    boolean tick(MinecraftServer server, String loader) throws IOException {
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
            // On LAN, enabling cheats for guests must not grant connector ownership.
            boolean admin = server.isDedicatedServer() ? server.getPlayerList().getOps().get(player.getGameProfile()) != null
                    : player.getGameProfile().equals(server.getSingleplayerProfile());
            if (admin) admins.add(player);
        }
        notified.retainAll(admins.stream().map(ServerPlayer::getUUID).toList());
        if (admins.isEmpty()) return false;
        long current = minute();
        if (issued > current + 1 || current >= issued + 10) {
            Properties values = read(file);
            if (!secret.equals(values.getProperty("pairing-secret"))) return true;
            issued = current;
            values.setProperty("pairing-issued", Long.toString(issued));
            write(file, values, true);
            notified.clear();
        }
        for (ServerPlayer player : admins) {
            if (notified.add(player.getUUID())) {
                player.sendSystemMessage(Component.literal("IGSO: Minecraft dashboard > Connect server > Pair with code. Click to copy: ")
                        .append(ComponentUtils.copyOnClickText(displayCode())));
            }
        }
        if (request == null && (nextPoll == 0 || now - nextPoll >= 0)) {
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
