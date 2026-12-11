package mf.gamedump.mixin;

import net.minecraft.world.entity.ExperienceOrb;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

// шар опыта (ScenesDump): сколько шаров слито в этот (count)
@Mixin(ExperienceOrb.class)
public interface OrbAccess {
	@Accessor("count") int mfCount();
}
