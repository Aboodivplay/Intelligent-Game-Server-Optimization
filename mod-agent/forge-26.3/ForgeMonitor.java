package edu.petra.igso.mods;

import net.minecraftforge.event.TickEvent.ServerTickEvent;
import net.minecraftforge.event.server.ServerStoppedEvent;
import net.minecraftforge.fml.common.Mod;

@Mod("igso_monitor")
public final class ForgeMonitor {
    // [Sync] Register Forge callbacks for the connector lifecycle.
    public ForgeMonitor() {
        WorldLink link = new WorldLink("Forge");
        net.minecraftforge.event.RegisterCommandsEvent.BUS.addListener(event ->
                PairingCommand.register(event.getDispatcher(), link));
        ServerTickEvent.Post.BUS.addListener(event -> link.onTick(event.server()));
        ServerStoppedEvent.BUS.addListener(event -> link.onStop());
    }
}
// ○ Supporting | Connect the newer Forge event API to WorldLink.
