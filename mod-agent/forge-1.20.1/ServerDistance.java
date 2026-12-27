package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.

/** Updates the running server. Restarting reloads the server.properties value. */
final class ServerDistance {  // Declare the ServerDistance class.
    // [Sync] Read the server’s current simulation distance in chunks.
    static int read(MinecraftServer server) {
        // Return server.isDedicatedServer() ? server.getPlayerList().getSimulationDistance() : 0 to the caller.
        return server.isDedicatedServer()?server.getPlayerList().getSimulationDistance():0;
    }  // End this block in read().
    // [Sync] Set the Forge server’s simulation distance to the authorized value.
    static void apply(MinecraftServer server,int value) {
        // Handle the case where (server.isDedicatedServer()). Check whether the server is dedicated (server.isDedicatedServer).
        if (server.isDedicatedServer()) server.getPlayerList().setSimulationDistance(value);
    }  // End this block in apply().
}  // End this block in apply().
// ◆ Feature | Read and apply simulation distance on the supported Forge server.
