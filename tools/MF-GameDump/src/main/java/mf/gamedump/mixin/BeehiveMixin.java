package mf.gamedump.mixin;

import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.animal.bee.Bee;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BeehiveBlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Улей берёт случайное мира (сколько мёда, запомнить ли цветок) — в записи каждый его тик, вход пчелы и «все вон» — от зерна 0, ядро в сверке делает так же
@Mixin(BeehiveBlockEntity.class)
public abstract class BeehiveMixin {
	@Inject(method = "serverTick", at = @At("HEAD"))
	private static void mfTick(Level level, BlockPos pos, BlockState state, BeehiveBlockEntity hive, CallbackInfo ci) { level.getRandom().setSeed(0L); }

	@Inject(method = "addOccupant", at = @At("HEAD"))
	private void mfEnter(Bee bee, CallbackInfo ci) { bee.level().getRandom().setSeed(0L); }

	@Inject(method = "emptyAllLivingFromHive", at = @At("HEAD"))
	private void mfEmpty(Player player, BlockState state, BeehiveBlockEntity.BeeReleaseStatus why, CallbackInfo ci) { Level level = ((BeehiveBlockEntity) (Object) this).getLevel(); if (level != null) level.getRandom().setSeed(0L); }
}
