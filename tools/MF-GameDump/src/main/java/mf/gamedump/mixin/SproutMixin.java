package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.ScheduledTickAccess;
import net.minecraft.world.level.block.GrowingPlantBodyBlock;
import net.minecraft.world.level.block.GrowingPlantHeadBlock;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Верхушку лозы срезали: стебель становится верхушкой случайного возраста — лентой ["sprout", x, y, z, [["i", возраст]]]
@Mixin(GrowingPlantBodyBlock.class)
public abstract class SproutMixin {
	@Redirect(method = "updateShape", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/block/GrowingPlantHeadBlock;getStateForPlacement(Lnet/minecraft/util/RandomSource;)Lnet/minecraft/world/level/block/state/BlockState;"))
	private BlockState mfSprout(GrowingPlantHeadBlock head, RandomSource r, BlockState state, LevelReader level, ScheduledTickAccess ticks, BlockPos pos, Direction d, BlockPos q, BlockState near, RandomSource random) {
		if (ScenesDump.tapes == null) return head.getStateForPlacement(r); TapeRandom t = new TapeRandom(r); ScenesDump.tape("sprout", pos, t); return head.getStateForPlacement(t);
	}
}
