package mf.gamedump.mixin;

import java.util.List;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.ExperienceOrb;
import net.minecraft.world.level.entity.EntityTypeTest;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// ExperienceOrb.tryMergeToExisting — то же самое (те же случайные числа), но слияние пишется в запись сцены:
// новый шар не появился, а влился в лежащий рядом (номер отличается на кратное 40 от случайного, те же очки)
@Mixin(ExperienceOrb.class)
public class OrbMergeMixin {
	@Inject(method = "tryMergeToExisting", at = @At("HEAD"), cancellable = true)
	private static void mf$merge(ServerLevel level, Vec3 pos, int value, CallbackInfoReturnable<Boolean> cir) {
		AABB box = AABB.ofSize(pos, 1.0, 1.0, 1.0);
		int id = level.getRandom().nextInt(40);
		List<ExperienceOrb> orbs = level.getEntities(EntityTypeTest.forClass(ExperienceOrb.class), box, o -> !o.isRemoved() && (o.getId() - id) % 40 == 0 && o.getValue() == value);
		if (orbs.isEmpty()) { cir.setReturnValue(false); return; }
		ExperienceOrb orb = orbs.get(0); OrbAccess a = (OrbAccess) orb; a.mfSetCount(a.mfCount() + 1); a.mfSetAge(0);
		mf.gamedump.ScenesDump.merged(orb, pos);
		cir.setReturnValue(true);
	}
}
