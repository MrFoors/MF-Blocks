package mf.gamedump.mixin;

import net.fabricmc.fabric.api.entity.FakePlayer;
import net.minecraft.world.entity.animal.pig.Pig;
import net.minecraft.world.entity.monster.Strider;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Верхом ведёт клиент, сервер моба не двигает. Болванчик без клиента — пусть свинью и страйдера под ним двигает сервер: расчёт тот же (travelRidden)
@Mixin(Player.class)
public abstract class SteerMixin {
	@Inject(method = "isClientAuthoritative", at = @At("HEAD"), cancellable = true)
	private void mfServer(CallbackInfoReturnable<Boolean> cir) { if ((Object) this instanceof FakePlayer p && (p.getVehicle() instanceof Pig || p.getVehicle() instanceof Strider || p.getVehicle() instanceof net.minecraft.world.entity.vehicle.boat.AbstractBoat)) cir.setReturnValue(false); }
}
