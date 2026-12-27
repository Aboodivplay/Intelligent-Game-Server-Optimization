package edu.petra.igso.mods;

import net.minecraft.server.MinecraftServer;

/** Updates the running server. Restarting reloads the server.properties value. */
final class ServerDistance {
    // [Sync] Read the server’s current simulation distance in chunks.
    static int read(MinecraftServer server) {
        return server.isDedicatedServer()?server.getPlayerList().getSimulationDistance():0;
    }
    // [Sync] Set the Forge server’s simulation distance to the authorized value.
    static void apply(MinecraftServer server,int value) {
        if (server.isDedicatedServer()) server.getPlayerList().setSimulationDistance(value);
    }
}
// ◆ Feature | Read and apply simulation distance on the supported Forge server.
