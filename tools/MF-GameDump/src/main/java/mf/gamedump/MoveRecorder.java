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

	private boolean toggle, told;
	public void register() {
		ClientTickEvents.START_CLIENT_TICK.register(this::start);
		ClientTickEvents.END_CLIENT_TICK.register(this::end);
		// команда — надёжнее клавиши (F8 читается напрямую из GLFW и где-то может не сработать)
		net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback.EVENT.register((d, ctx) ->
			d.register(net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.literal("mfrec").executes(c -> { toggle = true; return 1; })));
	}

	private static long window(Minecraft mc) {
		Object w = mc.getWindow();
		for (Method m : w.getClass().getMethods()) if (m.getParameterCount() == 0 && m.getReturnType() == long.class && (m.getName().equals("handle") || m.getName().equals("getWindow") || m.getName().equals("getHandle")))
			try { return (Long) m.invoke(w); } catch (Throwable ignored) {}
		return 0;
	}
	private static Method getKey; private static String keyErr;
	private static boolean f8Down(long w) { // GLFW — через отражение (LWJGL в сборке мода не виден), F8 = 297, нажата = 1
		try { if (getKey == null) getKey = Class.forName("org.lwjgl.glfw.GLFW", true, MoveRecorder.class.getClassLoader().getParent() != null ? Thread.currentThread().getContextClassLoader() : MoveRecorder.class.getClassLoader()).getMethod("glfwGetKey", long.class, int.class);
			return ((Number) getKey.invoke(null, w, 297)).intValue() == 1; } catch (Throwable e) { keyErr = String.valueOf(e); return false; }
	}
	private static void say(Minecraft mc, String s) { if (mc.player != null) mc.player.sendSystemMessage(Component.literal("MF-GameDump: " + s)); }

	private void start(Minecraft mc) {
		if (mc.player == null || mc.level == null) { rec = false; return; }
		long w = window(mc);
		boolean k = w != 0 && f8Down(w);
		if (!told) { told = true; say(mc, w == 0 || getKey == null && keyErr != null ? "запись движения — /mfrec (F8 недоступна: " + (w == 0 ? "нет окна" : keyErr) + ")" : "запись движения — F8 или /mfrec"); }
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
