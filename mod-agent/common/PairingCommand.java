package edu.petra.igso.mods;

import com.mojang.brigadier.CommandDispatcher;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

/** The host requests a code in game, or the dedicated operator requests it at the local console. */
final class PairingCommand {
    static void register(CommandDispatcher<CommandSourceStack> dispatcher, WorldLink link) {
        dispatcher.register(Commands.literal("igso").requires(PairingCommand::isOwnerSource)
                .then(Commands.literal("code").executes(context -> {
                    CommandSourceStack source = context.getSource();
                    if (!isOwnerSource(source)) return 0;
                    try {
                        String message = link.requestCode(source.getServer());
                        if (message != null) {
                            source.sendFailure(Component.literal(message));
                            return 0;
                        }
                        source.sendSuccess(() -> Component.literal(source.getEntity() == null
                                ? "IGSO will write pairing-code to the private world configuration. The console will show the file path."
                                : "IGSO is preparing your private, clickable pairing code."), false);
                        return 1;
                    } catch (java.io.IOException | IllegalArgumentException problem) {
                        source.sendFailure(Component.literal("IGSO could not update the private world configuration."));
                        return 0;
                    }
                })));
    }

    static boolean isOwnerSource(CommandSourceStack source) {
        MinecraftServer server = source.getServer();
        // Minecraft also queries restrictions with a placeholder source when sending the command tree.
        if (server == null) return false;
        if (server.isDedicatedServer()) {
            // withSource returns this stack only if its original output is already the server console.
            return source.getEntity() == null && source.withSource(server) == source;
        }
        if (!(source.getEntity() instanceof ServerPlayer player) || !WorldPairing.isHost(server, player)) return false;
        // Also check the command output identity, which stays with the caller during /execute as.
        return source.withSource(player.commandSource()) == source;
    }
}
