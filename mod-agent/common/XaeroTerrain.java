package edu.petra.igso.mods;

import com.google.gson.JsonObject;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Reads Xaero's saved surface colors for this integrated world on a bounded background worker. */
final class XaeroTerrain implements AutoCloseable {
    private final Path[] roots;
    private final ThreadPoolExecutor io = new ThreadPoolExecutor(1,1,0,TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(16), task -> {
                Thread thread = new Thread(task,"igso-xaero-map");
                thread.setDaemon(true);
                return thread;
            });
    private final Map<String, JsonObject> crops = new LinkedHashMap<>(64, .75f, true);
    private final Map<String, Long> next = new LinkedHashMap<>(64, .75f, true);
    private final Map<Path, XaeroRegion> regions = new LinkedHashMap<>(16, .75f, true);
    private final Map<Path, Long> modified = new LinkedHashMap<>();

    // [Sync] Initialize the region cache for this world save.
    XaeroTerrain(Path save) {
        String world = save.toAbsolutePath().normalize().getFileName().toString();
        roots = new Path[]{Path.of("xaero","world-map",world), Path.of("XaeroWorldMap",world)};
    }

    // [Sync] Use cached terrain immediately and schedule missing map work on the I/O worker.
    synchronized void attach(JsonObject card, int size) {
        String dimension = card.get("dimension").getAsString();
        String folder;
        if (dimension.equals("minecraft:overworld")) folder = "null";
        else if (dimension.equals("minecraft:the_nether")) folder = "DIM-1";
        else if (dimension.equals("minecraft:the_end")) folder = "DIM1";
        else if (dimension.matches("[a-z0-9_-]+:[a-z0-9_-]+")) folder = dimension.replace(':','$');
        else return;
        int left = ((card.get("x").getAsInt() >> 4)-2)*16;
        int top = ((card.get("z").getAsInt() >> 4)-2)*16;
        String key = folder+"/"+left+"/"+top+"/"+size;
        JsonObject ready = crops.get(key);
        if (ready != null) for (var field : ready.entrySet()) card.add(field.getKey(),field.getValue());
        long now = System.nanoTime();
        if (io.isShutdown() || (next.containsKey(key) && now-next.get(key)<0)) return;
        if (next.size()>=64 && !next.containsKey(key)) {
            String oldest = next.keySet().iterator().next();
            next.remove(oldest);
            crops.remove(oldest);
        }
        next.put(key,now+TimeUnit.SECONDS.toNanos(3));
        try {
            io.execute(() -> {
                JsonObject crop = crop(folder,left,top,size);
                synchronized (XaeroTerrain.this) {
                    if (next.containsKey(key) && !io.isShutdown()) {
                        if (crop == null) crops.remove(key); else crops.put(key,crop);
                    }
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException busy) { next.remove(key); }
    }

    // [Sync on worker] Load the requested map region through the local cache.
    private XaeroRegion region(String folder,int x,int z) {
        for (Path root : roots) {
            Path path = root.resolve(folder).resolve("cache_1").resolve(x+"_"+z+".xwmc");
            try {
                // Xaero keeps its last surface image here while rebuilding the active region.
                if (!Files.isRegularFile(path)) path = path.resolveSibling(path.getFileName()+".outdated");
                long stamp = Files.getLastModifiedTime(path).toMillis();
                if (!Long.valueOf(stamp).equals(modified.get(path))) {
                    XaeroRegion tile = XaeroRegion.read(path);
                    if (regions.size()>=12 && !regions.containsKey(path)) {
                        Path oldest = regions.keySet().iterator().next();
                        regions.remove(oldest);
                        modified.remove(oldest);
                    }
                    regions.put(path,tile);
                    modified.put(path,stamp);
                }
                return regions.get(path);
            } catch (IOException ignored) { /* Xaero may still be writing this region. */ }
        }
        return null;
    }

    // [Sync on worker] Assemble a square terrain image around the requested coordinates.
    private JsonObject crop(String folder,int left,int top,int size) {
        XaeroRegion[][] area=new XaeroRegion[2][2];
        for (int z=top>>9;z<=(top+79)>>9;z++) for (int x=left>>9;x<=(left+79)>>9;x++)
            area[x-(left>>9)][z-(top>>9)] = region(folder,x,z);
        byte[] rgba=new byte[size*size*4];
        StringBuilder legacy = new StringBuilder(1200);
        String hex="0123456789abcdef";
        boolean known=false;
        int step=80/size;
        for(int z=0;z<size;z++) for(int x=0;x<size;x++) {
            int bx=left+x*step+step/2, bz=top+z*step+step/2;
            XaeroRegion tile=area[(bx>>9)-(left>>9)][(bz>>9)-(top>>9)];
            int pixel=tile==null?0:tile.pixel(bx,bz);
            int i=(z*size+x)*4;
            rgba[i]=(byte)(pixel>>16); rgba[i+1]=(byte)(pixel>>8);
            rgba[i+2]=(byte)pixel; rgba[i+3]=(byte)(pixel>>>24);
            known |= pixel!=0;
            if(x%(size/20)==(size/20)/2 && z%(size/20)==(size/20)/2) {
                if(pixel==0) legacy.append("---");
                else legacy.append(hex.charAt((pixel>>20)&15)).append(hex.charAt((pixel>>12)&15)).append(hex.charAt((pixel>>4)&15));
            }
        }
        if(!known) return null;
        JsonObject out=new JsonObject();
        out.addProperty("terrain",legacy.toString());
        if(size>20) {
            out.addProperty("xaeroSize",size);
            out.addProperty("xaeroPixels",Base64.getEncoder().encodeToString(rgba));
        }
        out.addProperty("mapSource","xaero-world-map");
        return out;
    }

    // [Sync] Stop background region processing and release cached map data.
    @Override public synchronized void close() {
        io.shutdownNow();
        crops.clear();
        next.clear();
    }
}
// ◆ Feature | Build the terrain image from available Xaero cache data.
