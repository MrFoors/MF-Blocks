package mf.gamedump.mixin;

import java.util.List;
import mf.gamedump.ScenesDump;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BeaconBlockEntity;
import net.minecraft.world.phys.AABB;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Маяк в записи сцены: звуки и раздача эффектов — в auras. Игрок сцены (FakePlayer) есть только в списке игроков мира, поэтому ищем его там
@Mixin(BeaconBlockEntity.class)
public abstract class BeaconMixin {
	@Inject(method = "playSound", at = @At("HEAD"))
	private static void mfSound(Level level, BlockPos pos, SoundEvent event, CallbackInfo ci) { ScenesDump.aura("snd", BuiltInRegistries.SOUND_EVENT.getKey(event).getPath()); }

	@Redirect(method = "applyEffects", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;getEntitiesOfClass(Ljava/lang/Class;Lnet/minecraft/world/phys/AABB;)Ljava/util/List;"))
	private static List<Player> mfPlayers(Level level, Class<Player> type, AABB box) { return level.players().stream().filter(p -> p.getBoundingBox().intersects(box)).map(p -> (Player) p).toList(); }

	@Redirect(method = "applyEffects", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/player/Player;addEffect(Lnet/minecraft/world/effect/MobEffectInstance;)Z"))
	private static boolean mfEffect(Player player, MobEffectInstance e) { ScenesDump.aura("fx", e.getEffect().unwrapKey().get().identifier().getPath(), e.getDuration(), e.getAmplifier()); return true; }
}
