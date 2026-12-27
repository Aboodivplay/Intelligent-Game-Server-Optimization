package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import java.io.BufferedInputStream;  // Use BufferedInputStream from java.io.
import java.io.DataInputStream;  // Use DataInputStream from java.io.
import java.io.IOException;  // Use IOException from java.io.
import java.nio.file.Files;  // Use Files from java.nio.file.
import java.nio.file.Path;  // Use Path from java.nio.file.
import java.util.zip.ZipFile;  // Use ZipFile from java.util.zip.

/** A surface region written by Xaero's World Map. Tiles are 64 by 64 RGBA pixels. */
final class XaeroRegion {  // Declare the XaeroRegion class.
    private final byte[][] tiles = new byte[64][];  // Declare tiles and initialize it with new byte[64][].

    // [Sync] Load the bounded terrain tiles from a cached region archive.
    static XaeroRegion read(Path file) throws IOException {
        // Handle the case where (Files.size(file) > 8000000). Invoke Files.size. Abort this branch by raising new IOException("Oversized map region").
        if (Files.size(file) > 8_000_000) throw new IOException("Oversized map region");
        // Start the protected operation and close the declared resources on exit. Declare zip and initialize it with new ZipFile(file.toFile()).
        try (ZipFile zip = new ZipFile(file.toFile())) {
            var entry = zip.getEntry("cache.xaero");  // Declare entry and initialize it with zip.getEntry("cache.xaero"). Invoke zip.getEntry.
            // Handle the case where (entry == null || entry.getSize() < 25 || entry.getSize() > 5000000). Invoke entry.getSize.
            if (entry == null || entry.getSize() < 25 || entry.getSize() > 5_000_000)
                // Abort this branch by raising new IOException("Unsupported Xaero cache"). Construct a new IOException instance.
                throw new IOException("Unsupported Xaero cache");
            // Start the protected operation and close the declared resources on exit.
            try (var input = new DataInputStream(new BufferedInputStream(zip.getInputStream(entry)))) {
                int format=input.readInt(), major=format>>>16, minor=format&65535;  // Declare format and initialize it with input.readInt().
                if (major<1 || major>3 || minor<24 || minor>25)  // Handle the case where (major < 1 || major > 3 || minor < 24 || minor > 25).
                    // Abort this branch by raising new IOException("Unsupported Xaero cache version"). Construct a new IOException instance.
                    throw new IOException("Unsupported Xaero cache version");
                input.skipNBytes(20);  // Invoke input.skipNBytes.
                // Repeat the loop while (key = input.readUnsignedByte()) != 255.
                for (int i = 0, key; (key = input.readUnsignedByte()) != 255; i++) {
                    // Handle the case where (i >= 64 || (key & 136) != 0). Abort this branch by raising new IOException("Invalid tile metadata").
                    if (i >= 64 || (key & 0x88) != 0) throw new IOException("Invalid tile metadata");
                    input.skipNBytes(4);  // Invoke input.skipNBytes.
                }  // End this block in read().
                // Declare biomes and initialize it with bounded(input.readInt(), 65536). Invoke bounded.
                int biomes = bounded(input.readInt(), 65536);
                // Repeat the loop while i < biomes. Declare i and initialize it with 0. Update the counter by one in for (int i = 0; i < biomes; i++).
                for (int i = 0; i < biomes; i++)
                    // Handle the case where (input.readUnsignedByte() != 255). Invoke input.readUnsignedByte.
                    if (input.readUnsignedByte() != 255) input.skipNBytes(input.readUnsignedShort());
                // Declare region and initialize it with new XaeroRegion(). Construct a new XaeroRegion instance.
                XaeroRegion region = new XaeroRegion();
                // Repeat the loop while (key = input.readUnsignedByte()) != 255.
                for (int i = 0, key; (key = input.readUnsignedByte()) != 255; i++) {
                    // Handle the case where (i >= 64 || (key & 136) != 0). Abort this branch by raising new IOException("Invalid tile position").
                    if (i >= 64 || (key & 0x88) != 0) throw new IOException("Invalid tile position");
                    int slot = (key >>> 4) + (key & 7) * 8;  // Declare slot and initialize it with (key >>> 4) + (key & 7) * 8.
                    // Handle the case where (region.tiles[slot] != null). Abort this branch by raising new IOException("Duplicate map tile").
                    if (region.tiles[slot] != null) throw new IOException("Duplicate map tile");
                    region.tiles[slot] = readColors(input,major);  // Update region.tiles[slot] = readColors(input, major). Invoke readColors.
                    // Light flag and two 13-bit height planes, four samples per packed long.
                    input.skipNBytes(1 + 2*1024*8);  // Invoke input.skipNBytes.
                    // Declare palette and initialize it with bounded(input.readInt(), 4096). Invoke bounded.
                    int palette = bounded(input.readInt(), 4096);
                    for (int n = 0; n < palette; n++) if (input.readInt() != -1) input.skipNBytes(2);  // Repeat the loop while n < palette.
                    // Handle the case where (palette > 0 && input.readUnsignedByte() == 1). Invoke input.readUnsignedByte.
                    if (palette > 0 && input.readUnsignedByte() == 1) input.skipNBytes(1024*8);
                }  // End this block in read().
                if (input.read() != -1) throw new IOException("Unexpected map cache suffix");  // Handle the case where (input.read() != -1).
                return region;  // Return region to the caller.
            }  // End this block in read().
        }  // End this block in read().
    }  // End this block in read().

