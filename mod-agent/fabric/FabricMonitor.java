package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import net.fabricmc.api.ModInitializer;  // Use ModInitializer from net.fabricmc.api.
// Use ServerLifecycleEvents from net.fabricmc.fabric.api.event.lifecycle.v1.
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;  // Use ServerTickEvents from net.fabricmc.fabric.api.event.lifecycle.v1.

public final class FabricMonitor implements ModInitializer {  // Group the checks for FabricMonitor in this class.
    // [Sync] Register the Fabric pairing, tick and shutdown callbacks.
    @Override public void onInitialize() {
        // Both a local world and a dedicated server run these server lifecycle events.
        // Declare link and initialize it with new WorldLink("Fabric"). Construct a new WorldLink instance.
        WorldLink link = new WorldLink("Fabric");
        // Register this command/listener (net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback.EVENT.register).
        net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback.EVENT.register(
                // Declare dispatcher with the declared Java type. Declare registry with the declared Java type. Declare environment with the declared Java type.
                (dispatcher, registry, environment) -> PairingCommand.register(dispatcher, link));
        ServerTickEvents.END_SERVER_TICK.register(link::onTick);  // Register this command/listener (ServerTickEvents.END_SERVER_TICK.register).
        // Register this command/listener (ServerLifecycleEvents.SERVER_STOPPED.register). Declare server with the declared Java type.
        ServerLifecycleEvents.SERVER_STOPPED.register(server -> link.onStop());
    }  // End this block in onInitialize().
}  // End this block in onInitialize().
// ○ Supporting | Connect Fabric lifecycle events to the shared WorldLink logic.
