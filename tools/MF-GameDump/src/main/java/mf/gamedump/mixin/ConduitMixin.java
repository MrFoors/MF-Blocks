package mf.gamedump.mixin;

import java.util.List;
import mf.gamedump.ScenesDump;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.ConduitBlockEntity;
import net.minecraft.world.phys.AABB;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Морской источник в записи сцены: сила источника — в auras. Игрок сцены (FakePlayer) есть только в списке игроков мира и сам не тикает — в воде ли он, смотрим по клетке
@Mixin(ConduitBlockEntity.class)
public abstract class ConduitMixin {
	@Redirect(method = "applyEffects", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;getEntitiesOfClass(Ljava/lang/Class;Lnet/minecraft/world/phys/AABB;)Ljava/util/List;"))
	private static List<Player> mfPlayers(Level level, Class<Player> type, AABB box) { return level.players().stream().filter(p -> p.getBoundingBox().intersects(box)).map(p -> (Player) p).toList(); }

	@Redirect(method = "applyEffects", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/player/Player;isInWaterOrRain()Z"))
	private static boolean mfWet(Player p) { return p.level().isWaterAt(p.blockPosition()); }

	@Redirect(method = "applyEffects", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/player/Player;addEffect(Lnet/minecraft/world/effect/MobEffectInstance;)Z"))
	private static boolean mfEffect(Player player, MobEffectInstance e) { ScenesDump.aura("fx", e.getEffect().unwrapKey().get().identifier().getPath(), e.getDuration(), e.getAmplifier()); return true; }
}
