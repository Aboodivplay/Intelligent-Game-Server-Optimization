package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import com.google.gson.JsonObject;  // Use JsonObject from com.google.gson.
import com.sun.management.OperatingSystemMXBean;  // Use OperatingSystemMXBean from com.sun.management.
import java.io.IOException;  // Use IOException from java.io.
import java.lang.management.ManagementFactory;  // Use ManagementFactory from java.lang.management.
import java.nio.file.Path;  // Use Path from java.nio.file.
import java.time.Instant;  // Use Instant from java.time.
import java.util.UUID;  // Use UUID from java.util.
import java.util.concurrent.TimeUnit;  // Use TimeUnit from java.util.concurrent.
import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.

/** One link per active world. Only the logical server reads the world and its player count. */
final class WorldLink {  // Declare the WorldLink class.
    // Declare LOG and initialize it with System.getLogger("IGSO"). Invoke System.getLogger.
    private static final System.Logger LOG = System.getLogger("IGSO");
    private final String loader;  // Keep loader as a field of type String.
    private WorldPairing pairing;  // Keep pairing as a field of type WorldPairing.
    private WorldPairing upgrade;  // Keep upgrade as a field of type WorldPairing.
    private boolean rotationPending;  // Keep rotationPending as a field of type boolean.
    private UUID requestingOperator;  // Keep requestingOperator as a field of type UUID.
    private Path upgradeFile, primary;  // Keep primary as a field of type upgradeFile,.
    private LinkSettings settings;  // Keep settings as a field of type LinkSettings.
    private TelemetrySender sender;  // Keep sender as a field of type TelemetrySender.
    private CrashReports reports;  // Keep reports as a field of type CrashReports.
    private OperatingSystemMXBean cpu;  // Keep cpu as a field of type OperatingSystemMXBean.
    private XaeroTerrain terrain;  // Keep terrain as a field of type XaeroTerrain.
    private boolean opened;  // Keep opened as a field of type boolean.
    private long previous;  // Keep previous as a field of type long.
    private int ticks;  // Keep ticks as a field of type int.
    private long mapSequence;  // Keep mapSequence as a field of type long.
    private DistanceControl control;  // Keep control as a field of type DistanceControl.

    // [Sync] Remember the loader used by this world.
    WorldLink(String loader) {
        this.loader = loader;  // Update this.loader = loader.
    }  // End this block in WorldLink().

