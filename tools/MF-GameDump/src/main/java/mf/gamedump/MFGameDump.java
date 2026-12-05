package mf.gamedump;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.ItemStack;

import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.RecordComponent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;

// MF-GameDump — выгрузка того, как устроена игра, для MF-Blocks. Зашёл в мир — в папке игры появляется mf-gamedump/:
//   tabs.json   — все вкладки творческого (содержимое по порядку, как в игре; stacks — с содержимым предмета: зелье, чары, цвет, название);
//   models.json — модели сущностей из кода игры: все LayerDefinitions и для каждого типа сущности — модель его рендерера
//                 и текстура (части, позы, кубики с точками и развёрткой текстуры).
// Имена, которые часто меняются между версиями, берутся через отражение (reflection): мод не должен ломаться от переименований.
public class MFGameDump implements ClientModInitializer {
	private boolean done;
	private final List<String> errors = new ArrayList<>();

	@Override
	public void onInitializeClient() {
		ClientTickEvents.END_CLIENT_TICK.register(mc -> {
			if (mc.player == null || mc.level == null) { done = false; return; } // вышел из мира — при следующем входе снова
			if (done) return;
			done = true;
			try { dump(mc); } catch (Throwable e) { mc.player.sendSystemMessage(Component.literal("MF-GameDump: " + e)); e.printStackTrace(); }
		});
	}

	private void dump(Minecraft mc) throws Exception {
		errors.clear();
		Path dir = FabricLoader.getInstance().getGameDir().resolve("mf-gamedump");
		Files.createDirectories(dir);
		String ver = FabricLoader.getInstance().getModContainer("minecraft").get().getMetadata().getVersion().getFriendlyString();
		Gson gson = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create(), flat = new GsonBuilder().disableHtmlEscaping().create();

		// ─── вкладки творческого ───
		JsonObject tabsRoot = new JsonObject(); tabsRoot.addProperty("minecraft", ver);
		JsonArray tabs = new JsonArray();
		try {
			CreativeModeTabs.tryRebuildTabContents(mc.player.connection.enabledFeatures(), true, mc.level.registryAccess()); // true — и вкладка оператора
			for (CreativeModeTab tab : CreativeModeTabs.allTabs()) {
				if (tab.getType() != CreativeModeTab.Type.CATEGORY) continue; // поиск, хотбар, инвентарь — не нужны
				JsonObject t = new JsonObject();
				t.addProperty("id", String.valueOf(BuiltInRegistries.CREATIVE_MODE_TAB.getKey(tab)));
				t.addProperty("name", tab.getDisplayName().getString());
				JsonArray items = new JsonArray();
				JsonArray stacks = new JsonArray(); // каждый предмет с содержимым: зелье «Скорость», книга «Острота V», свет 15…
				var ops = mc.level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE);
				for (ItemStack s : tab.getDisplayItems()) {
					items.add(String.valueOf(BuiltInRegistries.ITEM.getKey(s.getItem())));
					JsonObject o = new JsonObject(); o.addProperty("id", String.valueOf(BuiltInRegistries.ITEM.getKey(s.getItem())));
					try { o.addProperty("name", s.getHoverName().getString()); } catch (Throwable e) { err("name", e); }
					try { if (!s.getComponentsPatch().isEmpty()) net.minecraft.core.component.DataComponentPatch.CODEC.encodeStart(ops, s.getComponentsPatch()).result().ifPresent(j -> o.add("components", j)); } catch (Throwable e) { err("components", e); }
					try { var pc = s.get(net.minecraft.core.component.DataComponents.POTION_CONTENTS); if (pc != null) o.addProperty("color", pc.getColor()); } catch (Throwable e) { err("color", e); }
					stacks.add(o);
				}
				t.add("items", items);
				t.add("stacks", stacks);
				tabs.add(t);
			}
		} catch (Throwable e) { err("tabs", e); }
		tabsRoot.add("tabs", tabs);
		Files.writeString(dir.resolve("tabs.json"), gson.toJson(tabsRoot));

