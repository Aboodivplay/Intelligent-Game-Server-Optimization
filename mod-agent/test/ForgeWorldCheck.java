package edu.petra.igso.mods;

import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.eventbus.api.SubscribeEvent;
import net.minecraftforge.event.server.ServerStartedEvent;

// Added only to the disposable Forge runtime after the release JAR has been built.
@Mod.EventBusSubscriber(modid="igso_monitor")
public class ForgeWorldCheck {
    @SubscribeEvent public static void test(ServerStartedEvent event) {
        var list=event.getServer().getPlayerList();
        int previous=list.getSimulationDistance();
        try { DistanceCheck.exercise(list::getSimulationDistance,list::setSimulationDistance); }
        finally { list.setSimulationDistance(previous); }
    }
}
