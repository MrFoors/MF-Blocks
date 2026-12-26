package mf.gamedump.mixin;

import net.minecraft.core.BlockPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.SculkCatalystBlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Катализатор скалка в записи сцены: пока есть заряды, случайное мира на его тике — от времени мира (ядро считает то же число)
@Mixin(SculkCatalystBlockEntity.class)
public abstract class CatalystMixin {
	@Inject(method = "serverTick", at = @At("HEAD"))
	private static void mfSeed(Level level, BlockPos pos, BlockState state, SculkCatalystBlockEntity entity, CallbackInfo ci) {
		if (!entity.getListener().getSculkSpreader().getCursors().isEmpty()) level.getRandom().setSeed(level.getGameTime() * 0x9E3779B97F4A7C15L);
	}
}
