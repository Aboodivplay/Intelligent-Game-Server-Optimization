package edu.petra.igso.mods;  // Places this class in the Java package edu.petra.igso.mods.

import java.io.*;  // Use * from java.io.
import java.nio.file.*;  // Use * from java.nio.file.
import java.util.zip.*;  // Use * from java.util.zip.

/** Synthetic maps exercise the actual Xaero tile layout without shipping a player's save. */
public final class XaeroRegionCheck {  // Group the checks for XaeroRegionCheck in this class.
    public static void main(String[] args) throws Exception {  // Start this check when Java runs the class from the command line.
        if (args.length > 0) {  // Checks (args.length > 0) before continuing this branch.
            for (String arg:args) {  // Repeats the block for String arg:args).
                XaeroRegion region=XaeroRegion.read(Path.of(arg));  // Sets region to XaeroRegion.read(Path.of(arg)).
                java.util.Set<Integer> colors=new java.util.HashSet<>();  // Collect unique colors to measure variation in the decoded region.
                // Repeats the block for int z=0;z<512;z++) for (int x=0;x<512;x++) colors.add(region.pixel(x,z));.
                for (int z=0;z<512;z++) for (int x=0;x<512;x++) colors.add(region.pixel(x,z));
                // Checks (colors.size()<3) and reports a failed check if it holds.
                if(colors.size()<3) throw new AssertionError("Expected mapped terrain");
                // Reports the operation result — "Read "+colors.size()+" distinct colors from a real Xaero region.".
                System.out.println("Read "+colors.size()+" distinct colors from a real Xaero region.");
            }  // End this block in main().
            return;  // Exit main() without returning a value.
        }  // End this block in main().
        Path temp=Files.createTempFile("xaero-region-check",".xwmc");  // Sets temp to Files.createTempFile("xaero-region-check",".xwmc").
        try {  // Start the operation whose errors are handled below.
            for(int major:new int[]{1,2,3}) {  // Repeats the block for int major:new int[]{1,2,3}).
                try(var zip=new ZipOutputStream(Files.newOutputStream(temp))) {  // Starts an operation whose failures or cleanup are handled below.
                    zip.putNextEntry(new ZipEntry("cache.xaero"));  // Calls zip.putNextEntry in main() with new ZipEntry("cache.xaero".
                    var out=new DataOutputStream(zip);  // Sets out to new DataOutputStream(zip).
                    out.writeInt((major<<16)|25);  // Calls out.writeInt in main() with (major<<16)|25.
                    out.write(new byte[20]);  // Calls out.write in main() with new byte[20].
                    out.writeByte(255);  // Calls out.writeByte in main() with 255.
                    out.writeInt(0);  // Calls out.writeInt in main() with 0.
                    out.writeByte(0x21);  // Calls out.writeByte in main() with 0x21.
                    // Checks (major==1){out.writeBoolean(false);out.writeInt(0x8058);out.writeInt(16384);} before continuing this branch.
                    if(major==1){out.writeBoolean(false);out.writeInt(0x8058);out.writeInt(16384);}
                    byte[] pixels=new byte[16384];  // Allocate one byte for each pixel in a 128 by 128 grid.
                    int index=(2*64+4)*4;  // Sets index to (2*64+4)*4.
                    // Choose the channel order expected by this format version.
                    byte[] color=major==3?new byte[]{12,45,78,-1}:new byte[]{-1,12,45,78};
                    System.arraycopy(color,0,pixels,index,4);  // Calls System.arraycopy in main() with color,0,pixels,index,4.
                    out.write(pixels);  // Calls out.write in main() with pixels.
                    out.write(new byte[16385]);  // Calls out.write in main() with new byte[16385].
                    out.writeInt(0);  // Calls out.writeInt in main() with 0.
                    out.writeByte(255);  // Calls out.writeByte in main() with 255.
                    zip.closeEntry();  // Calls zip.closeEntry in main() with no arguments.
                }  // End this block in main().
                XaeroRegion map=XaeroRegion.read(temp);  // Sets map to XaeroRegion.read(temp).
                // Checks (map.pixel(132,66)!=0xff0c2d4e || map.pixel(66,132)!=0 || map.pixel(0,0)!=0) before continuing this branch.
                if(map.pixel(132,66)!=0xff0c2d4e || map.pixel(66,132)!=0 || map.pixel(0,0)!=0)
                    // Stops this path with throw new AssertionError("Wrong native colors, transparency or tile position").
                    throw new AssertionError("Wrong native colors, transparency or tile position");
            }  // End this block in main().
        } finally { Files.deleteIfExists(temp); }  // Starts cleanup that runs even if the preceding step failed.
        // Reports the operation result — "Xaero region colors, transparency and coordinates passed.".
        System.out.println("Xaero region colors, transparency and coordinates passed.");
    }  // End this block in main().
}  // End this block in main().