		// ─── модели сущностей ───
		JsonObject models = new JsonObject(); models.addProperty("minecraft", ver);
		JsonObject layers = new JsonObject();
		try { // все наборы моделей игры: LayerDefinitions.createRoots() → ModelLayerLocation → LayerDefinition, запекаем в ModelPart
			Class<?> ld = Class.forName("net.minecraft.client.model.geom.LayerDefinitions");
			Map<?, ?> roots = (Map<?, ?>) ld.getMethod("createRoots").invoke(null);
			for (Map.Entry<?, ?> en : roots.entrySet()) {
				try { Object part = call(en.getValue(), "bakeRoot"); layers.add(String.valueOf(en.getKey()), ser(part, new IdentityHashMap<>(), 0)); }
				catch (Throwable e) { err("layer " + en.getKey(), e); }
			}
		} catch (Throwable e) { err("layers", e); }
		models.add("layers", layers);

		JsonObject ents = new JsonObject();
		Object dispatcher = null;
		try { dispatcher = call(mc, "getEntityRenderDispatcher"); } catch (Throwable e) { err("dispatcher", e); }
		for (EntityType<?> type : BuiltInRegistries.ENTITY_TYPE) {
			String id = String.valueOf(BuiltInRegistries.ENTITY_TYPE.getKey(type));
			try {
				Object ent = createEntity(type, mc);
				if (ent == null) continue;
				JsonObject o = new JsonObject();
				o.addProperty("class", ent.getClass().getName());
				Object r = dispatcher == null ? null : callAny(dispatcher, "getRenderer", ent);
				if (r != null) {
					o.addProperty("renderer", r.getClass().getName());
					try { Object st = callAny(r, "createRenderState"); callAny(r, "extractRenderState", ent, st, 0f); Object tex = callAny(r, "getTextureLocation", st); if (tex != null) o.addProperty("texture", tex.toString()); } catch (Throwable e) { o.addProperty("textureError", String.valueOf(e)); }
					JsonObject ms = new JsonObject(), tx = new JsonObject();
					for (Class<?> c = r.getClass(); c != null && c != Object.class; c = c.getSuperclass()) // модели и текстуры — поля рендерера
						for (Field f : c.getDeclaredFields()) {
							if (Modifier.isStatic(f.getModifiers())) continue;
							try {
								f.setAccessible(true); Object v = f.get(r); if (v == null) continue;
								String tn = v.getClass().getName();
								if (isModel(v)) { Object root = callAny(v, "root"); if (root != null) ms.add(f.getName(), ser(root, new IdentityHashMap<>(), 0)); }
								else if (tn.endsWith("Identifier") || tn.endsWith("ResourceLocation")) tx.addProperty(f.getName(), v.toString());
							} catch (Throwable e) { /* поле недоступно — пропускаем */ }
						}
					o.add("models", ms); o.add("textures", tx);
					try { Object sc = callAny(r, "getShadowRadius"); if (sc != null) o.addProperty("shadowRadius", String.valueOf(sc)); } catch (Throwable ignored) {}
				}
				ents.add(id, o);
			} catch (Throwable e) { err("entity " + id, e); }
		}
		models.add("entities", ents);
		JsonArray es = new JsonArray(); for (String s : errors) es.add(s); models.add("errors", es);
		Files.writeString(dir.resolve("models.json"), flat.toJson(models)); // одной строкой — файл большой
		mc.player.sendSystemMessage(Component.translatable("mf_gamedump.done", tabs.size(), layers.size(), ents.size(), dir.toString()));
		if (!errors.isEmpty()) mc.player.sendSystemMessage(Component.literal("MF-GameDump: " + errors.size() + " errors (models.json → errors)"));
	}

	private void err(String where, Throwable e) { errors.add(where + ": " + e); }

	private static boolean isModel(Object v) {
		for (Class<?> c = v.getClass(); c != null; c = c.getSuperclass()) if (c.getName().endsWith(".Model") || c.getName().endsWith(".EntityModel")) return true;
		return false;
	}
	// сущность «на пробу» в клиентском мире: EntityType.create(level, EntitySpawnReason.LOAD) — сигнатура разная в версиях
	private static Object createEntity(EntityType<?> type, Minecraft mc) throws Exception {
		for (Method m : type.getClass().getMethods()) {
			if (!m.getName().equals("create") || m.getParameterCount() != 2) continue;
			Class<?> p1 = m.getParameterTypes()[1];
			if (!p1.isEnum()) continue;
			Object reason = null; for (Object c : p1.getEnumConstants()) if (c.toString().equals("LOAD")) reason = c;
			if (reason == null) reason = p1.getEnumConstants()[0];
			return m.invoke(type, mc.level, reason);
		}
		return null;
	}
	private static Object call(Object o, String name) throws Exception { Method m = o.getClass().getMethod(name); m.setAccessible(true); return m.invoke(o); }
	// метод по имени и числу аргументов (с учётом приватных и родительских)
	private static Object callAny(Object o, String name, Object... args) throws Exception {
		for (Class<?> c = o.getClass(); c != null; c = c.getSuperclass())
			for (Method m : c.getDeclaredMethods()) {
				if (!m.getName().equals(name) || m.getParameterCount() != args.length || Modifier.isStatic(m.getModifiers())) continue;
				Class<?>[] ps = m.getParameterTypes(); boolean ok = true;
				for (int i = 0; i < ps.length; i++) if (args[i] != null && !wrap(ps[i]).isInstance(args[i])) ok = false;
				if (!ok) continue;
				m.setAccessible(true); return m.invoke(o, args);
			}
		return null;
	}
	private static Class<?> wrap(Class<?> c) { return c == float.class ? Float.class : c == int.class ? Integer.class : c == boolean.class ? Boolean.class : c == double.class ? Double.class : c; }

	// любой объект модели → JSON: числа, массивы, списки, словари, записи (record), векторы JOML и классы геометрии игры — по полям
	private static JsonElement ser(Object o, IdentityHashMap<Object, Boolean> seen, int depth) {
		if (o == null) return JsonNull.INSTANCE;
		if (o instanceof Number n) return new JsonPrimitive(n);
		if (o instanceof Boolean b) return new JsonPrimitive(b);
		if (o instanceof CharSequence || o instanceof Enum<?>) return new JsonPrimitive(o.toString());
		if (depth > 40) return new JsonPrimitive("…");
		String cn = o.getClass().getName();
		if (cn.startsWith("org.joml.Vector3")) { JsonArray a = new JsonArray(); for (String k : new String[] { "x", "y", "z" }) try { a.add(new JsonPrimitive((Number) o.getClass().getMethod(k).invoke(o))); } catch (Exception e) { return new JsonPrimitive(o.toString()); } return a; }
		if (o.getClass().isArray()) { JsonArray a = new JsonArray(); for (int i = 0; i < Array.getLength(o); i++) a.add(ser(Array.get(o, i), seen, depth + 1)); return a; }
		if (o instanceof Collection<?> c) { JsonArray a = new JsonArray(); for (Object x : c) a.add(ser(x, seen, depth + 1)); return a; }
		if (o instanceof Map<?, ?> m) { JsonObject j = new JsonObject(); for (Map.Entry<?, ?> e : m.entrySet()) j.add(String.valueOf(e.getKey()), ser(e.getValue(), seen, depth + 1)); return j; }
		if (seen.containsKey(o)) return new JsonPrimitive("(ref)");
		JsonObject j = new JsonObject();
		if (o.getClass().isRecord()) {
			seen.put(o, true);
			for (RecordComponent rc : o.getClass().getRecordComponents()) try { Method a = rc.getAccessor(); a.setAccessible(true); j.add(rc.getName(), ser(a.invoke(o), seen, depth + 1)); } catch (Exception e) { j.addProperty(rc.getName(), String.valueOf(e)); }
			return j;
		}
		if (!cn.startsWith("net.minecraft.client.model")) return new JsonPrimitive(o.toString()); // только геометрия игры, не всё подряд
		seen.put(o, true);
		for (Class<?> c = o.getClass(); c != null && c != Object.class; c = c.getSuperclass())
			for (Field f : c.getDeclaredFields()) {
				if (Modifier.isStatic(f.getModifiers()) || j.has(f.getName())) continue;
				try { f.setAccessible(true); j.add(f.getName(), ser(f.get(o), seen, depth + 1)); } catch (Exception e) { /* нет доступа — пропускаем */ }
			}
		return j;
	}
}
