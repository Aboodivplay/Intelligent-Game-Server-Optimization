package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.
import net.minecraft.server.level.ServerLevel;  // Use ServerLevel from net.minecraft.server.level.

final class WorldMetrics {  // Declare the WorldMetrics class.
    static final String VERSION = "26.3";  // Declare VERSION and initialize it with "26.3".

    // [Sync] Read the average server tick duration in milliseconds.
    static double mspt(MinecraftServer server) {
        // Return server.getAverageTickTimeNanos() / 1000000.0 to the caller. Invoke server.getAverageTickTimeNanos.
        return server.getAverageTickTimeNanos() / 1_000_000.0;
    }  // End this block in mspt().

    // [Sync] Count loaded entities across the server’s dimensions.
    static int entities(MinecraftServer server) {
        int count = 0;  // Declare count and initialize it with 0.
        // Iterate with level in server.getAllLevels(); handle one element at a time. Declare level with the declared Java type.
        for (ServerLevel level : server.getAllLevels()) {
            for (Object ignored : level.getAllEntities()) count++;  // Iterate with ignored in level.getAllEntities(); handle one element at a time.
        }  // End this block in entities().
        return count;  // Return count to the caller.
    }  // End this block in entities().
}  // End this block in entities().
// ○ Supporting | Provide the version-specific measurements for newer Minecraft builds.
