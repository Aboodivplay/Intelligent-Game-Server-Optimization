package edu.petra.igso.mods;

import com.google.gson.JsonObject;
import com.sun.management.OperatingSystemMXBean;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Path;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import net.minecraft.server.MinecraftServer;

/** One link per active world. Only the logical server reads the world and its player count. */
final class WorldLink {
    private static final System.Logger LOG = System.getLogger("IGSO");
    private final String loader;
    private WorldPairing pairing;
    private WorldPairing upgrade;
    private boolean rotationPending;
    private UUID requestingOperator;
    private Path upgradeFile, primary;
    private LinkSettings settings;
    private TelemetrySender sender;
    private CrashReports reports;
    private OperatingSystemMXBean cpu;
    private XaeroTerrain terrain;
    private boolean opened;
    private long previous;
    private int ticks;
    private long mapSequence;
    private DistanceControl control;

    // [Sync] Remember the loader used by this world.
    WorldLink(String loader) {
        this.loader = loader;
    }

    // [Sync] Initialize pairing or resume delivery with existing settings.
    private void open(MinecraftServer server, long now) {
        opened = true;
        try {
            Path file = WorldPairing.configFor(server);
            primary = file;
            upgradeFile = file.resolveSibling("host-upgrade.properties");
            pairing = WorldPairing.load(file);
            if (pairing != null) return;
            settings = new LinkSettings(file);
            if (!server.isDedicatedServer() && settings.hostPaired)
                terrain = new XaeroTerrain(server.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT));
            control = new DistanceControl();
            reports = new CrashReports(settings);
            cpu = ManagementFactory.getPlatformMXBean(OperatingSystemMXBean.class);
            if (cpu != null) cpu.getCpuLoad();
            previous = now;
            sender = new TelemetrySender(settings);
            // Keep telemetry active while the local host proves ownership of an older link.
            if (WorldPairing.cloud(settings.endpoint) && ((!settings.hostPaired && !settings.operatorOnly) || java.nio.file.Files.exists(upgradeFile))) {
                upgrade=WorldPairing.load(upgradeFile);
                if (upgrade==null) finishUpgrade();
            }
        } catch (IOException | RuntimeException unavailable) {
            // Point the host to the folder used by per-world configurations.
            LOG.log(System.Logger.Level.WARNING, "IGSO could not start. Check config/igso-worlds/ and reopen the world.");
        }
    }

    // [Sync] Check the requester and cooldown before scheduling a new pairing code.
    String requestCode(MinecraftServer server, net.minecraft.server.level.ServerPlayer operator) throws IOException {
        if (!opened) open(server, System.nanoTime());
        if (pairing == null && (settings == null || !WorldPairing.cloud(settings.endpoint))) {
            return "Use a direct IGSO dashboard connection for code pairing.";
        }
        if (rotationPending) return "IGSO is already preparing your new code.";
        // The timestamp follows the world across restarts and successful re-pairing.
        Path pendingFile = pairing != null || !java.nio.file.Files.exists(upgradeFile) ? primary : upgradeFile;
        long seconds = WorldPairing.waitSeconds(pendingFile, System.currentTimeMillis());
        if (seconds > 0) return "Wait " + seconds + " seconds before requesting another pairing code.";
        requestingOperator = operator == null ? null : operator.getUUID();
        rotationPending = true;
        return null;
    }

    // [Sync] Prepare a fresh pairing attempt for the current world.
    private void startRequestedPairing(MinecraftServer server) throws IOException {
        WorldPairing current = pairing != null ? pairing : upgrade;
        // Let a claim already in flight write its acknowledgement before changing the proof.
        if (current != null && current.hasRequest()) return;
        boolean initial = pairing != null;
        Path target = initial ? primary : upgradeFile;
        var player = requestingOperator == null ? null : server.getPlayerList().getPlayer(requestingOperator);
        if (requestingOperator != null && (player == null || !WorldPairing.canIssue(server,player))) {
            rotationPending = false;
            return;
        }
        boolean hostAuthority = player == null || WorldPairing.isHost(server,player);
        // An OP can renew the same owner's link. A new OP-only link carries metrics alone.
        String bound = !hostAuthority && !initial ? settings.serverId.toString() : null;
        boolean privateMaps = hostAuthority || (bound != null && settings.hostPaired);
        WorldPairing fresh = WorldPairing.renew(target, initial ? 1 : sender.interval,bound,privateMaps);
        if (current != null) current.close();
        if (initial) pairing = fresh;
        else upgrade = fresh;
        rotationPending = false;
        fresh.deliver(player);
        if (player == null) LOG.log(System.Logger.Level.INFO, "IGSO: copy pairing-code from " + target.toAbsolutePath());
    }

    // [Sync] Finish switching the connector to its updated settings.
    private void finishUpgrade() throws IOException {
        new LinkSettings(upgradeFile); // Validate the completed credentials before replacing the active link.
        java.nio.file.Files.move(upgradeFile,primary,java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        onStop();
    }

    // [Sync] Process pending instructions and queue a reading when its interval has elapsed.
    void onTick(MinecraftServer server) {
        long now = System.nanoTime();
        if (!opened) {
            open(server, now);
            return;
        }
        if (rotationPending) {
            try { startRequestedPairing(server); }
            catch (IOException | RuntimeException failed) {
                rotationPending = false;
                LOG.log(System.Logger.Level.WARNING, "IGSO could not save the replacement code. Check the world configuration directory.");
            }
        }
        boolean pendingBeforeTransition = rotationPending;
        if (pairing != null) {
            try {
                if (pairing.tick(server, loader, !rotationPending)) {
                    onStop();
                    open(server, now);
                    rotationPending = pendingBeforeTransition;
                }
            } catch (IOException | RuntimeException failure) {
                onStop();
                opened = true;
                LOG.log(System.Logger.Level.WARNING, "IGSO could not update pairing. Check the config folder and reopen the world.");
            }
            return;
        }
        if (upgrade!=null) {
            try {
                if (upgrade.tick(server, loader, !rotationPending)) {
                    finishUpgrade();
                    rotationPending = pendingBeforeTransition;
                    return;
                }
            } catch(IOException | RuntimeException failure) {
                upgrade.close();upgrade=null;
                LOG.log(System.Logger.Level.WARNING,"Host pairing upgrade interrupted. Restart the world to retry.");
            }
        }
        if (sender == null) return;
        String permit=sender.instruction.getAndSet(null);
        if (permit!=null && settings.hostPaired) {
            control.accept(permit, () -> ServerDistance.read(server), n -> ServerDistance.apply(server,n),System.currentTimeMillis(), now);
        }
        if (sender.interval == 1 && sender.slowLink.getAndSet(false)) {
            try {
                if (WorldPairing.adaptInterval(primary,settings)) sender.interval = 3;
            } catch (IOException unavailable) {
                LOG.log(System.Logger.Level.WARNING,"IGSO could not save the sampling interval.");
            }
        }
        int period=sender.interval;
        ticks++;
        long elapsed = now - previous;
        if (elapsed < TimeUnit.SECONDS.toNanos(period)) return;
        double tps = Math.min(20.0, ticks * 1_000_000_000.0 / elapsed);
        ticks = 0;
        previous = now;

        try {
            double load = cpu==null ? -1 : cpu.getCpuLoad();
            double mspt = WorldMetrics.mspt(server);
            // Missing sensor values remain explicit so incomplete inputs never reach a model.
            Runtime heap = Runtime.getRuntime();
            long used = heap.totalMemory() - heap.freeMemory();
            long max = heap.maxMemory();
            JsonObject sample = new JsonObject();
            sample.addProperty("serverId", settings.serverId.toString());
            sample.addProperty("sampleId", UUID.randomUUID().toString());
            sample.addProperty("timestamp", Instant.now().toString());
            sample.addProperty("intervalSeconds", period);
            sample.addProperty("worldSession",control.session);
            if (settings.hostPaired && ServerDistance.read(server)>0) {
                sample.addProperty("distance",ServerDistance.read(server));
                sample.addProperty("verified",control.verified());
                sample.addProperty("receipt",control.receipt);
            }
            sample.addProperty("platform", loader);
            sample.addProperty("minecraftVersion", WorldMetrics.VERSION);
            sample.addProperty("cpu", Double.isFinite(load) && load>=0 ? Double.valueOf(Math.min(100.0, 100 * load)) : null);
            sample.addProperty("memory", used * 100.0 / max);
            sample.addProperty("memoryUsedMb", used / 1048576);
            sample.addProperty("memoryMaxMb", max / 1048576);
            sample.addProperty("tps", tps);
            sample.addProperty("mspt",Double.isFinite(mspt) && mspt>=0 ? Double.valueOf(mspt) : null);
            sample.addProperty("players", server.getPlayerCount());
            sample.addProperty("entities", WorldMetrics.entities(server));
            // Legacy links keep sending regular readings while OP locations require host pairing.
            try { if (!settings.operatorOnly) sample.add("playerMap", PlayerMap.snapshot(server, settings.hostPaired, mapSequence++, terrain)); }
            catch (RuntimeException | LinkageError mapUnavailable) {
                // A third-party block may fail to provide a map color. Keep the measurements flowing.
            }
            sender.offer(sample.toString());
        } catch (RuntimeException | LinkageError failure) {
            // A failed sensor must not interrupt a world tick. Retry on the next world open.
            onStop();
            opened = true;
            LOG.log(System.Logger.Level.WARNING, "IGSO sampling stopped (" + failure.getClass().getSimpleName()
                    + "). Check the connector version for this world.");
        }
    }

    // [Sync] Release the world’s monitoring and pairing resources on shutdown.
    void onStop() {
        rotationPending = false;
        if (upgrade!=null) upgrade.close();
        upgrade=null;
        if (pairing != null) pairing.close();
        pairing = null;
        if (reports != null) reports.close();
        reports = null;
        if (sender != null) sender.close();
        sender = null;
        if (terrain != null) terrain.close();
        terrain = null;
        settings = null;
        cpu = null;
        opened = false;
        mapSequence = 0;
        ticks = 0;
    }
}
// ★ Core | Measure performance on server ticks, build each sample and pass it to TelemetrySender.
