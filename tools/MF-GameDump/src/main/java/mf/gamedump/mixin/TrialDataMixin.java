package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(net.minecraft.world.level.block.entity.trialspawner.TrialSpawnerStateData.class)
public abstract class TrialDataMixin {
	@Redirect(method = "getOrCreateDisplayEntity", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;getRandom()Lnet/minecraft/util/RandomSource;")) private RandomSource mfRandom(Level level) { return ScenesDump.trialRandom(level.getRandom()); }
}
