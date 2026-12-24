package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.animal.goat.Goat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Коза сцены: её поведения берут случайное мира (level.random) — каждый тик от зерна «свой тик × 31 + номер» (как VillagerMixin)
@Mixin(Goat.class)
public abstract class GoatMixin {
	@Inject(method = "customServerAiStep", at = @At("HEAD"))
	private void mfSeed(ServerLevel level, CallbackInfo ci) { Goat g = (Goat) (Object) this; if (ScenesDump.folk.contains(g)) level.getRandom().setSeed(g.tickCount * 31L + g.getId()); }
}
