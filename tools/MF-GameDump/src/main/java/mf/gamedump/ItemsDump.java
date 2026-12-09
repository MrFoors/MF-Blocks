package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;

import java.nio.file.Files;
import java.nio.file.Path;

// Предметы игры (Э6): сколько в стопке (max_stack_size по умолчанию) — для слотов контейнеров и компаратора.
// items.json: { "stack": { id: число } } — только у кого не 64
public final class ItemsDump {
	static void dump(Path out) throws Exception {
		JsonObject root = new JsonObject(), stack = new JsonObject();
		int all = 0;
		for (Item item : BuiltInRegistries.ITEM) { all++;
			int n = new ItemStack(item).getMaxStackSize();
			if (n != 64) stack.addProperty(BuiltInRegistries.ITEM.getKey(item).getPath(), n); }
		root.addProperty("items", all); root.add("stack", stack);
		Files.createDirectories(out.getParent());
		Files.writeString(out, new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create().toJson(root));
	}
}
