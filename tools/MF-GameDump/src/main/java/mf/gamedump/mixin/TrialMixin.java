package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Рассадник испытаний в записи сцены (сцены trial-*): случайное его тика — лентой "trial"; ум появившегося — от зерна 0, ядро делает так же
@Mixin(net.minecraft.world.level.block.entity.trialspawner.TrialSpawner.class)
public abstract class TrialMixin {
	@Inject(method = "tickServer", at = @At("HEAD")) private void mfStart(ServerLevel level, BlockPos pos, boolean ominous, CallbackInfo ci) { ScenesDump.trialStart(pos); if (ScenesDump.tapes != null) ((net.minecraft.world.level.block.entity.trialspawner.TrialSpawner) (Object) this).overridePeacefulAndMobSpawnRule(); } // правило «мобы появляются» в записи выключено
	@Inject(method = "tickServer", at = @At("TAIL")) private void mfEnd(ServerLevel level, BlockPos pos, boolean ominous, CallbackInfo ci) { ScenesDump.trialEnd(); }
	@Redirect(method = "spawnMob", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;getRandom()Lnet/minecraft/util/RandomSource;")) private RandomSource mfRandom(ServerLevel level) { return ScenesDump.trialRandom(level.getRandom()); }
	@Redirect(method = "spawnMob", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;tryAddFreshEntityWithPassengers(Lnet/minecraft/world/entity/Entity;)Z"))
	private boolean mfAdd(ServerLevel level, net.minecraft.world.entity.Entity e) { if (ScenesDump.tapes != null) { e.getRandom().setSeed(0L); if (e instanceof net.minecraft.world.entity.monster.cubemob.AbstractCubeMob m) ScenesDump.put(m.getMoveControl().getClass(), "yRot", m.getMoveControl(), 0f); /* куда смотрел при создании — случайно */ } return level.tryAddFreshEntityWithPassengers(e); }
}
