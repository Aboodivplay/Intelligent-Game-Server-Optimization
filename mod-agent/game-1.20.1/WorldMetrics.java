package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.
import net.minecraft.server.level.ServerLevel;  // Use ServerLevel from net.minecraft.server.level.

final class WorldMetrics {  // Declare the WorldMetrics class.
    static final String VERSION = "1.20.1";  // Declare VERSION and initialize it with "1.20.1".

    // [Sync] Read the average server tick duration in milliseconds.
    static double mspt(MinecraftServer server) {
        return server.getAverageTickTime();  // Return server.getAverageTickTime() to the caller. Invoke server.getAverageTickTime.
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
// ◆ Feature | Read tick duration and entity counts through the Minecraft 1.20.1 API.
