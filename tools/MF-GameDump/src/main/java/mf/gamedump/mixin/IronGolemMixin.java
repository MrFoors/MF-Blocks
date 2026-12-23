package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.world.entity.animal.golem.IronGolem;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Железный голем сцены: куда идти по деревне, выбирает по случайному мира — каждый тик от зерна «свой тик × 31 + номер» (как VillagerMixin)
@Mixin(IronGolem.class)
public abstract class IronGolemMixin {
	@Inject(method = "aiStep", at = @At("HEAD"))
	private void mfSeed(CallbackInfo ci) { IronGolem g = (IronGolem) (Object) this; if (ScenesDump.folk.contains(g)) g.level().getRandom().setSeed(g.tickCount * 31L + g.getId()); }
}
