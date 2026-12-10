package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.ticks.LevelTicks;
import net.minecraft.world.ticks.ScheduledTick;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Журнал сцены (Э4): когда игра ставит запланированный тик блока или жидкости — по порядку, с номером внутри тика (subTickOrder)
@Mixin(LevelTicks.class)
public abstract class LevelTicksMixin {
	@Inject(method = "schedule", at = @At("HEAD"))
	private void mfSchedule(ScheduledTick<?> tick, CallbackInfo ci) {
		if (tick.type() instanceof Block b) ScenesDump.note("sched", tick.pos(), b, (int) (tick.subTickOrder() % 1000000));
		else if (tick.type() instanceof net.minecraft.world.level.material.Fluid f) ScenesDump.note("fsched", tick.pos(), f, (int) (tick.subTickOrder() % 1000000));
	}
}
