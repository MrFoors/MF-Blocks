package mf.gamedump.mixin;

import net.fabricmc.fabric.api.entity.FakePlayer;
import net.minecraft.world.entity.vehicle.boat.AbstractBoat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Лодкой правит клиент (controlBoat — только у него). Под болванчиком сервер делает то же и тогда же — сразу после floatBoat
@Mixin(AbstractBoat.class)
public abstract class BoatMixin {
	@Shadow private void controlBoat() { throw new AssertionError(); }
	@Shadow public abstract void setInput(boolean left, boolean right, boolean up, boolean down);
	@Inject(method = "tick", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/vehicle/boat/AbstractBoat;floatBoat()V", shift = At.Shift.AFTER))
	private void mfRow(CallbackInfo ci) { if (((AbstractBoat) (Object) this).getControllingPassenger() instanceof FakePlayer p) { var i = p.getLastClientInput(); setInput(i.left(), i.right(), i.forward(), i.backward()); controlBoat(); } }
}
