package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.core.BlockPos;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.storage.loot.LootContext;
import net.minecraft.world.level.storage.loot.LootParams;
import net.minecraft.world.level.storage.loot.parameters.LootContextParams;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

// Добыча в записи сцены (Э7): всё случайное одной таблицы добычи (LootContext.Builder.create: шансы, «от и до», взрыв) —
// лентой в tapes: ["loot", x, y, z, [[вид, число]…]], x y z — блок, откуда добыча (ORIGIN).
@Mixin(LootContext.Builder.class)
public abstract class LootMixin {
	@Shadow @Final private LootParams params;

	@ModifyVariable(method = "create", at = @At("STORE"), ordinal = 0)
	private RandomSource mfRandom(RandomSource random) {
		if (ScenesDump.tapes == null) return random;
		Vec3 o = params.contextMap().getOptional(LootContextParams.ORIGIN);
		if (o == null) return random;
		TapeRandom t = new TapeRandom(random); ScenesDump.tape("loot", BlockPos.containing(o), t);
		return t;
	}
}
