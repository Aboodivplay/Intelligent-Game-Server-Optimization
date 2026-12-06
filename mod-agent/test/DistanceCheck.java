package edu.petra.igso.mods;
import java.util.function.IntSupplier;
import java.util.function.IntConsumer;

public final class DistanceCheck {
    public static void exercise(IntSupplier read,IntConsumer write) {
        var c=new DistanceControl();
        write.accept(8);
        String first=c.session+",1,1000,11000,8,7,4,10,30,reduce,4000,permit";
        c.accept(first.replace("permit","pause"),read,write,1010,1);
        c.accept(first.replace(c.session,"wrong"),read,write,1010,1);
        check(read.getAsInt()==8);
        c.accept(first,read,write,1010,1);
        check(read.getAsInt()==7 && c.receipt.equals("1,applied,7"));
        String undo=c.session+",2,1100,11100,7,8,4,10,30,restore,4000,permit";
        c.accept(undo,read,write,1200,11);
        check(read.getAsInt()==7);
        c.accept(undo,read,write,1200,31000000000L);
        check(read.getAsInt()==7);
        c.accept(undo.replace(",2,",",3,"),read,write,4000,31000000000L);
        check(read.getAsInt()==7);
        c.accept(undo.replace(",2,",",4,"),read,write,1200,31000000000L);
        check(read.getAsInt()==8 && c.verified());
        for(String bad:new String[]{first.replace(",8,7,",",9,8,"),first.replace(",4,10,",",8,10,"),
                first.replace(",11000,",",1001,"),first.replace(",reduce,",",auto,")}) {
            var test=new DistanceControl();
            test.accept(bad.replace(c.session,test.session),read,write,1200,11);
            check(read.getAsInt()==8);
        }
        System.out.println("IGSO_DISTANCE_CHECK_PASSED");
    }
    static void check(boolean valid){if(!valid)throw new AssertionError("Unexpected simulation distance");}
    public static void main(String[] args){int[] value={8}; exercise(()->value[0],n->value[0]=n);}
}
