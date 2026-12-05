package edu.petra.igso.mods;

import com.google.gson.*;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.level.levelgen.Heightmap;

/** Samples already loaded chunks. Operators and the local host are removed before serialization. */
final class PlayerMap {
    static JsonObject snapshot(MinecraftServer server) {
        JsonObject map = new JsonObject(), addons = new JsonObject();
        JsonArray players = new JsonArray();
        for (String id : new String[]{"xaerominimap","xaeroworldmap","journeymap"}) {
            String version = MapAddons.version(id);
            if (!version.isEmpty()) addons.addProperty(id,version);
        }
        for (ServerLevel level : server.getAllLevels()) {
            for (ServerPlayer player : level.players()) {
                if (players.size() >= 32 || WorldPairing.hiddenPlayer(server, player)) continue;
                JsonObject row = new JsonObject();
                row.addProperty("name",player.getName().getString());
                row.addProperty("x",player.getBlockX()); row.addProperty("y",player.getBlockY()); row.addProperty("z",player.getBlockZ());
                String dimension = level.dimension().toString();
                row.addProperty("dimension",dimension.substring(dimension.lastIndexOf(" / ")+3).replace("]",""));
                JsonArray heights = new JsonArray();
                for (int dz=-2; dz<=2; dz++) for (int dx=-2; dx<=2; dx++) {
                    var chunk = level.getChunkSource().getChunkNow((player.getBlockX()>>4)+dx,(player.getBlockZ()>>4)+dz);
                    if (chunk == null) heights.add(JsonNull.INSTANCE);
                    else heights.add(chunk.getHeight(Heightmap.Types.WORLD_SURFACE,8,8));
                }
                row.add("heights",heights);
                players.add(row);
            }
        }
        map.add("players",players); map.add("addons",addons);
        return map;
    }
}
