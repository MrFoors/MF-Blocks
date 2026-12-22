package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Урон и толчки «жертве» сцены (действие victim — житель вместо игрока): что пришло и прошло ли — ядро сверяет свои сообщения игроку
@Mixin(LivingEntity.class)
public abstract class VictimMixin {
	@Inject(method = "hurtServer", at = @At("RETURN"))
	private void mfHurt(ServerLevel level, DamageSource source, float damage, CallbackInfoReturnable<Boolean> cir) { ScenesDump.hurt((LivingEntity) (Object) this, source.getMsgId(), damage, cir.getReturnValue() ? 1 : 0, 0); }

	@Inject(method = "knockback(DDDLnet/minecraft/world/damagesource/DamageSource;FZ)V", at = @At("HEAD"))
	private void mfKnock(double power, double xd, double zd, DamageSource source, float damage, boolean effect, CallbackInfo ci) { ScenesDump.hurt((LivingEntity) (Object) this, "knock", power, xd, zd); }
}
