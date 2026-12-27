package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.

/** Unverified game versions remain in monitoring mode. */
final class ServerDistance {  // Declare the ServerDistance class.
    // [Sync] Return zero to indicate that this build cannot adjust distance.
    static int read(MinecraftServer server) { return 0; }
    // [Sync] Reject changes on builds without a supported distance adapter.
    static void apply(MinecraftServer server,int value) { throw new UnsupportedOperationException(); }
}  // End this block in ServerDistance.
// ◆ Feature | Provide the default distance adapter for builds without the Forge 1.20.1 implementation.
