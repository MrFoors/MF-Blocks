package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.world.entity.boss.wither.WitherBoss;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Иссушитель сцены: в броне искры выбирает случайное мира, а место искр тратит его собственное — перед ними зерно «свой тик × 31 + номер»
@Mixin(WitherBoss.class)
public abstract class WitherMixin {
	@Inject(method = "aiStep", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/boss/wither/WitherBoss;isPowered()Z", ordinal = 1))
	private void mfSeed(CallbackInfo ci) { WitherBoss g = (WitherBoss) (Object) this; if (ScenesDump.folk.contains(g)) g.level().getRandom().setSeed(g.tickCount * 31L + g.getId()); }
}
