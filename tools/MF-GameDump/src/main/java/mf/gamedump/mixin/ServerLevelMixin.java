package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.BlockEventData;
import net.minecraft.world.level.block.Block;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Журнал сцены (Э4): какие запланированные тики и события блоков (поршни) игра выполняет и в каком порядке — чтобы сверять
// с ядром не только итог тика, но и порядок внутри него. Пишет, только пока идёт запись сцены (ScenesDump.log != null).
@Mixin(ServerLevel.class)
public abstract class ServerLevelMixin {
	@Inject(method = "tickBlock", at = @At("HEAD"))
	private void mfTick(BlockPos pos, Block type, CallbackInfo ci) { ScenesDump.note("tick", pos, type, -1); }

	@Inject(method = "tickFluid", at = @At("HEAD"))
	private void mfFluid(BlockPos pos, net.minecraft.world.level.material.Fluid type, CallbackInfo ci) { ScenesDump.note("ftick", pos, type, -1); }

	@Inject(method = "blockEvent", at = @At("HEAD"))
	private void mfQueue(BlockPos pos, Block block, int b0, int b1, CallbackInfo ci) { ScenesDump.note("queue", pos, block, b0); }

	@Inject(method = "addFreshEntity", at = @At("HEAD"))
	private void mfSpawn(net.minecraft.world.entity.Entity e, CallbackInfoReturnable<Boolean> cir) { ScenesDump.spawned(e); } // появилась сущность — как (скорость — случайная)

	@Inject(method = "doBlockEvent", at = @At("HEAD"))
	private void mfEvent(BlockEventData e, CallbackInfoReturnable<Boolean> cir) { ScenesDump.note("event", e.pos(), e.block(), e.paramA()); }
}
