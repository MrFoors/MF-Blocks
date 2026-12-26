package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(net.minecraft.world.entity.OminousItemSpawner.class)
public abstract class OminousItemMixin {
	@Redirect(method = "create", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;getRandom()Lnet/minecraft/util/RandomSource;")) private static RandomSource mfRandom(Level level) { return ScenesDump.trialRandom(level.getRandom()); }
}
