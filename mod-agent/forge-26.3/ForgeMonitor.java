package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import net.minecraftforge.event.TickEvent.ServerTickEvent;  // Use ServerTickEvent from net.minecraftforge.event.TickEvent.
import net.minecraftforge.event.server.ServerStoppedEvent;  // Use ServerStoppedEvent from net.minecraftforge.event.server.
import net.minecraftforge.fml.common.Mod;  // Use Mod from net.minecraftforge.fml.common.

@Mod("igso_monitor")  // Declare the ForgeMonitor class. Apply @Mod metadata to the Java declaration.
public final class ForgeMonitor {  // Group the checks for ForgeMonitor in this class.
    // [Sync] Register Forge callbacks for the connector lifecycle.
    public ForgeMonitor() {
        WorldLink link = new WorldLink("Forge");  // Declare link and initialize it with new WorldLink("Forge"). Construct a new WorldLink instance.
        // Invoke net.minecraftforge.event.RegisterCommandsEvent.BUS.addListener. Declare event with the declared Java type.
        net.minecraftforge.event.RegisterCommandsEvent.BUS.addListener(event ->
                // Register this command/listener (PairingCommand.register). Invoke event.getDispatcher.
                PairingCommand.register(event.getDispatcher(), link));
        // Invoke ServerTickEvent.Post.BUS.addListener. Declare event with the declared Java type.
        ServerTickEvent.Post.BUS.addListener(event -> link.onTick(event.server()));
        // Invoke ServerStoppedEvent.BUS.addListener. Declare event with the declared Java type.
        ServerStoppedEvent.BUS.addListener(event -> link.onStop());
    }  // End this block in ForgeMonitor().
}  // End this block in ForgeMonitor().
// ○ Supporting | Connect the newer Forge event API to WorldLink.
