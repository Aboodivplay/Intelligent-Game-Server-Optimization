package edu.petra.igso.mods;  // Places this class in the Java package edu.petra.igso.mods.
import java.util.function.IntSupplier;  // Use IntSupplier from java.util.function.
import java.util.function.IntConsumer;  // Use IntConsumer from java.util.function.

public final class DistanceCheck {  // Group the checks for DistanceCheck in this class.
    public static void exercise(IntSupplier read,IntConsumer write) {  // Define the exercise routine. It runs for its effects and returns no value.
        var c=new DistanceControl();  // Sets c to new DistanceControl().
        write.accept(8);  // Calls write.accept in exercise() with 8.
        // Sets first to c.session+",1,1000,11000,8,7,4,10,30,reduce,4000,permit".
        String first=c.session+",1,1000,11000,8,7,4,10,30,reduce,4000,permit";
        // Calls c.accept in exercise() with first.replace("permit","pause"),read,write,1010,1.
        c.accept(first.replace("permit","pause"),read,write,1010,1);
        // Calls c.accept in exercise() with first.replace(c.session,"wrong"),read,write,1010,1.
        c.accept(first.replace(c.session,"wrong"),read,write,1010,1);
        check(read.getAsInt()==8);  // Requires this condition to pass — read.getAsInt()==8.
        c.accept(first,read,write,1010,1);  // Calls c.accept in exercise() with first,read,write,1010,1.
        // Requires this condition to pass — read.getAsInt()==7 && c.receipt.equals("1,applied,7".
        check(read.getAsInt()==7 && c.receipt.equals("1,applied,7"));
        // Sets undo to c.session+",2,1100,11100,7,8,4,10,30,restore,4000,permit".
        String undo=c.session+",2,1100,11100,7,8,4,10,30,restore,4000,permit";
        c.accept(undo,read,write,1200,11);  // Calls c.accept in exercise() with undo,read,write,1200,11.
        check(read.getAsInt()==7);  // Requires this condition to pass — read.getAsInt()==7.
        c.accept(undo,read,write,1200,31000000000L);  // Calls c.accept in exercise() with undo,read,write,1200,31000000000L.
        check(read.getAsInt()==7);  // Requires this condition to pass — read.getAsInt()==7.
        // Calls c.accept in exercise() with undo.replace(",2,",",3,"),read,write,4000,31000000000L.
        c.accept(undo.replace(",2,",",3,"),read,write,4000,31000000000L);
        check(read.getAsInt()==7);  // Requires this condition to pass — read.getAsInt()==7.
        // Calls c.accept in exercise() with undo.replace(",2,",",4,"),read,write,1200,31000000000L.
        c.accept(undo.replace(",2,",",4,"),read,write,1200,31000000000L);
        check(read.getAsInt()==8 && c.verified());  // Requires this condition to pass — read.getAsInt()==8 && c.verified(.
        // Repeats the block for String bad:new String[]{first.replace(",8,7,",",9,8,"),first.replace(",4,10,",",8,10,"),.
        for(String bad:new String[]{first.replace(",8,7,",",9,8,"),first.replace(",4,10,",",8,10,"),
                // Calls first.replace in exercise() with ",11000,",",1001,"),first.replace(",reduce,",",auto,")}) {.
                first.replace(",11000,",",1001,"),first.replace(",reduce,",",auto,")}) {
            var test=new DistanceControl();  // Sets test to new DistanceControl().
            // Calls test.accept in exercise() with bad.replace(c.session,test.session),read,write,1200,11.
            test.accept(bad.replace(c.session,test.session),read,write,1200,11);
            check(read.getAsInt()==8);  // Requires this condition to pass — read.getAsInt()==8.
        }  // End this block in exercise().
        System.out.println("IGSO_DISTANCE_CHECK_PASSED");  // Reports the operation result — "IGSO_DISTANCE_CHECK_PASSED".
    }  // End this block in exercise().
    // Define the check routine. It runs for its effects and returns no value.
    static void check(boolean valid){if(!valid)throw new AssertionError("Unexpected simulation distance");}
    // Start this check when Java runs the class from the command line.
    public static void main(String[] args){int[] value={8}; exercise(()->value[0],n->value[0]=n);}
}  // End this block in exercise().
