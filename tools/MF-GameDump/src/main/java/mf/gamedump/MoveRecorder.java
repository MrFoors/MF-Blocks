package mf.gamedump;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

// ─── ЗАПИСЬ ДВИЖЕНИЯ (для сверки физики MF-Blocks с игрой) ───
// /mfrec в чате (или F8) — начать / закончить. Каждый тик: нажатые клавиши и поворот (в начале тика — с ними игра двигает игрока),
// позиция, скорость, на земле ли, полёт, крадётся, бег (в конце тика). В начале записи — блоки вокруг и их формы столкновений.
// Координаты — от точки (ox, oy, oz): oy на 8 блоков ниже ног, чтобы бесконечный пол MF-Blocks (y = 0 здесь) не мешал.
// Файл: mf-gamedump/moves-<время>.json
public final class MoveRecorder {
	private boolean rec, f8;
	private int ox, oy, oz;
	private JsonArray ticks;
	private JsonObject pending, root;

	private boolean toggle, told, cmdOk; private String cmdErr;
	public void register() {
		ClientTickEvents.START_CLIENT_TICK.register(this::start);
		ClientTickEvents.END_CLIENT_TICK.register(this::end);
		// команда /mfrec — перехват отправки команды (Fabric message API, через отражение: имена в 26.x могли поменяться)
		try {
			Class<?> ev = Class.forName("net.fabricmc.fabric.api.client.message.v1.ClientSendMessageEvents");
			Object e = ev.getField("ALLOW_COMMAND").get(null);
			Method reg = null; for (Method m : e.getClass().getMethods()) if (m.getName().equals("register") && m.getParameterCount() == 1) reg = m;
			Class<?> fi = null; for (Class<?> c : ev.getDeclaredClasses()) if (c.getSimpleName().equals("AllowCommand")) fi = c; // register(T) после стирания типов — Object, интерфейс берём сам
			Object l = java.lang.reflect.Proxy.newProxyInstance(fi.getClassLoader(), new Class<?>[] { fi }, (pr, m, a) -> {
				if (m.getDeclaringClass() == Object.class) return m.getName().equals("hashCode") ? 7 : m.getName().equals("equals") ? pr == a[0] : "mfrec";
				if (a != null && a.length > 0 && "mfrec".equals(String.valueOf(a[0]).trim())) { toggle = true; return false; } // своя команда — серверу не уходит
				return true;
			});
			reg.invoke(e, l); cmdOk = true;
		} catch (Throwable t) { cmdErr = String.valueOf(t); }
	}

	private static long window(Minecraft mc) {
		Object w = mc.getWindow();
		for (Method m : w.getClass().getMethods()) if (m.getParameterCount() == 0 && m.getReturnType() == long.class && (m.getName().equals("handle") || m.getName().equals("getWindow") || m.getName().equals("getHandle")))
			try { return (Long) m.invoke(w); } catch (Throwable ignored) {}
		return 0;
	}
	private static String keyErr; private static Method keyM; private static boolean keyStatic; private static Object[] keyA;
	// F8 = 297: сначала — как сама игра (InputConstants.isKeyDown(окно, клавиша)), потом — GLFW напрямую
	private static boolean f8Down(Minecraft mc) {
		Object win = mc.getWindow(); String err = null;
		if (keyM != null) try { keyErr = null; Object r = keyM.invoke(keyStatic ? null : win, keyA); return r instanceof Boolean bo ? bo : ((Number) r).intValue() == 1; } catch (Throwable e) { keyM = null; }
		// ищем, чем игра проверяет клавишу: статический (окно или его номер, int) → boolean в InputConstants / у окна (int) → boolean
		try { Class<?> ic = Class.forName("com.mojang.blaze3d.platform.InputConstants", true, Minecraft.class.getClassLoader());
			for (Method m : ic.getMethods()) if (java.lang.reflect.Modifier.isStatic(m.getModifiers()) && m.getReturnType() == boolean.class && m.getParameterCount() == 2 && m.getParameterTypes()[1] == int.class && m.getName().toLowerCase().contains("down")) {
				Object a0 = m.getParameterTypes()[0].isInstance(win) ? win : m.getParameterTypes()[0] == long.class ? (Object) window(mc) : null;
				if (a0 != null) { keyM = m; keyStatic = true; keyA = new Object[] { a0, 297 }; keyErr = null; return (Boolean) m.invoke(null, keyA); } }
			for (Method m : win.getClass().getMethods()) if (m.getReturnType() == boolean.class && m.getParameterCount() == 1 && m.getParameterTypes()[0] == int.class && m.getName().toLowerCase().contains("key")) {
				keyM = m; keyStatic = false; keyA = new Object[] { 297 }; keyErr = null; return (Boolean) m.invoke(win, keyA); }
			err = "проверка клавиши не найдена";
		} catch (Throwable e) { err = String.valueOf(e); }
		long w = window(mc);
		for (ClassLoader cl : new ClassLoader[] { Minecraft.class.getClassLoader(), win.getClass().getClassLoader(), Thread.currentThread().getContextClassLoader(), ClassLoader.getSystemClassLoader() })
			try { if (w == 0) break; Method g = Class.forName("org.lwjgl.glfw.GLFW", true, cl).getMethod("glfwGetKey", long.class, int.class);
				keyM = g; keyStatic = true; keyA = new Object[] { w, 297 }; keyErr = null; return ((Number) g.invoke(null, keyA)).intValue() == 1; } catch (Throwable e) { err += "; " + e.getClass().getSimpleName(); }
		keyErr = err + (w == 0 ? "; нет окна" : ""); return false;
	}
	private static void say(Minecraft mc, String s) { if (mc.player != null) mc.player.sendSystemMessage(Component.literal("MF-GameDump: " + s)); }

