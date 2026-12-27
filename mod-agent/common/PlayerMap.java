package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import com.google.gson.*;  // Use * from com.google.gson.
import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.
import net.minecraft.server.level.ServerLevel;  // Use ServerLevel from net.minecraft.server.level.
import net.minecraft.server.level.ServerPlayer;  // Use ServerPlayer from net.minecraft.server.level.
import net.minecraft.world.level.levelgen.Heightmap;  // Use Heightmap from net.minecraft.world.level.levelgen.

/** Samples already loaded chunks. Only host-paired links may include operators. */
final class PlayerMap {  // Declare the PlayerMap class.
    // [Sync] Build the position and identity fields for one permitted player.
    static JsonObject card(ServerLevel level,ServerPlayer player,boolean operator){
        JsonObject row = new JsonObject();  // Declare row and initialize it with new JsonObject(). Construct a new JsonObject instance.
        // Let the private dashboard distinguish operators from regular players.
        row.addProperty("operator", operator);  // Write the named scalar field into the JSON object (row.addProperty).
        // Write the named scalar field into the JSON object (row.addProperty). Invoke player.getName().getString.
        row.addProperty("name",player.getName().getString());
        // Write the named scalar field into the JSON object (row.addProperty). Invoke player.getBlockX.
        row.addProperty("x",player.getBlockX()); row.addProperty("y",player.getBlockY()); row.addProperty("z",player.getBlockZ());
        // Declare dimension and initialize it with level.dimension().toString(). Invoke level.dimension().toString.
        String dimension = level.dimension().toString();
        // Write the named scalar field into the JSON object (row.addProperty). Invoke dimension.substring(dimension.lastIndexOf(" / ") + 3).replace.
        row.addProperty("dimension",dimension.substring(dimension.lastIndexOf(" / ")+3).replace("]",""));
        JsonArray heights = new JsonArray();  // Declare heights and initialize it with new JsonArray(). Construct a new JsonArray instance.
        for (int dz=-2; dz<=2; dz++) for (int dx=-2; dx<=2; dx++) {  // Repeat the loop while dz <= 2.
            try {  // Start the operation whose errors are handled below.
            // Declare chunk and initialize it with level.getChunkSource().getChunkNow((player.getBlockX() >> 4) + dx, (player.getBlockZ() >> 4) + dz).
            var chunk = level.getChunkSource().getChunkNow((player.getBlockX()>>4)+dx,(player.getBlockZ()>>4)+dz);
            // Handle the case where (chunk == null). Append the value to the target collection or JSON structure (heights.add).
            if (chunk == null) heights.add(JsonNull.INSTANCE);
            // Append the value to the target collection or JSON structure (heights.add). Invoke chunk.getHeight.
            else heights.add(chunk.getHeight(Heightmap.Types.WORLD_SURFACE,8,8));
            // Handle LinkageError | RuntimeException missing from the protected operation. Declare missing with the declared Java type.
            } catch (LinkageError | RuntimeException missing) { heights.add(JsonNull.INSTANCE); }
        }  // End this block in card().
        row.add("heights",heights);  // Append the value to the target collection or JSON structure (row.add).
        row.addProperty("mapSource","xaero-unavailable");  // Write the named scalar field into the JSON object (row.addProperty).
        // Write the named scalar field into the JSON object (row.addProperty). Invoke Math.floorMod.
        row.addProperty("heading",Math.floorMod(Math.round(player.getYRot()),360));
        return row;  // Return row to the caller.
    }  // End this block in card().