    // [Sync] Decode the stored terrain colors for a map tile.
    private static byte[] readColors(DataInputStream input, int major) throws IOException {
        final int length=64*64*4;  // Declare length and initialize it with 64 * 64 * 4.
        if (major == 1) {  // Handle the case where (major == 1).
            boolean compressed=input.readBoolean();  // Declare compressed and initialize it with input.readBoolean(). Invoke input.readBoolean.
            input.readInt(); // OpenGL texture format.  // Invoke input.readInt.
            int bytes=bounded(input.readInt(),length);  // Declare bytes and initialize it with bounded(input.readInt(), length). Invoke bounded.
            if (compressed || bytes!=length) {  // Handle the case where (compressed || bytes != length).
                input.skipNBytes(bytes);  // Invoke input.skipNBytes.
                // A GPU-specific compressed texture cannot be interpreted as ordinary color bytes.
                return new byte[0];  // Return new byte[0] to the caller.
            }  // End this block in readColors().
        }  // End this block in readColors().
        byte[] rgba = new byte[length];  // Declare rgba and initialize it with new byte[length].
        input.readFully(rgba);  // Invoke input.readFully.
        if (major<3) {  // Handle the case where (major < 3).
            // Xaero's OpenGL-era cache stores light/alpha first, followed by red, green and blue.
            // Repeat the loop while i < length. Declare i and initialize it with 0. Update for(int i=0;i<length;i+=4) {.
            for(int i=0;i<length;i+=4) {
                byte light=rgba[i];  // Declare light and initialize it with rgba[i].
                // Update rgba[i] = rgba[i + 1]. Update rgba[i + 1] = rgba[i + 2]. Update rgba[i + 2] = rgba[i + 3]. Update rgba[i + 3] = light.
                rgba[i]=rgba[i+1]; rgba[i+1]=rgba[i+2]; rgba[i+2]=rgba[i+3]; rgba[i+3]=light;
            }  // End this block in readColors().
        }  // End this block in readColors().
        return rgba;  // Return rgba to the caller.
    }  // End this block in readColors().

    // [Sync] Reject a region field outside its allowed range.
    private static int bounded(int n, int max) throws IOException {
        // Handle the case where (n < 0 || n > max). Abort this branch by raising new IOException("Invalid Xaero palette").
        if (n < 0 || n > max) throw new IOException("Invalid Xaero palette");
        return n;  // Return n to the caller.
    }  // End this block in bounded().

    // [Sync] Look up the cached color at a region coordinate.
    int pixel(int x, int z) {
        // Declare tile and initialize it with tiles[((x & 511) >> 6) + ((z & 511) >> 6) * 8].
        byte[] tile = tiles[((x & 511) >> 6) + ((z & 511) >> 6) * 8];
        if (tile == null || tile.length == 0) return 0;  // Handle the case where (tile == null || tile.length == 0). Return 0 to the caller.
        int i = (((z & 63) * 64) + (x & 63)) * 4;  // Declare i and initialize it with (((z & 63) * 64) + (x & 63)) * 4.
        // Handle the case where ((tile[i] | tile[i + 1] | tile[i + 2] | tile[i + 3]) == 0). Return 0 to the caller.
        if ((tile[i] | tile[i+1] | tile[i+2] | tile[i+3]) == 0) return 0;
        // Return -16777216 | ((tile[i] & 255) << 16) | ((tile[i + 1] & 255) << 8) | (tile[i + 2] & 255) to the caller.
        return 0xff000000 | ((tile[i] & 255) << 16) | ((tile[i+1] & 255) << 8) | (tile[i+2] & 255);
    }  // End this block in pixel().
}  // End this block in pixel().
// ◆ Feature | Read cached region data used by XaeroTerrain.
