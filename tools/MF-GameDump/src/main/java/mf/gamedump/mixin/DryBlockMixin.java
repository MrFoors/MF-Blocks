package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.ScheduledTickAccess;
import net.minecraft.world.level.block.CoralBlock;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// То же для блока коралла
@Mixin(CoralBlock.class)
public abstract class DryBlockMixin {
	@Redirect(method = "updateShape", at = @At(value = "INVOKE", target = "Lnet/minecraft/util/RandomSource;nextInt(I)I"))
	private int mfDry(RandomSource r, int n, BlockState state, LevelReader level, ScheduledTickAccess ticks, BlockPos pos, Direction d, BlockPos q, BlockState near, RandomSource random) {
		if (ScenesDump.tapes == null) return r.nextInt(n); TapeRandom t = new TapeRandom(r); ScenesDump.tape("coral", pos, t); return t.nextInt(n);
	}
}
