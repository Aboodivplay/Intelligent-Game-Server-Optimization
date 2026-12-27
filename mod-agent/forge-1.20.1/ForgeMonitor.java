package edu.petra.igso.mods;

import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.event.server.ServerStoppedEvent;
import net.minecraftforge.fml.common.Mod;

@Mod("igso_monitor")
public final class ForgeMonitor {
    private final WorldLink link = new WorldLink("Forge");

    // [Sync] Register Forge callbacks for the connector lifecycle.
    public ForgeMonitor() {
        MinecraftForge.EVENT_BUS.addListener(this::registerCommands);
        MinecraftForge.EVENT_BUS.addListener(this::onTick);
        MinecraftForge.EVENT_BUS.addListener(this::onStop);
    }

    // [Sync] Connect Forge command registration to the pairing handler.
    private void registerCommands(net.minecraftforge.event.RegisterCommandsEvent event) {
        PairingCommand.register(event.getDispatcher(), link);
    }

    // [Sync] Forward only the end phase of each server tick to WorldLink.
    private void onTick(TickEvent.ServerTickEvent event) {
        if (event.phase == TickEvent.Phase.END) link.onTick(event.getServer());
    }

    // [Sync] Pass the Forge stop event to the connector cleanup routine.
    private void onStop(ServerStoppedEvent event) {
        link.onStop();
    }
}
// ★ Core | Register Forge 1.20.1 callbacks and pass end-of-tick events to WorldLink.
