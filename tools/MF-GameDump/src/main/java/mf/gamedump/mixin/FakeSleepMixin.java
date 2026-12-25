package mf.gamedump.mixin;

import com.mojang.authlib.GameProfile;
import net.fabricmc.fabric.api.entity.FakePlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ClientInformation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Болванчик в кровать не ложится (Fabric запрещает) — а сцене надо: ложится, как обычный игрок
@Mixin(FakePlayer.class)
public abstract class FakeSleepMixin extends ServerPlayer {
	private FakeSleepMixin(MinecraftServer server, ServerLevel level, GameProfile profile, ClientInformation info) { super(server, level, profile, info); }
	@Inject(method = "startSleeping", at = @At("HEAD"), cancellable = true)
	private void mfSleep(BlockPos pos, CallbackInfoReturnable<Boolean> cir) { if (mf.gamedump.ScenesDump.rests != null) cir.setReturnValue(super.startSleeping(pos)); }
}
