package mf.gamedump.mixin;

import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.item.component.BrewingFuel;
import net.minecraft.world.level.block.entity.BrewingStandBlockEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

// топливо варочной стойки (ItemsDump): сколько варок и ускорение — как считает сама стойка (компонент brewing_fuel)
@Mixin(BrewingStandBlockEntity.class)
public interface BrewAccess {
	@Invoker("getUses") int mfUses(ServerLevel level, BrewingFuel fuel);
	@Invoker("getSpeedMultiplier") float mfSpeed(ServerLevel level, BrewingFuel fuel);
}
