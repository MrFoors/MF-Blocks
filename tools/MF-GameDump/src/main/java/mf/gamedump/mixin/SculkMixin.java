package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.SculkShriekerBlockEntity;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Крикун в записи сцены: случайное мира при ответе — от зерна 0 (где вылезет хранитель), голос из глубины и тьма — в auras
@Mixin(SculkShriekerBlockEntity.class)
public abstract class SculkMixin {
	@Shadow private int warningLevel;

	@Inject(method = "tryRespond", at = @At("HEAD"))
	private void mfSeed(ServerLevel level, CallbackInfo ci) { level.getRandom().setSeed(0L); }

	@Inject(method = "playWardenReplySound", at = @At("HEAD"))
	private void mfReply(Level level, CallbackInfo ci) { ScenesDump.aura("reply", this.warningLevel); }

	@Redirect(method = "tryRespond", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/monster/warden/Warden;applyDarknessAround(Lnet/minecraft/server/level/ServerLevel;Lnet/minecraft/world/phys/Vec3;Lnet/minecraft/world/entity/Entity;I)V"))
	private void mfDark(ServerLevel level, Vec3 at, Entity source, int radius) { ScenesDump.aura("dark"); }
}
