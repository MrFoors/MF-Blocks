package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.entity.DispenserBlockEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

// Раздатчик и выбрасыватель берут случайный непустой слот (DispenserBlockEntity.getRandomSlot) — лентой в tapes: ["slot", x, y, z, [[вид, число]…]].
@Mixin(DispenserBlockEntity.class)
public abstract class DispenserSlotMixin {
	@ModifyVariable(method = "getRandomSlot", at = @At("HEAD"), argsOnly = true)
	private RandomSource mfSlot(RandomSource random) {
		if (ScenesDump.tapes == null) return random;
		TapeRandom t = new TapeRandom(random); ScenesDump.tape("slot", ((DispenserBlockEntity) (Object) this).getBlockPos(), t);
		return t;
	}
}
