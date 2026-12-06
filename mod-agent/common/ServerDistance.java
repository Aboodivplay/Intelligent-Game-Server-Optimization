package edu.petra.igso.mods;

import net.minecraft.server.MinecraftServer;

/** Unverified game versions remain in monitoring mode. */
final class ServerDistance {
    static int read(MinecraftServer server) { return 0; }
    static void apply(MinecraftServer server,int value) { throw new UnsupportedOperationException(); }
}
