package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import mf.gamedump.TapeRandom;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.BaseSpawner;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Рассадник в записи сцены: всё случайное одного его тика (места, свет, поворот, сколько ждать) — лентой в tapes: ["spawner", x, y, z, [[вид, число]…]].
// Случайное самих мобов (finalizeSpawn) в ленту не попадает
@Mixin(BaseSpawner.class)
public abstract class SpawnerMixin {
	@Unique private TapeRandom mfTape;

	@Inject(method = "serverTick", at = @At("HEAD"))
	private void mfStart(ServerLevel level, BlockPos pos, CallbackInfo ci) { mfTape = null; }

	@Unique private RandomSource mfRandom(RandomSource random, BlockPos pos) {
		if (ScenesDump.tapes == null) return random;
		if (mfTape == null) { mfTape = new TapeRandom(random); ScenesDump.tape("spawner", pos, mfTape); }
		return mfTape;
	}

	@Redirect(method = "serverTick", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;getRandom()Lnet/minecraft/util/RandomSource;"))
	private RandomSource mfSpawn(ServerLevel level, ServerLevel l, BlockPos pos) { return mfRandom(level.getRandom(), pos); }

	@Redirect(method = "delay", at = @At(value = "FIELD", target = "Lnet/minecraft/world/level/Level;random:Lnet/minecraft/util/RandomSource;"))
	private RandomSource mfDelay(Level level, Level l, BlockPos pos) { return mfRandom(level.getRandom(), pos); }

	// ум появившегося — от зерна 0, ядро делает так же
	@Redirect(method = "serverTick", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;tryAddFreshEntityWithPassengers(Lnet/minecraft/world/entity/Entity;)Z"))
	private boolean mfAdd(ServerLevel level, net.minecraft.world.entity.Entity e) { if (ScenesDump.tapes != null) e.getRandom().setSeed(0L); return level.tryAddFreshEntityWithPassengers(e); }
}
