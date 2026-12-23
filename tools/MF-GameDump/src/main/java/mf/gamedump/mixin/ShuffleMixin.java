package mf.gamedump.mixin;

import net.minecraft.util.RandomSource;
import net.minecraft.world.entity.ai.behavior.ShufflingList;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Списки поведений (RunOne) перемешиваются своим случайным — в записи каждый список начинает с зерна 0
@Mixin(ShufflingList.class)
public abstract class ShuffleMixin {
	@Shadow @Final private RandomSource random;

	@Inject(method = "<init>*", at = @At("RETURN"))
	private void mfSeed(CallbackInfo ci) { random.setSeed(0L); }
}
