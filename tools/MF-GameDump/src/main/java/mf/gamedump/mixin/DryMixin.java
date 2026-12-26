package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.ScheduledTickAccess;
import net.minecraft.world.level.block.BaseCoralPlantTypeBlock;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Коралл без воды в записи сцены: сколько ему ещё жить (nextInt(40)) — лентой ["coral", x, y, z, [["i", число]]]
@Mixin(BaseCoralPlantTypeBlock.class)
public abstract class DryMixin {
	@Redirect(method = "tryScheduleDieTick", at = @At(value = "INVOKE", target = "Lnet/minecraft/util/RandomSource;nextInt(I)I"))
	private int mfDry(RandomSource r, int n, BlockState state, BlockGetter level, ScheduledTickAccess ticks, RandomSource random, BlockPos pos) {
		if (ScenesDump.tapes == null) return r.nextInt(n); TapeRandom t = new TapeRandom(r); ScenesDump.tape("coral", pos, t); return t.nextInt(n);
	}
}
