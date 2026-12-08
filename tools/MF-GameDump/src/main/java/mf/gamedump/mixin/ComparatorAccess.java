package mf.gamedump.mixin;

import net.minecraft.core.BlockPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.ComparatorBlock;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

// «нажать» компаратор в сцене (ScenesDump.use): пересчёт выхода, как после щелчка игрока
@Mixin(ComparatorBlock.class)
public interface ComparatorAccess {
	@Invoker("refreshOutputState")
	void mfRefresh(Level level, BlockPos pos, BlockState state);
}
