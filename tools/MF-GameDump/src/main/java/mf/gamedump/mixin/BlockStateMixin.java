package mf.gamedump.mixin;

import mf.gamedump.UpdatesDump;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LevelReader;
import net.minecraft.world.level.ScheduledTickAccess;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.redstone.Orientation;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Запись вызовов реакций блоков для сверки с ядром MF-Blocks (Э3): «сосед сменился» и «форма соседа» — в том порядке,
// в каком их вызывает игра. Пишет, только пока UpdatesDump.on (сценарии на сервере без экрана), иначе ничего не делает.
@Mixin(BlockBehaviour.BlockStateBase.class)
public abstract class BlockStateMixin {
	@Inject(method = "handleNeighborChanged", at = @At("HEAD"))
	private void mfNeighbor(Level level, BlockPos pos, Block block, Orientation orientation, boolean movedByPiston, CallbackInfo ci) {
		if (UpdatesDump.on) UpdatesDump.neighbor(pos, block);
		mf.gamedump.ScenesDump.note("nb", pos, ((BlockBehaviour.BlockStateBase) (Object) this).getBlock(), -1);
	}

	@Inject(method = "updateShape", at = @At("HEAD"))
	private void mfShape(LevelReader level, ScheduledTickAccess ticks, BlockPos pos, Direction dir, BlockPos neighbourPos, BlockState neighbourState,
		RandomSource random, CallbackInfoReturnable<BlockState> cir) {
		if (UpdatesDump.on) UpdatesDump.shape(pos, dir);
		if (((BlockBehaviour.BlockStateBase) (Object) this).getBlock() instanceof net.minecraft.world.level.block.ObserverBlock) mf.gamedump.ScenesDump.note("shape", pos, ((BlockBehaviour.BlockStateBase) (Object) this).getBlock(), dir.ordinal());
	}
}
