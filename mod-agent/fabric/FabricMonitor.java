package edu.petra.igso.mods;

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;

public final class FabricMonitor implements ModInitializer {
    @Override public void onInitialize() {
        // Both a local world and a dedicated server run these server lifecycle events.
        Monitor monitor = new Monitor("Fabric");
        ServerTickEvents.END_SERVER_TICK.register(monitor::tick);
        ServerLifecycleEvents.SERVER_STOPPED.register(server -> monitor.stop());
    }
}