	private void start(Minecraft mc) {
		if (mc.player == null || mc.level == null) { rec = false; return; }
		boolean k = f8Down(mc);
		if (!told) { told = true; say(mc, "запись движения: " + (keyErr == null ? "F8" : "F8 недоступна (" + keyErr + ")") + (cmdOk ? ", /mfrec" : ", /mfrec недоступна (" + cmdErr + ")")); }
		if ((k && !f8) || toggle) { toggle = false; if (rec) stop(mc); else begin(mc); }
		f8 = k;
		if (!rec) return;
		var o = mc.options; var p = mc.player;
		pending = new JsonObject();
		JsonObject in = new JsonObject();
		in.addProperty("w", o.keyUp.isDown()); in.addProperty("s", o.keyDown.isDown()); in.addProperty("a", o.keyLeft.isDown()); in.addProperty("d", o.keyRight.isDown());
		in.addProperty("jump", o.keyJump.isDown()); in.addProperty("sneak", o.keyShift.isDown()); in.addProperty("sprint", o.keySprint.isDown());
		pending.add("in", in);
		pending.addProperty("yaw", p.getYRot()); pending.addProperty("pitch", p.getXRot());
	}

	private void end(Minecraft mc) {
		if (!rec || mc.player == null || pending == null) return;
		var p = mc.player; Vec3 v = p.getDeltaMovement();
		JsonArray pos = new JsonArray(); pos.add(p.getX() - ox); pos.add(p.getY() - oy); pos.add(p.getZ() - oz);
		JsonArray vel = new JsonArray(); vel.add(v.x); vel.add(v.y); vel.add(v.z);
		pending.add("pos", pos); pending.add("vel", vel);
		pending.addProperty("ground", p.onGround()); pending.addProperty("fly", p.getAbilities().flying);
		pending.addProperty("sneaking", p.isShiftKeyDown()); pending.addProperty("sprinting", p.isSprinting());
		pending.addProperty("h", p.getBbHeight()); pending.addProperty("eye", p.getEyeHeight());
		try { pending.addProperty("water", p.isInWater()); pending.addProperty("climb", p.onClimbable()); } catch (Throwable ignored) {}
		ticks.add(pending); pending = null;
		if (ticks.size() >= 20 * 60 * 5) stop(mc); // не больше 5 минут
	}

	private void begin(Minecraft mc) {
		var p = mc.player; var lv = mc.level;
		ox = (int) Math.floor(p.getX()); oy = (int) Math.floor(p.getY()) - 8; oz = (int) Math.floor(p.getZ());
		root = new JsonObject(); ticks = new JsonArray();
		root.addProperty("minecraft", net.minecraft.SharedConstants.getCurrentVersion().name());
		JsonArray origin = new JsonArray(); origin.add(ox); origin.add(oy); origin.add(oz); root.add("origin", origin);
		// блоки вокруг: палитра состояний (с формами столкновений) и клетки [x, y, z, номер]
		Map<BlockState, Integer> idx = new HashMap<>(); JsonArray pal = new JsonArray(), cells = new JsonArray();
		int R = 32;
		for (int x = -R; x <= R; x++) for (int y = 2; y <= 8 + 24; y++) for (int z = -R; z <= R; z++) {
			BlockPos bp = new BlockPos(ox + x, oy + y, oz + z); BlockState s = lv.getBlockState(bp);
			if (s.isAir()) continue;
			Integer i = idx.get(s);
			if (i == null) {
				i = pal.size(); idx.put(s, i);
				JsonObject e = new JsonObject();
				e.addProperty("state", net.minecraft.commands.arguments.blocks.BlockStateParser.serialize(s));
				JsonArray bx = new JsonArray();
				for (AABB a : s.getCollisionShape(lv, bp).toAabbs()) { JsonArray b = new JsonArray(); b.add(a.minX); b.add(a.minY); b.add(a.minZ); b.add(a.maxX); b.add(a.maxY); b.add(a.maxZ); bx.add(b); }
				e.add("boxes", bx); pal.add(e);
			}
			JsonArray c = new JsonArray(); c.add(x); c.add(y); c.add(z); c.add(i); cells.add(c);
		}
		root.add("palette", pal); root.add("cells", cells);
		rec = true; say(mc, "запись движения… (F8 — стоп)");
	}

	private void stop(Minecraft mc) {
		rec = false;
		try {
			root.add("ticks", ticks);
			Path dir = FabricLoader.getInstance().getGameDir().resolve("mf-gamedump"); Files.createDirectories(dir);
			Path f = dir.resolve("moves-" + System.currentTimeMillis() + ".json");
			Files.writeString(f, new Gson().toJson(root));
			say(mc, "записано " + ticks.size() + " тиков → " + f.getFileName());
		} catch (Throwable e) { say(mc, "ошибка записи: " + e); }
	}
}
