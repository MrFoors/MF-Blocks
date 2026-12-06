package mf.gamedump;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

// ─── ЗАПИСЬ ДВИЖЕНИЯ (для сверки физики MF-Blocks с игрой) ───
// F8 (своя клавиша в «Управление» → MF-GameDump) — начать / закончить; вышел из мира — запись сохраняется. Каждый тик: нажатые клавиши и поворот (в начале тика — с ними игра двигает игрока),
// позиция, скорость, на земле ли, полёт, крадётся, бег (в конце тика). В начале записи — блоки вокруг и их формы столкновений.
// Координаты — от точки (ox, oy, oz): oy на 8 блоков ниже ног, чтобы бесконечный пол MF-Blocks (y = 0 здесь) не мешал.
// Файл: mf-gamedump/moves-<время>.json
public final class MoveRecorder {
	private boolean rec;
	private int ox, oy, oz;
	private JsonArray ticks;
	private JsonObject pending, root;
	// блоки вокруг: палитра состояний (с формами столкновений) и клетки; дополняются по ходу — куда пошёл, там и снимаются
	// первое, что увидели в клетке, — в cells (так было с начала); потом изменилось (поставил/сломал во время записи) — в changes [тик, x, y, z, номер или -1]
	private Map<BlockState, Integer> idx; private JsonArray pal; private Map<Long, int[]> cells; private Map<Long, Integer> seen; private JsonArray changes;
	private void snap(Minecraft mc, int r, int y0, int y1) {
		var lv = mc.level; var p = mc.player; int px = (int) Math.floor(p.getX()), py = (int) Math.floor(p.getY()), pz = (int) Math.floor(p.getZ());
		for (int x = px - r; x <= px + r; x++) for (int y = py + y0; y <= py + y1; y++) for (int z = pz - r; z <= pz + r; z++) {
			BlockPos bp = new BlockPos(x, y, z); BlockState s = lv.getBlockState(bp); long k = bp.asLong();
			Integer i = s.isAir() ? Integer.valueOf(-1) : idx.get(s);
			if (i == null) {
				i = pal.size(); idx.put(s, i);
				JsonObject e = new JsonObject();
				e.addProperty("state", net.minecraft.commands.arguments.blocks.BlockStateParser.serialize(s));
				JsonArray bx = new JsonArray();
				for (AABB a : s.getCollisionShape(lv, bp).toAabbs()) { JsonArray b = new JsonArray(); b.add(a.minX); b.add(a.minY); b.add(a.minZ); b.add(a.maxX); b.add(a.maxY); b.add(a.maxZ); bx.add(b); }
				e.add("boxes", bx); pal.add(e);
			}
			Integer was = seen.put(k, i);
			if (was == null) { if (i >= 0) cells.put(k, new int[] { x - ox, y - oy, z - oz, i }); }
			else if (!was.equals(i)) { JsonArray c = new JsonArray(); c.add(ticks == null ? 0 : ticks.size()); c.add(x - ox); c.add(y - oy); c.add(z - oz); c.add(i); changes.add(c); }
		}
	}

	private KeyMapping key;
	public void register() {
		// клавиша — своя в «Управление» (по умолчанию F8), как у других модов MF на 26.3
		KeyMapping.Category cat = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("mf_gamedump", "main"));
		key = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.mf_gamedump.record", InputConstants.Type.KEYBOARD, InputConstants.KEY_F8, cat));
		ClientTickEvents.START_CLIENT_TICK.register(this::start);
		ClientTickEvents.END_CLIENT_TICK.register(this::end);
	}

	private static void say(Minecraft mc, String s) { if (mc.player != null) mc.player.sendSystemMessage(Component.literal("MF-GameDump: " + s)); }

	private void start(Minecraft mc) {
		if (mc.player == null || mc.level == null) { if (rec) stop(mc); return; }
		while (key.consumeClick()) { if (rec) stop(mc); else begin(mc); }
		if (!rec) return;
		var o = mc.options; var p = mc.player;
		pending = new JsonObject();
		JsonObject in = new JsonObject();
		in.addProperty("w", o.keyUp.isDown()); in.addProperty("s", o.keyDown.isDown()); in.addProperty("a", o.keyLeft.isDown()); in.addProperty("d", o.keyRight.isDown());
		in.addProperty("jump", o.keyJump.isDown()); in.addProperty("sneak", o.keyShift.isDown()); in.addProperty("sprint", o.keySprint.isDown());
		pending.add("in", in);
		pending.addProperty("yaw", p.getYRot()); pending.addProperty("pitch", p.getXRot());
		JsonObject at = new JsonObject(); // атрибуты игрока: скорость (зелья), крадучись (проворство), в воде (подводная ходьба), полёт
		at.addProperty("speed", p.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.MOVEMENT_SPEED));
		at.addProperty("sneak", p.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.SNEAKING_SPEED));
		at.addProperty("water", p.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.WATER_MOVEMENT_EFFICIENCY));
		at.addProperty("fly", p.getAbilities().getFlyingSpeed()); at.addProperty("mayfly", p.getAbilities().mayfly);
		pending.add("attr", at); pending.addProperty("paused", mc.isPaused()); // пауза (меню в одиночной игре) — игрок стоит pending.addProperty("using", p.isUsingItem()); // ест, лук, щит — шаг ×0.2
		pending.addProperty("food", p.getFoodData().getFoodLevel()); pending.addProperty("hurt", p.hurtTime); // голод (≤ 6 — бежать нельзя), урон (сервер сам меняет скорость)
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
		if (ticks.size() % 10 == 0) snap(mc, 10, -4, 6); // ушёл дальше — снимаем и там
		else if (ticks.size() % 2 == 0) snap(mc, 5, -2, 4); // рядом — чаще: поставил/сломал блок — видно сразу
		if (ticks.size() >= 20 * 60 * 5) stop(mc); // не больше 5 минут
	}

	private void begin(Minecraft mc) {
		var p = mc.player; var lv = mc.level;
		ox = (int) Math.floor(p.getX()); oy = (int) Math.floor(p.getY()) - 8; oz = (int) Math.floor(p.getZ());
		root = new JsonObject(); ticks = new JsonArray();
		root.addProperty("minecraft", net.minecraft.SharedConstants.getCurrentVersion().name());
		JsonArray origin = new JsonArray(); origin.add(ox); origin.add(oy); origin.add(oz); root.add("origin", origin);
		idx = new HashMap<>(); pal = new JsonArray(); cells = new HashMap<>(); seen = new HashMap<>(); changes = new JsonArray();
		snap(mc, 32, -6, 24);
		rec = true; say(mc, "запись движения… (F8 — стоп)");
	}

	private void stop(Minecraft mc) {
		rec = false;
		try {
			JsonArray cs = new JsonArray(); for (int[] c : cells.values()) { JsonArray a = new JsonArray(); for (int v : c) a.add(v); cs.add(a); }
			root.add("palette", pal); root.add("cells", cs); root.add("changes", changes);
			root.add("ticks", ticks);
			Path dir = FabricLoader.getInstance().getGameDir().resolve("mf-gamedump"); Files.createDirectories(dir);
			Path f = dir.resolve("moves-" + System.currentTimeMillis() + ".json");
			Files.writeString(f, new Gson().toJson(root));
			say(mc, "записано " + ticks.size() + " тиков → " + f.getFileName());
		} catch (Throwable e) { say(mc, "ошибка записи: " + e); }
	}
}
