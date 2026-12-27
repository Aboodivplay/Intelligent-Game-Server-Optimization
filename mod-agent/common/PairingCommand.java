package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import com.mojang.brigadier.CommandDispatcher;  // Use CommandDispatcher from com.mojang.brigadier.
import net.minecraft.commands.CommandSourceStack;  // Use CommandSourceStack from net.minecraft.commands.
import net.minecraft.commands.Commands;  // Use Commands from net.minecraft.commands.
import net.minecraft.network.chat.Component;  // Use Component from net.minecraft.network.chat.
import net.minecraft.server.MinecraftServer;  // Use MinecraftServer from net.minecraft.server.
import net.minecraft.server.level.ServerPlayer;  // Use ServerPlayer from net.minecraft.server.level.

/** A private command response is delivered directly to the invoking operator. */
final class PairingCommand {  // Declare the PairingCommand class.
    // [Sync] Register the pairing command and its access check.
    static void register(CommandDispatcher<CommandSourceStack> dispatcher, WorldLink link) {
        dispatcher.register(Commands.literal("igso").requires(PairingCommand::allowed)  // Require permission for the root /igso command.
                .then(Commands.literal("code").executes(context -> {  // Run this handler for its code subcommand.
                    CommandSourceStack source = context.getSource();  // Get the source that invoked the command.
                    if (!allowed(source)) return 0;  // Stop if that source fails the permission check.
                    // Keep the player recipient when the source is a player.
                    ServerPlayer player = source.getEntity() instanceof ServerPlayer p ? p : null;
                    String message;  // Declare message with the declared Java type.
                    try {  // Start the operation whose errors are handled below.
                        // Update message = link.requestCode(source.getServer(), player). Invoke link.requestCode.
                        message = link.requestCode(source.getServer(),player);
                    // Handle java.io.IOException | IllegalArgumentException failed from the protected operation. Declare failed with the declared Java type.
                    } catch (java.io.IOException | IllegalArgumentException failed) {
                        // Update message = "IGSO could not update this world\'s private configuration.".
                        message = "IGSO could not update this world's private configuration.";
                    }  // End this block in register().
                    if (message == null) return 1;  // Finish immediately when there is no message to deliver.
                    // Send the reply to the originating non-player source.
                    if (player == null) source.sendSystemMessage(Component.literal(message));
                    else player.sendSystemMessage(Component.literal(message));  // Send a private system message to the invoking player.
                    return 0;  // Return 0 to the caller.
                })));  // End the callback in register().
    }  // End this block in register().

    // [Sync] Check whether the command source is permitted to request pairing.
    static boolean allowed(CommandSourceStack source) {
        MinecraftServer server = source.getServer();  // Declare server and initialize it with source.getServer(). Invoke source.getServer.
        if (server == null) return false;  // Handle the case where (server == null). Return false to the caller.
        // Handle the case where (source.getEntity() instanceof ServerPlayer player). Invoke source.getEntity. Declare player with the declared Java type.
        if (source.getEntity() instanceof ServerPlayer player)
            // Return source.withSource(player.commandSource()) == source && WorldPairing.canIssue(server, player) to the caller. Invoke source.withSource.
            return source.withSource(player.commandSource()) == source && WorldPairing.canIssue(server,player);
        // Return server.isDedicatedServer() && source.getEntity() == null && source.withSource(server) == source to the caller.
        return server.isDedicatedServer() && source.getEntity() == null && source.withSource(server) == source;
    }  // End this block in allowed().
}  // End this block in allowed().
// ◆ Feature | Register the operator pairing command and pass the requester to WorldLink.
