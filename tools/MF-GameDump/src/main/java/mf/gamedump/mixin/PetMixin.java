package mf.gamedump.mixin;

import mf.gamedump.ScenesDump;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.animal.allay.Allay;
import net.minecraft.world.entity.animal.armadillo.Armadillo;
import net.minecraft.world.entity.animal.axolotl.Axolotl;
import net.minecraft.world.entity.animal.camel.Camel;
import net.minecraft.world.entity.animal.frog.Frog;
import net.minecraft.world.entity.animal.frog.Tadpole;
import net.minecraft.world.entity.animal.sniffer.Sniffer;
import net.minecraft.world.entity.monster.creaking.Creaking;
import net.minecraft.world.entity.animal.golem.CopperGolem;
import net.minecraft.world.entity.animal.happyghast.HappyGhast;
import net.minecraft.world.entity.animal.nautilus.Nautilus;
import net.minecraft.world.entity.animal.nautilus.ZombieNautilus;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Животные сцены: случайное мира — каждый тик от зерна, как у козы (GoatMixin)
@Mixin({ Axolotl.class, Frog.class, Tadpole.class, Armadillo.class, Camel.class, Sniffer.class, Allay.class, Creaking.class, CopperGolem.class, HappyGhast.class, Nautilus.class, ZombieNautilus.class })
public abstract class PetMixin {
	@Inject(method = "customServerAiStep", at = @At("HEAD"))
	private void mfSeed(ServerLevel level, CallbackInfo ci) { Mob g = (Mob) (Object) this; if (ScenesDump.folk.contains(g)) level.getRandom().setSeed(g.tickCount * 31L + g.getId()); }
}
