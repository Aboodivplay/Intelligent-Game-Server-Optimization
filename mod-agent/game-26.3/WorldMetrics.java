package edu.petra.igso.mods;

import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;

final class WorldMetrics {
    static final String VERSION = "26.3";

    // [Sync] Read the average server tick duration in milliseconds.
    static double mspt(MinecraftServer server) {
        return server.getAverageTickTimeNanos() / 1_000_000.0;
    }

    // [Sync] Count loaded entities across the server’s dimensions.
    static int entities(MinecraftServer server) {
        int count = 0;
        for (ServerLevel level : server.getAllLevels()) {
            for (Object ignored : level.getAllEntities()) count++;
        }
        return count;
    }
}
// ○ Supporting | Provide the version-specific measurements for newer Minecraft builds.
