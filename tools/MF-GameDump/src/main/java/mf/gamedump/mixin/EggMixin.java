package mf.gamedump.mixin;

import net.minecraft.core.BlockPos;
import net.minecraft.util.RandomSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.TurtleEggBlock;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Разбилось ли яйцо черепахи под ногами — в игре случайное мира; в записи — случайное самого моба (его зерно известно), ядро в сверке делает так же
@Mixin(TurtleEggBlock.class)
public abstract class EggMixin {
	@Redirect(method = "destroyEgg", at = @At(value = "INVOKE", target = "Lnet/minecraft/util/RandomSource;nextInt(I)I"))
	private int mfRoll(RandomSource r, int n, Level level, BlockState state, BlockPos pos, Entity entity, int randomness) { return entity instanceof net.minecraft.world.entity.LivingEntity e ? e.getRandom().nextInt(n) : r.nextInt(n); }
}
