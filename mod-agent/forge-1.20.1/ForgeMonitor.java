package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import net.minecraftforge.common.MinecraftForge;  // Use MinecraftForge from net.minecraftforge.common.
import net.minecraftforge.event.TickEvent;  // Use TickEvent from net.minecraftforge.event.
import net.minecraftforge.event.server.ServerStoppedEvent;  // Use ServerStoppedEvent from net.minecraftforge.event.server.
import net.minecraftforge.fml.common.Mod;  // Use Mod from net.minecraftforge.fml.common.

@Mod("igso_monitor")  // Declare the ForgeMonitor class. Apply @Mod metadata to the Java declaration.
public final class ForgeMonitor {  // Group the checks for ForgeMonitor in this class.
    // Declare link and initialize it with new WorldLink("Forge"). Construct a new WorldLink instance.
    private final WorldLink link = new WorldLink("Forge");

    // [Sync] Register Forge callbacks for the connector lifecycle.
    public ForgeMonitor() {
        MinecraftForge.EVENT_BUS.addListener(this::registerCommands);  // Invoke MinecraftForge.EVENT_BUS.addListener.
        MinecraftForge.EVENT_BUS.addListener(this::onTick);  // Invoke MinecraftForge.EVENT_BUS.addListener.
        MinecraftForge.EVENT_BUS.addListener(this::onStop);  // Invoke MinecraftForge.EVENT_BUS.addListener.
    }  // End this block in ForgeMonitor().

    // [Sync] Connect Forge command registration to the pairing handler.
    private void registerCommands(net.minecraftforge.event.RegisterCommandsEvent event) {
        // Register this command/listener (PairingCommand.register). Invoke event.getDispatcher.
        PairingCommand.register(event.getDispatcher(), link);
    }  // End this block in registerCommands().

    // [Sync] Forward only the end phase of each server tick to WorldLink.
    private void onTick(TickEvent.ServerTickEvent event) {
        // Handle the case where (event.phase == TickEvent.Phase.END). Hand this game tick to the shared world monitor (link.onTick).
        if (event.phase == TickEvent.Phase.END) link.onTick(event.getServer());
    }  // End this block in onTick().

    // [Sync] Pass the Forge stop event to the connector cleanup routine.
    private void onStop(ServerStoppedEvent event) {
        link.onStop();  // Invoke link.onStop.
    }  // End this block in onStop().
}  // End this block in onStop().
// ★ Core | Register Forge 1.20.1 callbacks and pass end-of-tick events to WorldLink.
