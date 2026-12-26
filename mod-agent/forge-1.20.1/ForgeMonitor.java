package edu.petra.igso.mods;

import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.event.server.ServerStoppedEvent;
import net.minecraftforge.fml.common.Mod;

@Mod("igso_monitor")
public final class ForgeMonitor {
    private final WorldLink link = new WorldLink("Forge");

    public ForgeMonitor() {
        MinecraftForge.EVENT_BUS.addListener(this::registerCommands);
        MinecraftForge.EVENT_BUS.addListener(this::onTick);
        MinecraftForge.EVENT_BUS.addListener(this::onStop);
    }

    private void registerCommands(net.minecraftforge.event.RegisterCommandsEvent event) {
        PairingCommand.register(event.getDispatcher(), link);
    }

    private void onTick(TickEvent.ServerTickEvent event) {
        if (event.phase == TickEvent.Phase.END) link.onTick(event.getServer());
    }

    private void onStop(ServerStoppedEvent event) {
        link.onStop();
    }
}
// ★ Core | Register Forge 1.20.1 callbacks and pass end-of-tick events to WorldLink.
