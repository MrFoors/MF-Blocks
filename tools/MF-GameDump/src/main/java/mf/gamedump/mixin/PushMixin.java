package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Толчок «жертвы» взрывом (см. VictimMixin)
@Mixin(Entity.class)
public abstract class PushMixin {
	@Inject(method = "pushFromExplosion", at = @At("HEAD"))
	private void mfPush(Vec3 v, CallbackInfo ci) { ScenesDump.hurt((Entity) (Object) this, "push", v.x, v.y, v.z); }
}
