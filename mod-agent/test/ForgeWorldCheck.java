package edu.petra.igso.mods;  // Places this class in the Java package edu.petra.igso.mods.

import net.minecraftforge.fml.common.Mod;  // Use Mod from net.minecraftforge.fml.common.
import net.minecraftforge.eventbus.api.SubscribeEvent;  // Use SubscribeEvent from net.minecraftforge.eventbus.api.
import net.minecraftforge.event.server.ServerStartedEvent;  // Use ServerStartedEvent from net.minecraftforge.event.server.

// Added only to the disposable Forge runtime after the release JAR has been built.
@Mod.EventBusSubscriber(modid="igso_monitor")  // Register the class for Forge events from the monitoring mod.
public class ForgeWorldCheck {  // Group the checks for ForgeWorldCheck in this class.
    @SubscribeEvent public static void test(ServerStartedEvent event) {  // Define the test routine. It runs for its effects and returns no value.
        var list=event.getServer().getPlayerList();  // Sets list to event.getServer().getPlayerList().
        int previous=list.getSimulationDistance();  // Sets previous to list.getSimulationDistance().
        // Starts an operation whose failures or cleanup are handled below.
        try { DistanceCheck.exercise(list::getSimulationDistance,list::setSimulationDistance); }
        finally { list.setSimulationDistance(previous); }  // Starts cleanup that runs even if the preceding step failed.
    }  // End this block in test().
}  // End this block in test().
