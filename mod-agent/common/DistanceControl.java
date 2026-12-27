package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import java.util.UUID;  // Use UUID from java.util.
import java.util.function.IntSupplier;  // Use IntSupplier from java.util.function.
import java.util.function.IntConsumer;  // Use IntConsumer from java.util.function.

/** One instance for the lifetime of a world. Called only by the server tick thread. */
final class DistanceControl {  // Declare the DistanceControl class.
    // Declare session and initialize it with UUID.randomUUID().toString(). Invoke UUID.randomUUID().toString.
    final String session = UUID.randomUUID().toString();
    String receipt = "";  // Declare receipt and initialize it with "".
    private long sequence, changedAt;  // Keep changedAt as a field of type sequence,.
    private int restoreFrom, restoreTo;  // Keep restoreTo as a field of type restoreFrom,.
    private boolean verified;  // Keep verified as a field of type boolean.

    // [Sync] Report whether a manual reduction and restoration have been verified.
    boolean verified() { return verified; }

    // The response is a fixed set of numbers and identifiers. No game commands are accepted.
    // [Sync] Validate the permit, apply the allowed distance and verify the result by reading it back.
    void accept(String instruction, IntSupplier read, IntConsumer write, long now, long monotonic) {
        // Handle the case where (instruction == null || instruction.length() > 220). Invoke instruction.length. Exit this method immediately.
        if (instruction == null || instruction.length()>220) return;
        String[] v=instruction.split(",",-1);  // Declare v and initialize it with instruction.split(",", -1). Invoke instruction.split.
        // Handle the case where (v.length != 12 || !session.equals(v[0]) || !"permit".equals(v[11])). Invoke session.equals. Exit this method immediately.
        if (v.length!=12 || !session.equals(v[0]) || !"permit".equals(v[11])) return;
        try {  // Start the operation whose errors are handled below.
            // Declare id and initialize it with Long.parseLong(v[1]).
            long id=Long.parseLong(v[1]), issued=Long.parseLong(v[2]), expires=Long.parseLong(v[3]);
            // Declare before and initialize it with Integer.parseInt(v[4]). Invoke Integer.parseInt. Declare after and initialize it with Integer.parseInt(v[5]).
            int before=Integer.parseInt(v[4]), after=Integer.parseInt(v[5]);
            // Declare low and initialize it with Integer.parseInt(v[6]).
            int low=Integer.parseInt(v[6]), high=Integer.parseInt(v[7]), wait=Integer.parseInt(v[8]);
            long freshUntil=Long.parseLong(v[10]);  // Declare freshUntil and initialize it with Long.parseLong(v[10]). Invoke Long.parseLong.
            // Handle the case where (id <= sequence || issued > now || issued < now - 10000 || expires > issued + 10000). Exit this method immediately.
            if (id<=sequence || issued>now || issued<now-10000 || expires>issued+10000) return;
            sequence=id;  // Update sequence = id.
            // Update receipt = id + ",refused," + read.getAsInt(). Read the current integer from the supplied callback (read.getAsInt).
            receipt=id+",refused,"+read.getAsInt();
            // Handle the case where (now >= expires || now >= freshUntil || wait < 30 || wait > 3600 || low < 4 || high > 10 || before < low || before > high || after < low || after > high |….
            if (now>=expires || now>=freshUntil || wait<30 || wait>3600 || low<4 || high>10
                    // Read the current integer from the supplied callback (read.getAsInt).
                    || before<low || before>high || after<low || after>high || read.getAsInt()!=before
                    || (changedAt!=0 && monotonic-changedAt<wait*1000000000L)) return;  // Exit this method immediately.
            boolean undo="restore".equals(v[9]);  // Declare undo and initialize it with "restore".equals(v[9]). Invoke "restore".equals.
            // Handle the case where (undo ? restoreFrom != before || restoreTo != after : (!"reduce".equals(v[9]) && !("auto".equals(v[9]) && verified)) || before - after != 1 || restoreTo !….
            if (undo ? restoreFrom!=before || restoreTo!=after :
                // Invoke "reduce".equals. Invoke "auto".equals. Exit this method immediately.
                (!"reduce".equals(v[9]) && !("auto".equals(v[9]) && verified)) || before-after!=1 || restoreTo!=0) return;
            // Preserve an uncertain result if a third-party mod interrupts the write.
            receipt=id+",unknown,0";  // Set the receipt to unknown before touching the server setting.
            changedAt=monotonic;  // Start the cooldown using the monotonic clock.
            write.accept(after);  // Apply the permitted target distance through the Forge callback.
            if (read.getAsInt()!=after) return;  // Stop if the actual setting disagrees with the requested value.
            restoreFrom=undo?0:after;  // Remember the changed value needed to authorize a later restore.
            restoreTo=undo?0:before;  // Remember the original value to restore and clear it after an undo.
            if (undo) verified=true;  // Mark the reduce-and-restore cycle verified after a successful undo.
            receipt=id+",applied,"+after;  // Report the request ID and the confirmed applied distance.
        // Handle RuntimeException ignored from the protected operation. Declare ignored with the declared Java type.
        } catch (RuntimeException ignored) { /* Keep the last receipt for the next delivery. */ }
    }  // End this block in accept().
}  // End this block in accept().
// ★ Core | Check the action permit, change simulation distance and read it back before confirming success.
