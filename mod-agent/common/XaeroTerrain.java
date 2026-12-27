package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import com.google.gson.JsonObject;  // Use JsonObject from com.google.gson.
import java.io.IOException;  // Use IOException from java.io.
import java.nio.file.Files;  // Use Files from java.nio.file.
import java.nio.file.Path;  // Use Path from java.nio.file.
import java.util.Base64;  // Use Base64 from java.util.
import java.util.LinkedHashMap;  // Use LinkedHashMap from java.util.
import java.util.Map;  // Use Map from java.util.
import java.util.concurrent.ArrayBlockingQueue;  // Use ArrayBlockingQueue from java.util.concurrent.
import java.util.concurrent.ThreadPoolExecutor;  // Use ThreadPoolExecutor from java.util.concurrent.
import java.util.concurrent.TimeUnit;  // Use TimeUnit from java.util.concurrent.

/** Reads Xaero's saved surface colors for this integrated world on a bounded background worker. */
final class XaeroTerrain implements AutoCloseable {  // Declare the XaeroTerrain class.
    private final Path[] roots;  // Keep roots as a field of type Path[].
    // Declare io and initialize it with new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(16), (task)->{ Thread thread = new Thread(task, "igso-xaero….
    private final ThreadPoolExecutor io = new ThreadPoolExecutor(1,1,0,TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(16), task -> {  // Construct a new ArrayBlockingQueue<> instance. Declare task with the declared Java type.
                // Declare thread and initialize it with new Thread(task, "igso-xaero-map"). Construct a new Thread instance.
                Thread thread = new Thread(task,"igso-xaero-map");
                thread.setDaemon(true);  // Invoke thread.setDaemon.
                return thread;  // Return thread to the caller.
            });  // End the callback in XaeroTerrain.
    // Declare crops and initialize it with new LinkedHashMap<>(64, 0.75F, true). Construct a new LinkedHashMap<> instance.
    private final Map<String, JsonObject> crops = new LinkedHashMap<>(64, .75f, true);
    // Declare next and initialize it with new LinkedHashMap<>(64, 0.75F, true). Construct a new LinkedHashMap<> instance.
    private final Map<String, Long> next = new LinkedHashMap<>(64, .75f, true);
    // Declare regions and initialize it with new LinkedHashMap<>(16, 0.75F, true). Construct a new LinkedHashMap<> instance.
    private final Map<Path, XaeroRegion> regions = new LinkedHashMap<>(16, .75f, true);
    // Declare modified and initialize it with new LinkedHashMap<>(). Construct a new LinkedHashMap<> instance.
    private final Map<Path, Long> modified = new LinkedHashMap<>();

    // [Sync] Initialize the region cache for this world save.
    XaeroTerrain(Path save) {
        // Declare world and initialize it with save.toAbsolutePath().normalize().getFileName().toString(). Invoke save.toAbsolutePath().normalize().getFileName().toString.
        String world = save.toAbsolutePath().normalize().getFileName().toString();
        // Update roots = new Path[]{Path.of("xaero", "world-map", world), Path.of("XaeroWorldMap", world)}. Invoke Path.of.
        roots = new Path[]{Path.of("xaero","world-map",world), Path.of("XaeroWorldMap",world)};
    }  // End this block in XaeroTerrain().

