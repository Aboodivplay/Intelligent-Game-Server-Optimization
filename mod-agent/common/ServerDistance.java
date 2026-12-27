package edu.petra.igso.mods;

import net.minecraft.server.MinecraftServer;

/** Unverified game versions remain in monitoring mode. */
final class ServerDistance {
    // [Sync] Return zero to indicate that this build cannot adjust distance.
    static int read(MinecraftServer server) { return 0; }
    // [Sync] Reject changes on builds without a supported distance adapter.
    static void apply(MinecraftServer server,int value) { throw new UnsupportedOperationException(); }
}
// ◆ Feature | Provide the default distance adapter for builds without the Forge 1.20.1 implementation.
