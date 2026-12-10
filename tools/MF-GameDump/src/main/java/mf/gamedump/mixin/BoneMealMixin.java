package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.core.BlockPos;
import net.minecraft.util.RandomSource;
import net.minecraft.world.item.BoneMealItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Костная мука в записи сцены (Э7): всё случайное при одном применении (BoneMealItem.growCrop: удача и рост — пятно мха, трава…) —
// лентой в tapes: ["bonemeal", x, y, z, [[вид, число]…]].
@Mixin(BoneMealItem.class)
public abstract class BoneMealMixin {
	@Unique private static TapeRandom mfTape;

	@Inject(method = "growCrop", at = @At("HEAD"))
	private static void mfStart(ItemStack stack, Level level, BlockPos pos, CallbackInfoReturnable<Boolean> cir) { mfTape = null; }

	@Redirect(method = "growCrop", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;getRandom()Lnet/minecraft/util/RandomSource;"))
	private static RandomSource mfRandom(Level level, ItemStack stack, Level l, BlockPos pos) {
		if (ScenesDump.tapes == null) return level.getRandom();
		if (mfTape == null) { mfTape = new TapeRandom(level.getRandom()); ScenesDump.tape("bonemeal", pos, mfTape); }
		return mfTape;
	}
}
