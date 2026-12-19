package mf.gamedump.mixin;

import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;
import org.spongepowered.asm.mixin.gen.Invoker;

// посадка болванчика в вагонетку (ScenesDump «ride»): FakePlayer из Fabric API не садится (startRiding → false), поэтому — как Entity.startRiding
// без проверок: vehicle = вагонетка, вагонетка.addPassenger(игрок)
@Mixin(Entity.class)
public interface RideAccess {
	@Accessor("vehicle") void mfSetVehicle(Entity v);
	@Invoker("addPassenger") void mfAddPassenger(Entity p);
}
