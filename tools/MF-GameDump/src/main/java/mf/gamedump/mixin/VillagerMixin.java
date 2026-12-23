package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.npc.villager.Villager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Живой житель сцены: его поведения берут случайное мира (level.random) — каждый тик от зерна «свой тик × 31 + номер», ядро делает так же
@Mixin(Villager.class)
public abstract class VillagerMixin {
	@Inject(method = "customServerAiStep", at = @At("HEAD"))
	private void mfSeed(ServerLevel level, CallbackInfo ci) { Villager v = (Villager) (Object) this; if (ScenesDump.folk.contains(v)) level.getRandom().setSeed(v.tickCount * 31L + v.getId()); }
}
