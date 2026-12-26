package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(net.minecraft.world.level.block.entity.trialspawner.TrialSpawnerState.class)
public abstract class TrialStateMixin {
	@Redirect(method = {"tickAndGetNext", "spawnOminousOminousItemSpawner"}, at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;getRandom()Lnet/minecraft/util/RandomSource;")) private RandomSource mfRandom(ServerLevel level) { return ScenesDump.trialRandom(level.getRandom()); }
	@Redirect(method = {"calculatePositionAbove", "selectEntityToSpawnItemAbove"}, at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;getRandom()Lnet/minecraft/util/RandomSource;")) private static RandomSource mfPlace(ServerLevel level) { return ScenesDump.trialRandom(level.getRandom()); }
}
