package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.contents.TranslatableContents;
import net.minecraft.server.level.ServerPlayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Кровать и якорь: что игра написала игроку (нельзя спать, точка возрождения)
@Mixin(ServerPlayer.class)
public abstract class BedMixin {
	@Inject(method = {"sendSystemMessage(Lnet/minecraft/network/chat/Component;)V", "sendOverlayMessage(Lnet/minecraft/network/chat/Component;)V"}, at = @At("HEAD"))
	private void mfSay(Component message, CallbackInfo ci) { if (message.getContents() instanceof TranslatableContents t) ScenesDump.rest(t.getKey()); }
}
