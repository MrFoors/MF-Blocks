package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.animal.axolotl.Axolotl;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Аксолотль сцены: случайное мира — каждый тик от зерна, как у козы (GoatMixin)
@Mixin({ Axolotl.class })
public abstract class PetMixin {
	@Inject(method = "customServerAiStep", at = @At("HEAD"))
	private void mfSeed(ServerLevel level, CallbackInfo ci) { Mob g = (Mob) (Object) this; if (ScenesDump.folk.contains(g)) level.getRandom().setSeed(g.tickCount * 31L + g.getId()); }
}
