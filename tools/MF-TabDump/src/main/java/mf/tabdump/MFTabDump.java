package mf.tabdump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.ItemStack;

import java.nio.file.Files;
import java.nio.file.Path;

// Зашёл в мир — содержимое всех вкладок творческого (в порядке игры) пишется в mf-tabdump.json в папке игры
public class MFTabDump implements ClientModInitializer {
	private boolean done;

	@Override
	public void onInitializeClient() {
		ClientTickEvents.END_CLIENT_TICK.register(mc -> {
			if (mc.player == null || mc.level == null) { done = false; return; } // вышел из мира — при следующем входе снова
			if (done) return;
			done = true;
			try { dump(mc); } catch (Exception e) { mc.player.displayClientMessage(Component.literal("MF-TabDump: " + e), false); e.printStackTrace(); }
		});
	}

	private static void dump(Minecraft mc) throws Exception {
		CreativeModeTabs.tryRebuildTabContents(mc.player.connection.enabledFeatures(), true, mc.level.registryAccess()); // true — и вкладка оператора
		JsonObject root = new JsonObject();
		root.addProperty("minecraft", FabricLoader.getInstance().getModContainer("minecraft").get().getMetadata().getVersion().getFriendlyString());
		JsonArray tabs = new JsonArray();
		for (CreativeModeTab tab : CreativeModeTabs.allTabs()) {
			if (tab.getType() != CreativeModeTab.Type.CATEGORY) continue; // поиск, хотбар, инвентарь — не нужны
			JsonObject t = new JsonObject();
			t.addProperty("id", String.valueOf(BuiltInRegistries.CREATIVE_MODE_TAB.getKey(tab)));
			t.addProperty("name", tab.getDisplayName().getString());
			JsonArray items = new JsonArray();
			for (ItemStack s : tab.getDisplayItems()) items.add(String.valueOf(BuiltInRegistries.ITEM.getKey(s.getItem())));
			t.add("items", items);
			tabs.add(t);
		}
		root.add("tabs", tabs);
		Path out = FabricLoader.getInstance().getGameDir().resolve("mf-tabdump.json");
		Files.writeString(out, new GsonBuilder().setPrettyPrinting().create().toJson(root));
		mc.player.displayClientMessage(Component.translatable("mf_tabdump.done", tabs.size(), out.toString()), false);
	}
}
