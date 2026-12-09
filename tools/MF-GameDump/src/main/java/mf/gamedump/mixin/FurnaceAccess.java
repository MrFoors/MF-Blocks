package mf.gamedump.mixin;

import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.entity.AbstractFurnaceBlockEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

// топливо печи (ItemsDump): сколько горит и во сколько раз быстрее — как считает сама печь (компонент cooking_fuel)
@Mixin(AbstractFurnaceBlockEntity.class)
public interface FurnaceAccess {
	@Invoker("getBurnDuration") int mfBurn(ServerLevel level, ItemStack fuel);
	@Invoker("getSpeedMultiplier") float mfSpeed(ServerLevel level, ItemStack fuel);
}
