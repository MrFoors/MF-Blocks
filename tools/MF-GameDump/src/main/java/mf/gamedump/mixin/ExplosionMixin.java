package mf.gamedump.mixin;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import mf.gamedump.ScenesDump;
import net.minecraft.core.BlockPos;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.ServerExplosion;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.List;

// Взрыв в записи сцены (Э7): случайное в нём — сила каждого из 1352 лучей и порядок, в котором ломаются блоки (Util.shuffle).
// Ядро MF-Blocks берёт эти числа из записи и считает остальное само — так сверка идёт тик в тик.
// booms[i] — взрывы за тик i+1: { c: [x, y, z], r: радиус, rays: [1352 числа 0…1], order: [[x, y, z], …] }
@Mixin(ServerExplosion.class)
public abstract class ExplosionMixin {
	@Shadow public abstract Vec3 center();
	@Shadow public abstract float radius();
	@Unique private JsonObject mfBoom;

	@Redirect(method = "calculateExplodedPositions", at = @At(value = "INVOKE", target = "Lnet/minecraft/util/RandomSource;nextFloat()F"))
	private float mfRay(RandomSource random) {
		float f = random.nextFloat();
		if (ScenesDump.booms != null) {
			if (mfBoom == null) { mfBoom = new JsonObject(); JsonArray c = new JsonArray(); c.add(center().x); c.add(center().y); c.add(center().z); mfBoom.add("c", c);
				mfBoom.addProperty("r", radius()); mfBoom.add("rays", new JsonArray()); mfBoom.add("order", new JsonArray()); ScenesDump.booms.add(mfBoom); }
			mfBoom.getAsJsonArray("rays").add(f);
		}
		return f;
	}

	@Inject(method = "interactWithBlocks", at = @At(value = "INVOKE", target = "Lnet/minecraft/util/Util;shuffle(Ljava/util/List;Lnet/minecraft/util/RandomSource;)V", shift = At.Shift.AFTER))
	private void mfOrder(List<BlockPos> targetBlocks, CallbackInfo ci) {
		if (mfBoom == null) return;
		JsonArray o = mfBoom.getAsJsonArray("order");
		for (BlockPos p : targetBlocks) { JsonArray a = new JsonArray(); a.add(p.getX()); a.add(p.getY()); a.add(p.getZ()); o.add(a); }
	}
}
