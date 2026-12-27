package edu.petra.igso.mods;

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;

public final class FabricMonitor implements ModInitializer {
    // [Sync] Register the Fabric pairing, tick and shutdown callbacks.
    @Override public void onInitialize() {
        // Both a local world and a dedicated server run these server lifecycle events.
        WorldLink link = new WorldLink("Fabric");
        net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback.EVENT.register(
                (dispatcher, registry, environment) -> PairingCommand.register(dispatcher, link));
        ServerTickEvents.END_SERVER_TICK.register(link::onTick);
        ServerLifecycleEvents.SERVER_STOPPED.register(server -> link.onStop());
    }
}
// ○ Supporting | Connect Fabric lifecycle events to the shared WorldLink logic.
