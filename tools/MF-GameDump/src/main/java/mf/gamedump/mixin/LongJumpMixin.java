package mf.gamedump.mixin;

import java.util.List;
import net.minecraft.world.entity.ai.behavior.LongJumpToRandomPos;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Дальний прыжок: углы игра пробует вразнобой (Collections.shuffle, зерна у него нет) — в записи по порядку, ядро в сверке делает так же
@Mixin(LongJumpToRandomPos.class)
public abstract class LongJumpMixin {
	@Redirect(method = "calculateOptimalJumpVector", at = @At(value = "INVOKE", target = "Ljava/util/Collections;shuffle(Ljava/util/List;)V"))
	private void mfOrder(List<?> list) { }
}
