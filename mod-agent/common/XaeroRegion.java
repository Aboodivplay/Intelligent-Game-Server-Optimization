package edu.petra.igso.mods;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipFile;

/** A surface region written by Xaero's World Map. Tiles are 64 by 64 RGBA pixels. */
final class XaeroRegion {
    private final byte[][] tiles = new byte[64][];

    // [Sync] Load the bounded terrain tiles from a cached region archive.
    static XaeroRegion read(Path file) throws IOException {
        if (Files.size(file) > 8_000_000) throw new IOException("Oversized map region");
        try (ZipFile zip = new ZipFile(file.toFile())) {
            var entry = zip.getEntry("cache.xaero");
            if (entry == null || entry.getSize() < 25 || entry.getSize() > 5_000_000)
                throw new IOException("Unsupported Xaero cache");
            try (var input = new DataInputStream(new BufferedInputStream(zip.getInputStream(entry)))) {
                int format=input.readInt(), major=format>>>16, minor=format&65535;
                if (major<1 || major>3 || minor<24 || minor>25)
                    throw new IOException("Unsupported Xaero cache version");
                input.skipNBytes(20);
                for (int i = 0, key; (key = input.readUnsignedByte()) != 255; i++) {
                    if (i >= 64 || (key & 0x88) != 0) throw new IOException("Invalid tile metadata");
                    input.skipNBytes(4);
                }
                int biomes = bounded(input.readInt(), 65536);
                for (int i = 0; i < biomes; i++)
                    if (input.readUnsignedByte() != 255) input.skipNBytes(input.readUnsignedShort());
                XaeroRegion region = new XaeroRegion();
                for (int i = 0, key; (key = input.readUnsignedByte()) != 255; i++) {
                    if (i >= 64 || (key & 0x88) != 0) throw new IOException("Invalid tile position");
                    int slot = (key >>> 4) + (key & 7) * 8;
                    if (region.tiles[slot] != null) throw new IOException("Duplicate map tile");
                    region.tiles[slot] = readColors(input,major);
                    // Light flag and two 13-bit height planes, four samples per packed long.
                    input.skipNBytes(1 + 2*1024*8);
                    int palette = bounded(input.readInt(), 4096);
                    for (int n = 0; n < palette; n++) if (input.readInt() != -1) input.skipNBytes(2);
                    if (palette > 0 && input.readUnsignedByte() == 1) input.skipNBytes(1024*8);
                }
                if (input.read() != -1) throw new IOException("Unexpected map cache suffix");
                return region;
            }
        }
    }

    // [Sync] Decode the stored terrain colors for a map tile.
    private static byte[] readColors(DataInputStream input, int major) throws IOException {
        final int length=64*64*4;
        if (major == 1) {
            boolean compressed=input.readBoolean();
            input.readInt(); // OpenGL texture format.
            int bytes=bounded(input.readInt(),length);
            if (compressed || bytes!=length) {
                input.skipNBytes(bytes);
                // A GPU-specific compressed texture cannot be interpreted as ordinary color bytes.
                return new byte[0];
            }
        }
        byte[] rgba = new byte[length];
        input.readFully(rgba);
        if (major<3) {
            // Xaero's OpenGL-era cache stores light/alpha first, followed by red, green and blue.
            for(int i=0;i<length;i+=4) {
                byte light=rgba[i];
                rgba[i]=rgba[i+1]; rgba[i+1]=rgba[i+2]; rgba[i+2]=rgba[i+3]; rgba[i+3]=light;
            }
        }
        return rgba;
    }

    // [Sync] Reject a region field outside its allowed range.
    private static int bounded(int n, int max) throws IOException {
        if (n < 0 || n > max) throw new IOException("Invalid Xaero palette");
        return n;
    }

    // [Sync] Look up the cached color at a region coordinate.
    int pixel(int x, int z) {
        byte[] tile = tiles[((x & 511) >> 6) + ((z & 511) >> 6) * 8];
        if (tile == null || tile.length == 0) return 0;
        int i = (((z & 63) * 64) + (x & 63)) * 4;
        if ((tile[i] | tile[i+1] | tile[i+2] | tile[i+3]) == 0) return 0;
        return 0xff000000 | ((tile[i] & 255) << 16) | ((tile[i+1] & 255) << 8) | (tile[i+2] & 255);
    }
}
// ◆ Feature | Read cached region data used by XaeroTerrain.
