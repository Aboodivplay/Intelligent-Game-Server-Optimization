package edu.petra.igso.mods;

import net.minecraft.server.MinecraftServer;

/** Unverified game versions remain in monitoring mode. */
final class ServerDistance {
    static int read(MinecraftServer server) { return 0; }
    static void apply(MinecraftServer server,int value) { throw new UnsupportedOperationException(); }
}
// ◆ Feature | Provide the default distance adapter for builds without the Forge 1.20.1 implementation.