    // Build one private snapshot for this world using the access mode of its saved pairing.
    // [Sync] Collect the permitted player cards and available map data for this update.
    static JsonObject snapshot(MinecraftServer server, boolean hostPaired, long sequence, XaeroTerrain terrain) {
        // Declare map and initialize it with new JsonObject(). Construct a new JsonObject instance. Declare addons and initialize it with new JsonObject().
        JsonObject map = new JsonObject(), addons = new JsonObject();
        JsonArray players = new JsonArray();  // Declare players and initialize it with new JsonArray(). Construct a new JsonArray instance.
        // Iterate with id in new String[]{"xaerominimap", "xaeroworldmap", "journeymap"}; handle one element at a time. Declare id with the declared Java type.
        for (String id : new String[]{"xaerominimap","xaeroworldmap","journeymap"}) {
            String version;  // Declare version with the declared Java type.
            // Start the protected operation.
            try { version=MapAddons.version(id); } catch (LinkageError | RuntimeException unavailable) { continue; }
            if (!version.isEmpty()) addons.addProperty(id,version);  // Handle the case where (!version.isEmpty()). Invoke version.isEmpty.
        }  // End this block in snapshot().
        ServerPlayer localHost = null;  // Declare localHost and initialize it with null.
        // Declare levels and initialize it with new java.util.HashMap<>(). Construct a new java.util.HashMap<> instance.
        java.util.Map<ServerPlayer,ServerLevel> levels = new java.util.HashMap<>();
        // Declare guests and initialize it with new java.util.ArrayList<>(). Construct a new java.util.ArrayList<> instance.
        java.util.List<ServerPlayer> guests = new java.util.ArrayList<>();
        // Iterate with level in server.getAllLevels(); handle one element at a time. Declare level with the declared Java type.
        for (ServerLevel level : server.getAllLevels()) {
            // Iterate with player in level.players(); handle one element at a time. Declare player with the declared Java type.
            for (ServerPlayer player : level.players()) {
                // Handle the case where (WorldPairing.isHost(server, player)). Invoke WorldPairing.isHost.
                if (WorldPairing.isHost(server, player)) {
                    if (hostPaired) {  // Handle the case where (hostPaired).
                        localHost = player;  // Update localHost = player.
                        levels.put(player, level);  // Store the entry under its key (levels.put).
                    }  // End this block in snapshot().
                // Handle the case where (hostPaired || !WorldPairing.isOperator(server, player)). Invoke WorldPairing.isOperator.
                } else if (hostPaired || !WorldPairing.isOperator(server, player)) {
                    guests.add(player);  // Append the value to the target collection or JSON structure (guests.add).
                    levels.put(player, level);  // Store the entry under its key (levels.put).
                }  // End this block in snapshot().
            }  // End this block in snapshot().
        }  // End this block in snapshot().
        // Keep each packet bounded. Show the paired LAN host on every page and rotate the guests.
        int seats = localHost == null ? 32 : 31;  // Declare seats and initialize it with localHost == null ? 32 : 31.
        // Declare pages and initialize it with Math.max(1, (guests.size() + seats - 1) / seats). Invoke Math.max.
        int pages = Math.max(1, (guests.size() + seats - 1) / seats);
        // Declare page and initialize it with (int)Math.floorMod(sequence, (long)pages). Invoke Math.floorMod.
        int page = (int) Math.floorMod(sequence, (long) pages);
        map.addProperty("page", page + 1);  // Write the named scalar field into the JSON object (map.addProperty).
        map.addProperty("pages", pages);  // Write the named scalar field into the JSON object (map.addProperty).
        if (localHost != null) {  // Handle the case where (localHost != null).
            // Declare hostCard and initialize it with card(levels.get(localHost), localHost, WorldPairing.isOperator(server, localHost)). Invoke card.
            JsonObject hostCard = card(levels.get(localHost), localHost, WorldPairing.isOperator(server, localHost));
            hostCard.addProperty("host", true);  // Write the named scalar field into the JSON object (hostCard.addProperty).
            players.add(hostCard);  // Append the value to the target collection or JSON structure (players.add).
        }  // End this block in snapshot().
        if (pages > 1) guests.sort(java.util.Comparator.comparing(ServerPlayer::getUUID));  // Handle the case where (pages > 1). Invoke guests.sort.
        int start = page * seats;  // Declare start and initialize it with page * seats.
        // Repeat the loop while index < Math.min(start + seats, guests.size()).
        for (int index = start; index < Math.min(start + seats, guests.size()); index++) {
            // Declare guest and initialize it with guests.get(index). Look up the requested entry (guests.get).
            ServerPlayer guest = guests.get(index);
            // Append the value to the target collection or JSON structure (players.add). Invoke card.
            players.add(card(levels.get(guest), guest, WorldPairing.isOperator(server, guest)));
        }  // End this block in snapshot().
        // Handle the case where (hostPaired && terrain != null && addons.has("xaeroworldmap")). Invoke addons.has.
        if (hostPaired && terrain != null && addons.has("xaeroworldmap")) {
            // Stay below the endpoint's packet budget even on a full 32-player page.
            // Declare size and initialize it with players.size() <= 3 ? 80 : players.size() <= 11 ? 40 : 20. Invoke players.size.
            int size = players.size() <= 3 ? 80 : players.size() <= 11 ? 40 : 20;
            // Iterate with entry in players; handle one element at a time. Declare entry with the declared Java type.
            for (var entry : players) terrain.attach(entry.getAsJsonObject(),size);
        }  // End this block in snapshot().
        // Explain to a legacy owner why the operator cards are still hidden.
        map.addProperty("hostPaired", hostPaired);  // Write the named scalar field into the JSON object (map.addProperty).
        map.add("players",players); map.add("addons",addons);  // Append the value to the target collection or JSON structure (map.add).
        return map;  // Return map to the caller.
    }  // End this block in snapshot().
}  // End this block in snapshot().
// ◆ Feature | Collect the permitted player positions and nearby terrain for the private map.