    // [Sync] Use cached terrain immediately and schedule missing map work on the I/O worker.
    synchronized void attach(JsonObject card, int size) {
        // Declare dimension and initialize it with card.get("dimension").getAsString(). Read this JSON value as text (card.get("dimension").getAsString).
        String dimension = card.get("dimension").getAsString();
        String folder;  // Declare folder with the declared Java type.
        // Handle the case where (dimension.equals("minecraft:overworld")). Invoke dimension.equals. Update folder = "null".
        if (dimension.equals("minecraft:overworld")) folder = "null";
        // Handle the case where (dimension.equals("minecraft:the_nether")). Invoke dimension.equals. Update folder = "DIM-1".
        else if (dimension.equals("minecraft:the_nether")) folder = "DIM-1";
        // Handle the case where (dimension.equals("minecraft:the_end")). Invoke dimension.equals. Update folder = "DIM1".
        else if (dimension.equals("minecraft:the_end")) folder = "DIM1";
        // Handle the case where (dimension.matches("[a-z0-9_-]+:[a-z0-9_-]+")). Invoke dimension.matches. Update folder = dimension.replace(':', '$').
        else if (dimension.matches("[a-z0-9_-]+:[a-z0-9_-]+")) folder = dimension.replace(':','$');
        else return;  // Exit this method immediately.
        // Declare left and initialize it with ((card.get("x").getAsInt() >> 4) - 2) * 16. Read the current integer from the supplied callback (card.get("x").getAsInt).
        int left = ((card.get("x").getAsInt() >> 4)-2)*16;
        // Declare top and initialize it with ((card.get("z").getAsInt() >> 4) - 2) * 16. Read the current integer from the supplied callback (card.get("z").getAsInt).
        int top = ((card.get("z").getAsInt() >> 4)-2)*16;
        String key = folder+"/"+left+"/"+top+"/"+size;  // Declare key and initialize it with folder + "/" + left + "/" + top + "/" + size.
        JsonObject ready = crops.get(key);  // Declare ready and initialize it with crops.get(key). Look up the requested entry (crops.get).
        // Handle the case where (ready != null). Iterate with field in ready.entrySet(); handle one element at a time. Declare field with the declared Java type.
        if (ready != null) for (var field : ready.entrySet()) card.add(field.getKey(),field.getValue());
        long now = System.nanoTime();  // Declare now and initialize it with System.nanoTime(). Invoke System.nanoTime.
        // Handle the case where (io.isShutdown() || (next.containsKey(key) && now - next.get(key) < 0)). Invoke io.isShutdown. Exit this method immediately.
        if (io.isShutdown() || (next.containsKey(key) && now-next.get(key)<0)) return;
        if (next.size()>=64 && !next.containsKey(key)) {  // Handle the case where (next.size() >= 64 && !next.containsKey(key)). Invoke next.size.
            // Declare oldest and initialize it with next.keySet().iterator().next(). Invoke next.keySet().iterator().next.
            String oldest = next.keySet().iterator().next();
            next.remove(oldest);  // Invoke next.remove.
            crops.remove(oldest);  // Invoke crops.remove.
        }  // End this block in attach().
        next.put(key,now+TimeUnit.SECONDS.toNanos(3));  // Store the entry under its key (next.put). Invoke TimeUnit.SECONDS.toNanos.
        try {  // Start the operation whose errors are handled below.
            io.execute(() -> {  // Invoke io.execute.
                JsonObject crop = crop(folder,left,top,size);  // Declare crop and initialize it with crop(folder, left, top, size). Invoke crop.
                synchronized (XaeroTerrain.this) {  // Acquire the declared monitor while this block executes.
                    // Handle the case where (next.containsKey(key) && !io.isShutdown()). Invoke next.containsKey.
                    if (next.containsKey(key) && !io.isShutdown()) {
                        if (crop == null) crops.remove(key); else crops.put(key,crop);  // Handle the case where (crop == null). Invoke crops.remove.
                    }  // End this block in attach().
                }  // End this block in attach().
            });  // End the callback in attach().
        // Handle java.util.concurrent.RejectedExecutionException busy from the protected operation. Declare busy with the declared Java type.
        } catch (java.util.concurrent.RejectedExecutionException busy) { next.remove(key); }
    }  // End this block in attach().

    // [Sync on worker] Load the requested map region through the local cache.
    private XaeroRegion region(String folder,int x,int z) {
        for (Path root : roots) {  // Iterate with root in roots; handle one element at a time. Declare root with the declared Java type.
            // Declare path and initialize it with root.resolve(folder).resolve("cache_1").resolve(x + "_" + z + ".xwmc").
            Path path = root.resolve(folder).resolve("cache_1").resolve(x+"_"+z+".xwmc");
            try {  // Start the operation whose errors are handled below.
                // Xaero keeps its last surface image here while rebuilding the active region.
                // Handle the case where (!Files.isRegularFile(path)). Invoke Files.isRegularFile. Update path = path.resolveSibling(path.getFileName() + ".outdated").
                if (!Files.isRegularFile(path)) path = path.resolveSibling(path.getFileName()+".outdated");
                // Declare stamp and initialize it with Files.getLastModifiedTime(path).toMillis(). Invoke Files.getLastModifiedTime(path).toMillis.
                long stamp = Files.getLastModifiedTime(path).toMillis();
                // Handle the case where (!Long.valueOf(stamp).equals(modified.get(path))). Invoke Long.valueOf(stamp).equals.
                if (!Long.valueOf(stamp).equals(modified.get(path))) {
                    // Declare tile and initialize it with XaeroRegion.read(path). Read from the supplied input or setting (XaeroRegion.read).
                    XaeroRegion tile = XaeroRegion.read(path);
                    // Handle the case where (regions.size() >= 12 && !regions.containsKey(path)). Invoke regions.size.
                    if (regions.size()>=12 && !regions.containsKey(path)) {
                        // Declare oldest and initialize it with regions.keySet().iterator().next(). Invoke regions.keySet().iterator().next.
                        Path oldest = regions.keySet().iterator().next();
                        regions.remove(oldest);  // Invoke regions.remove.
                        modified.remove(oldest);  // Invoke modified.remove.
                    }  // End this block in region().
                    regions.put(path,tile);  // Store the entry under its key (regions.put).
                    modified.put(path,stamp);  // Store the entry under its key (modified.put).
                }  // End this block in region().
                return regions.get(path);  // Return regions.get(path) to the caller. Look up the requested entry (regions.get).
            // Handle IOException ignored from the protected operation. Declare ignored with the declared Java type.
            } catch (IOException ignored) { /* Xaero may still be writing this region. */ }
        }  // End this block in region().
        return null;  // Signal that no usable result is available to the caller.
    }  // End this block in region().

