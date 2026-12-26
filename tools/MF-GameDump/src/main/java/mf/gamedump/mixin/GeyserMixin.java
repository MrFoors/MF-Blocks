package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.block.entity.PotentSulfurBlockEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Газ активной серы в записи сцены: у кого закружилась голова — в auras
@Mixin(PotentSulfurBlockEntity.class)
public abstract class GeyserMixin {
	@Inject(method = "applyNauseaEffect", at = @At("HEAD"))
	private static void mfSick(LivingEntity entity, CallbackInfo ci) { ScenesDump.aura("sick", BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()).getPath()); }
}
