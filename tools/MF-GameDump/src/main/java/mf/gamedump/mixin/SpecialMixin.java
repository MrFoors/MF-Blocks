package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.ai.village.VillageSiege;
import net.minecraft.world.entity.npc.CatSpawner;
import net.minecraft.world.level.levelgen.PatrolSpawner;
import net.minecraft.world.level.levelgen.PhantomSpawner;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Особые появления: кого и где поставила игра (как NaturalMixin). После каждого случайное мира — от нового зерна
@Mixin({ PhantomSpawner.class, PatrolSpawner.class, CatSpawner.class, VillageSiege.class })
public abstract class SpecialMixin {
	@Redirect(method = { "tick", "spawnPatrolMember", "spawnCat", "trySpawn" }, require = 1, at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;addFreshEntityWithPassengers(Lnet/minecraft/world/entity/Entity;)V"))
	private void mfAdd(ServerLevel level, Entity e) { level.addFreshEntityWithPassengers(e); ScenesDump.wild(level, e); }
}
