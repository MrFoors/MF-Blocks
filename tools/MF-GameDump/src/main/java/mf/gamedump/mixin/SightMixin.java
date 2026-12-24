package mf.gamedump.mixin;

import java.util.List;
import mf.gamedump.ScenesDump;
import net.fabricmc.fabric.api.entity.FakePlayer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.ai.sensing.NearestLivingEntitySensor;
import net.minecraft.world.entity.animal.goat.Goat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

// Сцена с "watch": игрок сцены (FakePlayer) не в мире — датчик живых его не видит; козе и пиглинам показываем, чтобы записать, как она на него смотрит
@Mixin(NearestLivingEntitySensor.class)
public abstract class SightMixin {
	@ModifyVariable(method = "doTick", at = @At("STORE"), ordinal = 0)
	private List<LivingEntity> mfSee(List<LivingEntity> list, ServerLevel level, LivingEntity body) {
		if (ScenesDump.watched && (body instanceof Goat || ScenesDump.pet(body) || body instanceof net.minecraft.world.entity.monster.piglin.AbstractPiglin || body instanceof net.minecraft.world.entity.monster.breeze.Breeze || body instanceof net.minecraft.world.entity.monster.warden.Warden)) { var p = FakePlayer.get(level); if (level.players().contains(p) && p.getBoundingBox().intersects(body.getBoundingBox().inflate(body.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.FOLLOW_RANGE)))) list.add(p); }
		return list;
	}
}
