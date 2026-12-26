package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.EyeblossomBlock;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

// Глазалия раскрылась или закрылась: искра и через сколько то же сделают соседние — лентой ["bloom", x, y, z, …]
@Mixin(EyeblossomBlock.class)
public abstract class BloomMixin {
	@ModifyVariable(method = "tryChangingState", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;setBlockAndUpdate(Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/level/block/state/BlockState;)Z"), argsOnly = true)
	private RandomSource mfBloom(RandomSource r, BlockState state, ServerLevel level, BlockPos pos, RandomSource same) {
		if (ScenesDump.tapes == null) return r; TapeRandom t = new TapeRandom(r); ScenesDump.tape("bloom", pos, t); return t;
	}
}
