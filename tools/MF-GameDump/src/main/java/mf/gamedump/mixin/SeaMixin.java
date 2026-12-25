package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Уровень моря для сцен появления мобов (мир записывателя плоский, моря в нём нет)
@Mixin(ServerLevel.class)
public abstract class SeaMixin {
	@Inject(method = "getSeaLevel", at = @At("HEAD"), cancellable = true)
	private void mfSea(CallbackInfoReturnable<Integer> cir) { if (ScenesDump.sea != null) cir.setReturnValue(ScenesDump.sea); }
}
