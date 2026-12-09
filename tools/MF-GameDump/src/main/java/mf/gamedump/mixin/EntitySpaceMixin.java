package mf.gamedump.mixin;

import com.google.gson.JsonArray;
import mf.gamedump.ScenesDump;
import net.minecraft.util.RandomSource;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Сущность застряла в блоке (Э7): игра выталкивает её к ближайшей свободной стороне со случайной скоростью 0.1…0.3
// (Entity.moveTowardsClosestSpace). Записываем это число — ядро MF-Blocks берёт его из записи: rands[i] — [номер сущности, число] за тик i+1.
@Mixin(Entity.class)
public abstract class EntitySpaceMixin {
	@Redirect(method = "moveTowardsClosestSpace", at = @At(value = "INVOKE", target = "Lnet/minecraft/util/RandomSource;nextFloat()F"))
	private float mfSpace(RandomSource random) {
		float f = random.nextFloat();
		if (ScenesDump.rands != null) { JsonArray a = new JsonArray(); a.add(((Entity) (Object) this).getId()); a.add(f); ScenesDump.rands.add(a); }
		return f;
	}
}
