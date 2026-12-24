package mf.gamedump.mixin;

import net.minecraft.core.BlockPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.CreakingHeartBlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Сердце скрипуна: случайное мира — от зерна 0 на каждый тик и на каждый удар, ядро делает так же (как у улья — BeehiveMixin)
@Mixin(CreakingHeartBlockEntity.class)
public abstract class CreakingHeartMixin {
	@Inject(method = "serverTick", at = @At("HEAD"))
	private static void mfTick(Level level, BlockPos pos, BlockState state, CreakingHeartBlockEntity heart, CallbackInfo ci) { level.getRandom().setSeed(0L); }

	@Inject(method = "creakingHurt", at = @At("HEAD"))
	private void mfHurt(CallbackInfo ci) { Level level = ((CreakingHeartBlockEntity) (Object) this).getLevel(); if (level != null) level.getRandom().setSeed(0L); }

	// сами монстры в сценах не появляются (правило игры выключено), а сердцу — можно
	@Redirect(method = "serverTick", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;isSpawningMonsters()Z"))
	private static boolean mfSpawn(net.minecraft.server.level.ServerLevel level) { return true; }
}
