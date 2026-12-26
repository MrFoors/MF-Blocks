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
		// сделки жителя сцены — от зерна «номер × 31 + уровень», ядро делает так же
		boolean block = params.contextMap().has(LootContextParams.BLOCK_STATE); // фермер ломает посев — это добыча блока, а не сделки
		if (!block && params.contextMap().get(LootContextParams.THIS_ENTITY) instanceof net.minecraft.world.entity.npc.villager.Villager v && ScenesDump.folk.contains(v)) return RandomSource.create(v.getId() * 31L + v.getVillagerData().level());
		if (params.contextMap().get(LootContextParams.THIS_ENTITY) instanceof net.minecraft.world.entity.npc.wanderingtrader.WanderingTrader v && ScenesDump.folk.contains(v)) return RandomSource.create(v.getId() * 31L + v.getOffers().size()); // три набора подряд
		if (ScenesDump.tapes == null) return random;
		Vec3 o = params.contextMap().get(LootContextParams.ORIGIN);
		if (o == null && ScenesDump.trialAt != null) o = Vec3.atCenterOf(ScenesDump.trialAt); // награда рассадника испытаний
		if (o == null) return random;
		TapeRandom t = new TapeRandom(random); ScenesDump.tape("loot", BlockPos.containing(o), t);
		return t;
	}
}
