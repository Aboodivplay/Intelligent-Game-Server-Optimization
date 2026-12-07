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
    private Path upgradeFile, primary;
    private LinkSettings settings;
    private TelemetrySender sender;
    private CrashReports reports;
    private OperatingSystemMXBean cpu;
    private boolean opened;
    private long previous;
    private int ticks;
    private long mapSequence;
    private DistanceControl control;

    WorldLink(String loader) {
        this.loader = loader;
    }

    private void open(MinecraftServer server, long now) {
        opened = true;
        try {
            Path file = WorldPairing.configFor(server);
            pairing = WorldPairing.load(file);
            if (pairing != null) return;
            settings = new LinkSettings(file);
            control = new DistanceControl();
            reports = new CrashReports(settings);
            cpu = ManagementFactory.getPlatformMXBean(OperatingSystemMXBean.class);
            if (cpu != null) cpu.getCpuLoad();
            previous = now;
            sender = new TelemetrySender(settings);
            // Keep telemetry active while the local host proves ownership of an older link.
            if (!settings.hostPaired && WorldPairing.cloud(settings.endpoint)) {
                primary=file;
                upgradeFile=file.resolveSibling("host-upgrade.properties");
                upgrade=WorldPairing.load(upgradeFile);
                if (upgrade==null) finishUpgrade();
            }
        } catch (IOException | RuntimeException unavailable) {
            // Point the host to the folder used by per-world configurations.
            LOG.log(System.Logger.Level.WARNING, "IGSO could not start. Check config/igso-worlds/ and reopen the world.");
        }
    }

    private void finishUpgrade() throws IOException {
        if (!new LinkSettings(upgradeFile).hostPaired) throw new IOException("Incomplete host pairing");
        java.nio.file.Files.move(upgradeFile,primary,java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        onStop();
    }

    void onTick(MinecraftServer server) {
        long now = System.nanoTime();
        if (!opened) {
            open(server, now);
            return;
        }
        if (pairing != null) {
            try {
                if (pairing.tick(server, loader)) {
                    onStop();
                    open(server, now);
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
                if(upgrade.tick(server,loader)) { finishUpgrade(); return; }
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
            try { sample.add("playerMap", PlayerMap.snapshot(server, settings.hostPaired, mapSequence++)); }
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

    void onStop() {
        if (upgrade!=null) upgrade.close();
        upgrade=null;
        if (pairing != null) pairing.close();
        pairing = null;
        if (reports != null) reports.close();
        reports = null;
        if (sender != null) sender.close();
        sender = null;
        settings = null;
        cpu = null;
        opened = false;
        mapSequence = 0;
        ticks = 0;
    }
}