    // [Sync on worker] Assemble a square terrain image around the requested coordinates.
    private JsonObject crop(String folder,int left,int top,int size) {
        XaeroRegion[][] area=new XaeroRegion[2][2];  // Declare area and initialize it with new XaeroRegion[2][2].
        for (int z=top>>9;z<=(top+79)>>9;z++) for (int x=left>>9;x<=(left+79)>>9;x++)  // Repeat the loop while z <= (top + 79) >> 9.
            // Update area[x - (left >> 9)][z - (top >> 9)] = region(folder, x, z). Invoke region.
            area[x-(left>>9)][z-(top>>9)] = region(folder,x,z);
        byte[] rgba=new byte[size*size*4];  // Declare rgba and initialize it with new byte[size * size * 4].
        // Declare legacy and initialize it with new StringBuilder(1200). Construct a new StringBuilder instance.
        StringBuilder legacy = new StringBuilder(1200);
        String hex="0123456789abcdef";  // Declare hex and initialize it with "0123456789abcdef".
        boolean known=false;  // Declare known and initialize it with false.
        int step=80/size;  // Declare step and initialize it with 80 / size.
        for(int z=0;z<size;z++) for(int x=0;x<size;x++) {  // Repeat the loop while z < size.
            int bx=left+x*step+step/2, bz=top+z*step+step/2;  // Convert this pixel to the center of its sampled world area.
            XaeroRegion tile=area[(bx>>9)-(left>>9)][(bz>>9)-(top>>9)];  // Find the saved region that contains these world coordinates.
            int pixel=tile==null?0:tile.pixel(bx,bz);  // Read the terrain pixel, or use zero for a missing region.
            int i=(z*size+x)*4;  // Find the first byte for this pixel in the RGBA output.
            rgba[i]=(byte)(pixel>>16); rgba[i+1]=(byte)(pixel>>8);  // Copy red and green into the first two color channels.
            rgba[i+2]=(byte)pixel; rgba[i+3]=(byte)(pixel>>>24);  // Copy blue and opacity into the last two channels.
            known |= pixel!=0;  // Remember whether at least one terrain pixel is known.
            // Handle the case where (x % (size / 20) == (size / 20) / 2 && z % (size / 20) == (size / 20) / 2).
            if(x%(size/20)==(size/20)/2 && z%(size/20)==(size/20)/2) {
                if(pixel==0) legacy.append("---");  // Handle the case where (pixel == 0). Invoke legacy.append.
                // Invoke legacy.append(hex.charAt((pixel >> 20) & 15)).append(hex.charAt((pixel >> 12) & 15)).append. Invoke legacy.append(hex.charAt((pixel >> 20) & 15)).append.
                else legacy.append(hex.charAt((pixel>>20)&15)).append(hex.charAt((pixel>>12)&15)).append(hex.charAt((pixel>>4)&15));
            }  // End this block in crop().
        }  // End this block in crop().
        if(!known) return null;  // Handle the case where (!known). Return null to the caller.
        JsonObject out=new JsonObject();  // Declare out and initialize it with new JsonObject(). Construct a new JsonObject instance.
        // Write the named scalar field into the JSON object (out.addProperty). Invoke legacy.toString.
        out.addProperty("terrain",legacy.toString());
        if(size>20) {  // Handle the case where (size > 20).
            out.addProperty("xaeroSize",size);  // Write the named scalar field into the JSON object (out.addProperty).
            // Write the named scalar field into the JSON object (out.addProperty). Invoke Base64.getEncoder().encodeToString.
            out.addProperty("xaeroPixels",Base64.getEncoder().encodeToString(rgba));
        }  // End this block in crop().
        out.addProperty("mapSource","xaero-world-map");  // Write the named scalar field into the JSON object (out.addProperty).
        return out;  // Return out to the caller.
    }  // End this block in crop().

    // [Sync] Stop background region processing and release cached map data.
    @Override public synchronized void close() {
        io.shutdownNow();  // Invoke io.shutdownNow.
        crops.clear();  // Invoke crops.clear.
        next.clear();  // Invoke next.clear.
    }  // End this block in close().
}  // End this block in close().
// ◆ Feature | Build the terrain image from available Xaero cache data.
