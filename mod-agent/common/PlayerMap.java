package edu.petra.igso.mods;

import com.google.gson.*;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.level.levelgen.Heightmap;

/** Samples already loaded chunks. Only host-paired links may include operators. */
final class PlayerMap {
    // [Sync] Build the position and identity fields for one permitted player.
    static JsonObject card(ServerLevel level,ServerPlayer player,boolean operator){
        JsonObject row = new JsonObject();
        // Let the private dashboard distinguish operators from regular players.
        row.addProperty("operator", operator);
        row.addProperty("name",player.getName().getString());
        row.addProperty("x",player.getBlockX()); row.addProperty("y",player.getBlockY()); row.addProperty("z",player.getBlockZ());
        String dimension = level.dimension().toString();
        row.addProperty("dimension",dimension.substring(dimension.lastIndexOf(" / ")+3).replace("]",""));
        JsonArray heights = new JsonArray();
        for (int dz=-2; dz<=2; dz++) for (int dx=-2; dx<=2; dx++) {
            try {
            var chunk = level.getChunkSource().getChunkNow((player.getBlockX()>>4)+dx,(player.getBlockZ()>>4)+dz);
            if (chunk == null) heights.add(JsonNull.INSTANCE);
            else heights.add(chunk.getHeight(Heightmap.Types.WORLD_SURFACE,8,8));
            } catch (LinkageError | RuntimeException missing) { heights.add(JsonNull.INSTANCE); }
        }
        row.add("heights",heights);
        row.addProperty("mapSource","xaero-unavailable");
        row.addProperty("heading",Math.floorMod(Math.round(player.getYRot()),360));
        return row;
    }

    // Build one private snapshot for this world using the access mode of its saved pairing.
    // [Sync] Collect the permitted player cards and available map data for this update.
    static JsonObject snapshot(MinecraftServer server, boolean hostPaired, long sequence, XaeroTerrain terrain) {
        JsonObject map = new JsonObject(), addons = new JsonObject();
        JsonArray players = new JsonArray();
        for (String id : new String[]{"xaerominimap","xaeroworldmap","journeymap"}) {
            String version;
            try { version=MapAddons.version(id); } catch (LinkageError | RuntimeException unavailable) { continue; }
            if (!version.isEmpty()) addons.addProperty(id,version);
        }
        ServerPlayer localHost = null;
        java.util.Map<ServerPlayer,ServerLevel> levels = new java.util.HashMap<>();
        java.util.List<ServerPlayer> guests = new java.util.ArrayList<>();
        for (ServerLevel level : server.getAllLevels()) {
            for (ServerPlayer player : level.players()) {
                if (WorldPairing.isHost(server, player)) {
                    if (hostPaired) {
                        localHost = player;
                        levels.put(player, level);
                    }
                } else if (hostPaired || !WorldPairing.isOperator(server, player)) {
                    guests.add(player);
                    levels.put(player, level);
                }
            }
        }
        // Keep each packet bounded. Show the paired LAN host on every page and rotate the guests.
        int seats = localHost == null ? 32 : 31;
        int pages = Math.max(1, (guests.size() + seats - 1) / seats);
        int page = (int) Math.floorMod(sequence, (long) pages);
        map.addProperty("page", page + 1);
        map.addProperty("pages", pages);
        if (localHost != null) {
            JsonObject hostCard = card(levels.get(localHost), localHost, WorldPairing.isOperator(server, localHost));
            hostCard.addProperty("host", true);
            players.add(hostCard);
        }
        if (pages > 1) guests.sort(java.util.Comparator.comparing(ServerPlayer::getUUID));
        int start = page * seats;
        for (int index = start; index < Math.min(start + seats, guests.size()); index++) {
            ServerPlayer guest = guests.get(index);
            players.add(card(levels.get(guest), guest, WorldPairing.isOperator(server, guest)));
        }
        if (hostPaired && terrain != null && addons.has("xaeroworldmap")) {
            // Stay below the endpoint's packet budget even on a full 32-player page.
            int size = players.size() <= 3 ? 80 : players.size() <= 11 ? 40 : 20;
            for (var entry : players) terrain.attach(entry.getAsJsonObject(),size);
        }
        // Explain to a legacy owner why the operator cards are still hidden.
        map.addProperty("hostPaired", hostPaired);
        map.add("players",players); map.add("addons",addons);
        return map;
    }
}
// ◆ Feature | Collect the permitted player positions and nearby terrain for the private map.
