package edu.petra.igso.mods;

import java.util.UUID;
import java.util.function.IntSupplier;
import java.util.function.IntConsumer;

/** One instance for the lifetime of a world. Called only by the server tick thread. */
final class DistanceControl {
    final String session = UUID.randomUUID().toString();
    String receipt = "";
    private long sequence, changedAt;
    private int restoreFrom, restoreTo;
    private boolean verified;

    // [Sync] Report whether a manual reduction and restoration have been verified.
    boolean verified() { return verified; }

    // The response is a fixed set of numbers and identifiers. No game commands are accepted.
    // [Sync] Validate the permit, apply the allowed distance and verify the result by reading it back.
    void accept(String instruction, IntSupplier read, IntConsumer write, long now, long monotonic) {
        if (instruction == null || instruction.length()>220) return;
        String[] v=instruction.split(",",-1);
        if (v.length!=12 || !session.equals(v[0]) || !"permit".equals(v[11])) return;
        try {
            long id=Long.parseLong(v[1]), issued=Long.parseLong(v[2]), expires=Long.parseLong(v[3]);
            int before=Integer.parseInt(v[4]), after=Integer.parseInt(v[5]);
            int low=Integer.parseInt(v[6]), high=Integer.parseInt(v[7]), wait=Integer.parseInt(v[8]);
            long freshUntil=Long.parseLong(v[10]);
            if (id<=sequence || issued>now || issued<now-10000 || expires>issued+10000) return;
            sequence=id;
            receipt=id+",refused,"+read.getAsInt();
            if (now>=expires || now>=freshUntil || wait<30 || wait>3600 || low<4 || high>10
                    || before<low || before>high || after<low || after>high || read.getAsInt()!=before
                    || (changedAt!=0 && monotonic-changedAt<wait*1000000000L)) return;
            boolean undo="restore".equals(v[9]);
            if (undo ? restoreFrom!=before || restoreTo!=after :
                (!"reduce".equals(v[9]) && !("auto".equals(v[9]) && verified)) || before-after!=1 || restoreTo!=0) return;
            // Preserve an uncertain result if a third-party mod interrupts the write.
            receipt=id+",unknown,0";
            changedAt=monotonic;
            write.accept(after);
            if (read.getAsInt()!=after) return;
            restoreFrom=undo?0:after;
            restoreTo=undo?0:before;
            if (undo) verified=true;
            receipt=id+",applied,"+after;
        } catch (RuntimeException ignored) { /* Keep the last receipt for the next delivery. */ }
    }
}
// ★ Core | Check the action permit, change simulation distance and read it back before confirming success.
