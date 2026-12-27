package edu.petra.igso.mods;

import com.mojang.brigadier.CommandDispatcher;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

/** A private command response is delivered directly to the invoking operator. */
final class PairingCommand {
    // [Sync] Register the pairing command and its access check.
    static void register(CommandDispatcher<CommandSourceStack> dispatcher, WorldLink link) {
        dispatcher.register(Commands.literal("igso").requires(PairingCommand::allowed)
                .then(Commands.literal("code").executes(context -> {
                    CommandSourceStack source = context.getSource();
                    if (!allowed(source)) return 0;
                    ServerPlayer player = source.getEntity() instanceof ServerPlayer p ? p : null;
                    String message;
                    try {
                        message = link.requestCode(source.getServer(),player);
                    } catch (java.io.IOException | IllegalArgumentException failed) {
                        message = "IGSO could not update this world's private configuration.";
                    }
                    if (message == null) return 1;
                    if (player == null) source.sendSystemMessage(Component.literal(message));
                    else player.sendSystemMessage(Component.literal(message));
                    return 0;
                })));
    }

    // [Sync] Check whether the command source is permitted to request pairing.
    static boolean allowed(CommandSourceStack source) {
        MinecraftServer server = source.getServer();
        if (server == null) return false;
        if (source.getEntity() instanceof ServerPlayer player)
            return source.withSource(player.commandSource()) == source && WorldPairing.canIssue(server,player);
        return server.isDedicatedServer() && source.getEntity() == null && source.withSource(server) == source;
    }
}
// ◆ Feature | Register the operator pairing command and pass the requester to WorldLink.