    // [Sync] Initialize pairing or resume delivery with existing settings.
    private void open(MinecraftServer server, long now) {
        opened = true;  // Update opened = true.
        try {  // Start the operation whose errors are handled below.
            // Declare file and initialize it with WorldPairing.configFor(server). Invoke WorldPairing.configFor.
            Path file = WorldPairing.configFor(server);
            primary = file;  // Update primary = file.
            // Update upgradeFile = file.resolveSibling("host-upgrade.properties"). Invoke file.resolveSibling.
            upgradeFile = file.resolveSibling("host-upgrade.properties");
            pairing = WorldPairing.load(file);  // Update pairing = WorldPairing.load(file). Invoke WorldPairing.load.
            if (pairing != null) return;  // Handle the case where (pairing != null). Exit this method immediately.
            settings = new LinkSettings(file);  // Update settings = new LinkSettings(file). Construct a new LinkSettings instance.
            // Handle the case where (!server.isDedicatedServer() && settings.hostPaired). Check whether the server is dedicated (server.isDedicatedServer).
            if (!server.isDedicatedServer() && settings.hostPaired)
                // Update terrain = new XaeroTerrain(server.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT)). Construct a new XaeroTerrain instance.
                terrain = new XaeroTerrain(server.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT));
            control = new DistanceControl();  // Update control = new DistanceControl(). Construct a new DistanceControl instance.
            reports = new CrashReports(settings);  // Update reports = new CrashReports(settings). Construct a new CrashReports instance.
            // Update cpu = ManagementFactory.getPlatformMXBean(OperatingSystemMXBean.class). Invoke ManagementFactory.getPlatformMXBean.
            cpu = ManagementFactory.getPlatformMXBean(OperatingSystemMXBean.class);
            if (cpu != null) cpu.getCpuLoad();  // Handle the case where (cpu != null). Invoke cpu.getCpuLoad.
            previous = now;  // Update previous = now.
            sender = new TelemetrySender(settings);  // Update sender = new TelemetrySender(settings). Construct a new TelemetrySender instance.
            // Keep telemetry active while the local host proves ownership of an older link.
            // Handle the case where (WorldPairing.cloud(settings.endpoint) && ((!settings.hostPaired && !settings.operatorOnly) || java.nio.file.Files.exists(upgradeFile))).
            if (WorldPairing.cloud(settings.endpoint) && ((!settings.hostPaired && !settings.operatorOnly) || java.nio.file.Files.exists(upgradeFile))) {
                upgrade=WorldPairing.load(upgradeFile);  // Update upgrade = WorldPairing.load(upgradeFile). Invoke WorldPairing.load.
                if (upgrade==null) finishUpgrade();  // Handle the case where (upgrade == null). Invoke finishUpgrade.
            }  // End this block in open().
        // Handle IOException | RuntimeException unavailable from the protected operation. Declare unavailable with the declared Java type.
        } catch (IOException | RuntimeException unavailable) {
            // Point the host to the folder used by per-world configurations.
            LOG.log(System.Logger.Level.WARNING, "IGSO could not start. Check config/igso-worlds/ and reopen the world.");  // Invoke LOG.log.
        }  // End this block in open().
    }  // End this block in open().

    // [Sync] Check the requester and cooldown before scheduling a new pairing code.
    String requestCode(MinecraftServer server, net.minecraft.server.level.ServerPlayer operator) throws IOException {
        if (!opened) open(server, System.nanoTime());  // Handle the case where (!opened). Invoke open.
        // Handle the case where (pairing == null && (settings == null || !WorldPairing.cloud(settings.endpoint))). Invoke WorldPairing.cloud.
        if (pairing == null && (settings == null || !WorldPairing.cloud(settings.endpoint))) {
            // Return "Use a direct IGSO dashboard connection for code pairing." to the caller.
            return "Use a direct IGSO dashboard connection for code pairing.";
        }  // End this block in requestCode().
        // Handle the case where (rotationPending). Return "IGSO is already preparing your new code." to the caller.
        if (rotationPending) return "IGSO is already preparing your new code.";
        // The timestamp follows the world across restarts and successful re-pairing.
        // Declare pendingFile and initialize it with pairing != null || !java.nio.file.Files.exists(upgradeFile) ? primary : upgradeFile. Invoke java.nio.file.Files.exists.
        Path pendingFile = pairing != null || !java.nio.file.Files.exists(upgradeFile) ? primary : upgradeFile;
        // Declare seconds and initialize it with WorldPairing.waitSeconds(pendingFile, System.currentTimeMillis()). Invoke WorldPairing.waitSeconds.
        long seconds = WorldPairing.waitSeconds(pendingFile, System.currentTimeMillis());
        // Handle the case where (seconds > 0). Return "Wait " + seconds + " seconds before requesting another pairing code." to the caller.
        if (seconds > 0) return "Wait " + seconds + " seconds before requesting another pairing code.";
        // Update requestingOperator = operator == null ? null : operator.getUUID(). Invoke operator.getUUID.
        requestingOperator = operator == null ? null : operator.getUUID();
        rotationPending = true;  // Update rotationPending = true.
        return null;  // Signal that no usable result is available to the caller.
    }  // End this block in requestCode().

    // [Sync] Prepare a fresh pairing attempt for the current world.
    private void startRequestedPairing(MinecraftServer server) throws IOException {
        WorldPairing current = pairing != null ? pairing : upgrade;  // Declare current and initialize it with pairing != null ? pairing : upgrade.
        // Let a claim already in flight write its acknowledgement before changing the proof.
        // Handle the case where (current != null && current.hasRequest()). Invoke current.hasRequest. Exit this method immediately.
        if (current != null && current.hasRequest()) return;
        boolean initial = pairing != null;  // Declare initial and initialize it with pairing != null.
        Path target = initial ? primary : upgradeFile;  // Declare target and initialize it with initial ? primary : upgradeFile.
        // Declare player and initialize it with requestingOperator == null ? null : server.getPlayerList().getPlayer(requestingOperator).
        var player = requestingOperator == null ? null : server.getPlayerList().getPlayer(requestingOperator);
        // Handle the case where (requestingOperator != null && (player == null || !WorldPairing.canIssue(server, player))). Invoke WorldPairing.canIssue.
        if (requestingOperator != null && (player == null || !WorldPairing.canIssue(server,player))) {
            rotationPending = false;  // Update rotationPending = false.
            return;  // Exit startRequestedPairing() without returning a value.
        }  // End this block in startRequestedPairing().
        // Declare hostAuthority and initialize it with player == null || WorldPairing.isHost(server, player). Invoke WorldPairing.isHost.
        boolean hostAuthority = player == null || WorldPairing.isHost(server,player);
        // An OP can renew the same owner's link. A new OP-only link carries metrics alone.
        // Declare bound and initialize it with !hostAuthority && !initial ? settings.serverId.toString() : null. Invoke settings.serverId.toString.
        String bound = !hostAuthority && !initial ? settings.serverId.toString() : null;
        // Declare privateMaps and initialize it with hostAuthority || (bound != null && settings.hostPaired).
        boolean privateMaps = hostAuthority || (bound != null && settings.hostPaired);
        // Declare fresh and initialize it with WorldPairing.renew(target, initial ? 1 : sender.interval, bound, privateMaps). Invoke WorldPairing.renew.
        WorldPairing fresh = WorldPairing.renew(target, initial ? 1 : sender.interval,bound,privateMaps);
        if (current != null) current.close();  // Handle the case where (current != null). Release the resource (current.close).
        if (initial) pairing = fresh;  // Handle the case where (initial). Update pairing = fresh.
        else upgrade = fresh;  // Update upgrade = fresh.
        rotationPending = false;  // Update rotationPending = false.
        fresh.deliver(player);  // Invoke fresh.deliver.
        // Handle the case where (player == null). Invoke LOG.log.
        if (player == null) LOG.log(System.Logger.Level.INFO, "IGSO: copy pairing-code from " + target.toAbsolutePath());
    }  // End this block in startRequestedPairing().

    // [Sync] Finish switching the connector to its updated settings.
    private void finishUpgrade() throws IOException {
        // Construct a new LinkSettings instance.
        new LinkSettings(upgradeFile); // Validate the completed credentials before replacing the active link.
        java.nio.file.Files.move(upgradeFile,primary,java.nio.file.StandardCopyOption.REPLACE_EXISTING);  // Invoke java.nio.file.Files.move.
        onStop();  // Invoke onStop.
    }  // End this block in finishUpgrade().

    // [Sync] Process pending instructions and queue a reading when its interval has elapsed.
    void onTick(MinecraftServer server) {
        long now = System.nanoTime();  // Declare now and initialize it with System.nanoTime(). Invoke System.nanoTime.
        if (!opened) {  // Handle the case where (!opened).
            open(server, now);  // Invoke open.
            return;  // Exit onTick() without returning a value.
        }  // End this block in onTick().
        if (rotationPending) {  // Handle the case where (rotationPending).
            try { startRequestedPairing(server); }  // Start the protected operation. Invoke startRequestedPairing.
            // Handle IOException | RuntimeException failed from the protected operation. Declare failed with the declared Java type.
            catch (IOException | RuntimeException failed) {
                rotationPending = false;  // Update rotationPending = false.
                // Invoke LOG.log.
                LOG.log(System.Logger.Level.WARNING, "IGSO could not save the replacement code. Check the world configuration directory.");
            }  // End this block in onTick().
        }  // End this block in onTick().
        boolean pendingBeforeTransition = rotationPending;  // Declare pendingBeforeTransition and initialize it with rotationPending.
        if (pairing != null) {  // Handle the case where (pairing != null).
            try {  // Start the operation whose errors are handled below.
                // Handle the case where (pairing.tick(server, loader, !rotationPending)). Invoke pairing.tick.
                if (pairing.tick(server, loader, !rotationPending)) {
                    onStop();  // Invoke onStop.
                    open(server, now);  // Invoke open.
                    rotationPending = pendingBeforeTransition;  // Update rotationPending = pendingBeforeTransition.
                }  // End this block in onTick().
            // Handle IOException | RuntimeException failure from the protected operation. Declare failure with the declared Java type.
            } catch (IOException | RuntimeException failure) {
                onStop();  // Invoke onStop.
                opened = true;  // Update opened = true.
                // Invoke LOG.log.
                LOG.log(System.Logger.Level.WARNING, "IGSO could not update pairing. Check the config folder and reopen the world.");
            }  // End this block in onTick().
            return;  // Exit onTick() without returning a value.
        }  // End this block in onTick().
        if (upgrade!=null) {  // Handle the case where (upgrade != null).
            try {  // Start the operation whose errors are handled below.
                // Handle the case where (upgrade.tick(server, loader, !rotationPending)). Invoke upgrade.tick.
                if (upgrade.tick(server, loader, !rotationPending)) {
                    finishUpgrade();  // Invoke finishUpgrade.
                    rotationPending = pendingBeforeTransition;  // Update rotationPending = pendingBeforeTransition.
                    return;  // Exit onTick() without returning a value.
                }  // End this block in onTick().
            // Handle IOException | RuntimeException failure from the protected operation. Declare failure with the declared Java type.
            } catch(IOException | RuntimeException failure) {
                upgrade.close();upgrade=null;  // Release the resource (upgrade.close). Update upgrade = null.
                LOG.log(System.Logger.Level.WARNING,"Host pairing upgrade interrupted. Restart the world to retry.");  // Invoke LOG.log.
            }  // End this block in onTick().
        }  // End this block in onTick().
        if (sender == null) return;  // Handle the case where (sender == null). Exit this method immediately.
        // Declare permit and initialize it with sender.instruction.getAndSet(null). Atomically read the previous value and replace it (sender.instruction.getAndSet).
        String permit=sender.instruction.getAndSet(null);
        if (permit!=null && settings.hostPaired) {  // Handle the case where (permit != null && settings.hostPaired).
            // Pass the value to the supplied consumer or control handler (control.accept).
            control.accept(permit, () -> ServerDistance.read(server), n -> ServerDistance.apply(server,n),System.currentTimeMillis(), now);
        }  // End this block in onTick().
        // Handle the case where (sender.interval == 1 && sender.slowLink.getAndSet(false)). Atomically read the previous value and replace it (sender.slowLink.getAndSet).
        if (sender.interval == 1 && sender.slowLink.getAndSet(false)) {
            try {  // Start the operation whose errors are handled below.
                // Handle the case where (WorldPairing.adaptInterval(primary, settings)). Invoke WorldPairing.adaptInterval. Update sender.interval = 3.
                if (WorldPairing.adaptInterval(primary,settings)) sender.interval = 3;
            // Handle IOException unavailable from the protected operation. Declare unavailable with the declared Java type.
            } catch (IOException unavailable) {
                LOG.log(System.Logger.Level.WARNING,"IGSO could not save the sampling interval.");  // Invoke LOG.log.
            }  // End this block in onTick().
        }  // End this block in onTick().
        int period=sender.interval;  // Declare period and initialize it with sender.interval.
        ticks++;  // Update the counter by one in ticks++;.
        long elapsed = now - previous;  // Declare elapsed and initialize it with now - previous.
        // Handle the case where (elapsed < TimeUnit.SECONDS.toNanos(period)). Invoke TimeUnit.SECONDS.toNanos. Exit this method immediately.
        if (elapsed < TimeUnit.SECONDS.toNanos(period)) return;
        // Declare tps and initialize it with Math.min(20.0, ticks * 1.0E9 / elapsed). Invoke Math.min.
        double tps = Math.min(20.0, ticks * 1_000_000_000.0 / elapsed);
        ticks = 0;  // Update ticks = 0.
        previous = now;  // Update previous = now.

        try {  // Start the operation whose errors are handled below.
            // Declare load and initialize it with cpu == null ? -1 : cpu.getCpuLoad(). Invoke cpu.getCpuLoad.
            double load = cpu==null ? -1 : cpu.getCpuLoad();
            double mspt = WorldMetrics.mspt(server);  // Declare mspt and initialize it with WorldMetrics.mspt(server). Invoke WorldMetrics.mspt.
            // Missing sensor values remain explicit so incomplete inputs never reach a model.
            Runtime heap = Runtime.getRuntime();  // Declare heap and initialize it with Runtime.getRuntime(). Invoke Runtime.getRuntime.
            // Declare used and initialize it with heap.totalMemory() - heap.freeMemory(). Invoke heap.totalMemory.
            long used = heap.totalMemory() - heap.freeMemory();
            long max = heap.maxMemory();  // Declare max and initialize it with heap.maxMemory(). Invoke heap.maxMemory.
            JsonObject sample = new JsonObject();  // Declare sample and initialize it with new JsonObject(). Construct a new JsonObject instance.
            sample.addProperty("serverId", settings.serverId.toString());  // Associate this reading with the paired dashboard server.
            sample.addProperty("sampleId", UUID.randomUUID().toString());  // Generate one ID for this reading so retries can be deduplicated.
            sample.addProperty("timestamp", Instant.now().toString());  // Record the capture time in UTC rather than the eventual upload time.
            sample.addProperty("intervalSeconds", period);  // Include intervalSeconds in the outgoing telemetry payload.
            sample.addProperty("worldSession",control.session);  // Keep readings from the same launch together for forecasting.
            // Handle the case where (settings.hostPaired && ServerDistance.read(server) > 0). Read from the supplied input or setting (ServerDistance.read).
            if (settings.hostPaired && ServerDistance.read(server)>0) {
                sample.addProperty("distance",ServerDistance.read(server));  // Include distance in the outgoing telemetry payload.
                sample.addProperty("verified",control.verified());  // Include verified in the outgoing telemetry payload.
                sample.addProperty("receipt",control.receipt);  // Include receipt in the outgoing telemetry payload.
            }  // End this block in onTick().
            sample.addProperty("platform", loader);  // Include platform in the outgoing telemetry payload.
            sample.addProperty("minecraftVersion", WorldMetrics.VERSION);  // Include minecraftVersion in the outgoing telemetry payload.
            // Convert available host CPU load to a percentage capped at 100, otherwise send null.
            sample.addProperty("cpu", Double.isFinite(load) && load>=0 ? Double.valueOf(Math.min(100.0, 100 * load)) : null);
            sample.addProperty("memory", used * 100.0 / max);  // Express used JVM heap as a percentage of the maximum heap.
            sample.addProperty("memoryUsedMb", used / 1048576);  // Include memoryUsedMb in the outgoing telemetry payload.
            sample.addProperty("memoryMaxMb", max / 1048576);  // Include memoryMaxMb in the outgoing telemetry payload.
            sample.addProperty("tps", tps);  // Include the tick rate measured during this sample interval.
            // Send tick duration only if it is finite and nonnegative.
            sample.addProperty("mspt",Double.isFinite(mspt) && mspt>=0 ? Double.valueOf(mspt) : null);
            sample.addProperty("players", server.getPlayerCount());  // Count the players currently connected to this server.
            sample.addProperty("entities", WorldMetrics.entities(server));  // Count loaded entities across the active dimensions.
            // Legacy links keep sending regular readings while OP locations require host pairing.
            // Start the protected operation.
            try { if (!settings.operatorOnly) sample.add("playerMap", PlayerMap.snapshot(server, settings.hostPaired, mapSequence++, terrain)); }
            // Handle RuntimeException | LinkageError mapUnavailable from the protected operation. Declare mapUnavailable with the declared Java type.
            catch (RuntimeException | LinkageError mapUnavailable) {
                // A third-party block may fail to provide a map color. Keep the measurements flowing.
            }  // End this block in onTick().
            sender.offer(sample.toString());  // Offer the value to the bounded queue without blocking (sender.offer). Invoke sample.toString.
        // Handle RuntimeException | LinkageError failure from the protected operation. Declare failure with the declared Java type.
        } catch (RuntimeException | LinkageError failure) {
            // A failed sensor must not interrupt a world tick. Retry on the next world open.
            onStop();  // Invoke onStop.
            opened = true;  // Update opened = true.
            // Invoke LOG.log. Invoke failure.getClass().getSimpleName.
            LOG.log(System.Logger.Level.WARNING, "IGSO sampling stopped (" + failure.getClass().getSimpleName()
                    // Supply + "). Check the connector version for this world.") as part of onTick.
                    + "). Check the connector version for this world.");
        }  // End this block in onTick().
    }  // End this block in onTick().

    // [Sync] Release the world’s monitoring and pairing resources on shutdown.
    void onStop() {
        rotationPending = false;  // Update rotationPending = false.
        if (upgrade!=null) upgrade.close();  // Handle the case where (upgrade != null). Release the resource (upgrade.close).
        upgrade=null;  // Update upgrade = null.
        if (pairing != null) pairing.close();  // Handle the case where (pairing != null). Release the resource (pairing.close).
        pairing = null;  // Update pairing = null.
        if (reports != null) reports.close();  // Handle the case where (reports != null). Release the resource (reports.close).
        reports = null;  // Update reports = null.
        if (sender != null) sender.close();  // Handle the case where (sender != null). Release the resource (sender.close).
        sender = null;  // Update sender = null.
        if (terrain != null) terrain.close();  // Handle the case where (terrain != null). Release the resource (terrain.close).
        terrain = null;  // Update terrain = null.
        settings = null;  // Update settings = null.
        cpu = null;  // Update cpu = null.
        opened = false;  // Update opened = false.
        mapSequence = 0;  // Update mapSequence = 0.
        ticks = 0;  // Update ticks = 0.
    }  // End this block in onStop().
}  // End this block in onStop().
// ★ Core | Measure performance on server ticks, build each sample and pass it to TelemetrySender.
