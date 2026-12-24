package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.monster.Zoglin;
import net.minecraft.world.entity.monster.breeze.Breeze;
import net.minecraft.world.entity.monster.hoglin.Hoglin;
import net.minecraft.world.entity.monster.piglin.Piglin;
import net.minecraft.world.entity.monster.piglin.PiglinBrute;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Хоглин, зоглин и пиглины сцены: случайное мира — каждый тик от зерна, как у козы (GoatMixin)
@Mixin({ Hoglin.class, Zoglin.class, Piglin.class, PiglinBrute.class, Breeze.class, net.minecraft.world.entity.monster.warden.Warden.class })
public abstract class HoglinMixin {
	@Inject(method = "customServerAiStep", at = @At("HEAD"))
	private void mfSeed(ServerLevel level, CallbackInfo ci) { Mob g = (Mob) (Object) this; if (ScenesDump.folk.contains(g)) level.getRandom().setSeed(g.tickCount * 31L + g.getId()); }
}
