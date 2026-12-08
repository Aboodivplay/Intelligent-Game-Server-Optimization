package edu.petra.igso.mods;

import java.io.*;
import java.nio.file.*;
import java.util.zip.*;

/** Synthetic maps exercise the actual Xaero tile layout without shipping a player's save. */
public final class XaeroRegionCheck {
    public static void main(String[] args) throws Exception {
        if (args.length > 0) {
            for (String arg:args) {
                XaeroRegion region=XaeroRegion.read(Path.of(arg));
                java.util.Set<Integer> colors=new java.util.HashSet<>();
                for (int z=0;z<512;z++) for (int x=0;x<512;x++) colors.add(region.pixel(x,z));
                if(colors.size()<3) throw new AssertionError("Expected mapped terrain");
                System.out.println("Read "+colors.size()+" distinct colors from a real Xaero region.");
            }
            return;
        }
        Path temp=Files.createTempFile("xaero-region-check",".xwmc");
        try {
            for(int major:new int[]{1,2,3}) {
                try(var zip=new ZipOutputStream(Files.newOutputStream(temp))) {
                    zip.putNextEntry(new ZipEntry("cache.xaero"));
                    var out=new DataOutputStream(zip);
                    out.writeInt((major<<16)|25);
                    out.write(new byte[20]);
                    out.writeByte(255);
                    out.writeInt(0);
                    out.writeByte(0x21);
                    if(major==1){out.writeBoolean(false);out.writeInt(0x8058);out.writeInt(16384);}
                    byte[] pixels=new byte[16384];
                    int index=(2*64+4)*4;
                    byte[] color=major==3?new byte[]{12,45,78,-1}:new byte[]{-1,12,45,78};
                    System.arraycopy(color,0,pixels,index,4);
                    out.write(pixels);
                    out.write(new byte[16385]);
                    out.writeInt(0);
                    out.writeByte(255);
                    zip.closeEntry();
                }
                XaeroRegion map=XaeroRegion.read(temp);
                if(map.pixel(132,66)!=0xff0c2d4e || map.pixel(66,132)!=0 || map.pixel(0,0)!=0)
                    throw new AssertionError("Wrong native colors, transparency or tile position");
            }
        } finally { Files.deleteIfExists(temp); }
        System.out.println("Xaero region colors, transparency and coordinates passed.");
    }
}
