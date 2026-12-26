package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Хранилище: какую вещь показать — лентой "trial"; сами вещи — лентой "loot"
@Mixin(net.minecraft.world.level.block.entity.vault.VaultBlockEntity.Server.class)
public abstract class VaultMixin {
	@Inject(method = "tick", at = @At("HEAD")) private static void mfStart(ServerLevel level, BlockPos pos, net.minecraft.world.level.block.state.BlockState s, net.minecraft.world.level.block.entity.vault.VaultConfig c, net.minecraft.world.level.block.entity.vault.VaultServerData d, net.minecraft.world.level.block.entity.vault.VaultSharedData h, CallbackInfo ci) { ScenesDump.trialStart(pos); }
	@Inject(method = "tick", at = @At("TAIL")) private static void mfEnd(ServerLevel level, BlockPos pos, net.minecraft.world.level.block.state.BlockState s, net.minecraft.world.level.block.entity.vault.VaultConfig c, net.minecraft.world.level.block.entity.vault.VaultServerData d, net.minecraft.world.level.block.entity.vault.VaultSharedData h, CallbackInfo ci) { ScenesDump.trialEnd(); }
	@Redirect(method = "getRandomDisplayItemFromLootTable", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;getRandom()Lnet/minecraft/util/RandomSource;", ordinal = 1)) private static RandomSource mfRandom(ServerLevel level) { return ScenesDump.trialRandom(level.getRandom()); }
}
