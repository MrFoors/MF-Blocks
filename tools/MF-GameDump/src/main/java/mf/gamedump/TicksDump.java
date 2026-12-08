package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.ticks.LevelChunkTicks;
import net.minecraft.world.ticks.LevelTicks;
import net.minecraft.world.ticks.ScheduledTick;
import net.minecraft.world.ticks.TickPriority;

import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

// Порядок запланированных тиков в игре (Э3, docs/core-plan.md): сценарии из tick-scenarios.json прогоняются через настоящие
// LevelTicks и LevelChunkTicks игры (тип тика — строка, мир не нужен). Запись: [время, x, y, z, тип] каждого выполненного тика.
// Те же сценарии — в tests/ticks.test.ts через ядро MF-Blocks.
public class TicksDump {
	static void dump(Path out) throws Exception {
		JsonObject sc;
		try (var in = TicksDump.class.getResourceAsStream("/mf_gamedump/tick-scenarios.json")) {
			sc = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
		}
		JsonObject root = new JsonObject();
		for (Map.Entry<String, JsonElement> e : sc.entrySet()) {
			if (!e.getValue().isJsonObject()) continue;
			root.add(e.getKey(), run(e.getValue().getAsJsonObject()));
		}
		Files.writeString(out, new GsonBuilder().disableHtmlEscaping().create().toJson(root), StandardCharsets.UTF_8);
	}

	private static long sub;
	private static JsonArray run(JsonObject s) {
		LevelTicks<String> ticks = new LevelTicks<>(pos -> true);
		for (int cx = -4; cx <= 4; cx++) for (int cz = -4; cz <= 4; cz++) ticks.addContainer(new ChunkPos(cx, cz), new LevelChunkTicks<>());
		int max = s.get("max").getAsInt(), until = s.get("until").getAsInt();
		JsonObject on = s.getAsJsonObject("on");
		Set<String> fired = new HashSet<>();
		JsonArray log = new JsonArray();
		sub = 0;
		for (JsonElement t : s.getAsJsonArray("start")) schedule(ticks, t.getAsJsonArray(), 0);
		for (long now = 1; now <= until; now++) {
			final long time = now;
			ticks.tick(now, max, (pos, type) -> {
				JsonArray r = new JsonArray(); r.add(time); r.add(pos.getX()); r.add(pos.getY()); r.add(pos.getZ()); r.add(type); log.add(r);
				String k = pos.getX() + "," + pos.getY() + "," + pos.getZ() + "," + type;
				if (on.has(k) && fired.add(k)) for (JsonElement t : on.getAsJsonArray(k)) schedule(ticks, t.getAsJsonArray(), time);
			});
		}
		return log;
	}
	private static void schedule(LevelTicks<String> ticks, JsonArray t, long now) {
		BlockPos pos = new BlockPos(t.get(0).getAsInt(), t.get(1).getAsInt(), t.get(2).getAsInt());
		String type = t.get(3).getAsString().intern(); // тип сравнивается как объект (UNIQUE_TICK_HASH) — одна строка на имя
		ticks.schedule(new ScheduledTick<>(type, pos, now + t.get(4).getAsInt(), TickPriority.byValue(t.get(5).getAsInt()), sub++));
	}
}
