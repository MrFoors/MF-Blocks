package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.core.registries.Registries;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.attribute.EnvironmentAttribute;
import net.minecraft.world.attribute.EnvironmentAttributes;
import net.minecraft.world.clock.WorldClocks;
import org.joml.Vector3fc;
import org.joml.Vector4fc;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

// Сутки: часы мира ставим на каждый тик, а игра сама говорит, где солнце, какого цвета небо и темно ли (EnvironmentAttributeSystem).
// Сверяет tests/day.test.ts → data/game/<версия>/day.json: rows — раз в 50 тиков, без осадков и с ними; turns — тик, где сменился ответ «да/нет»
public class DayDump implements ModInitializer {
	@Override
	public void onInitialize() {
		String out = System.getenv("MF_GAMEDUMP_STRUCTURES_OUT"); if (System.getenv("MF_GAMEDUMP_STRUCTURES") == null || out == null) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			try { Files.writeString(Path.of(out).getParent().resolve("day.json"), new GsonBuilder().create().toJson(dump(server)) + "\n", StandardCharsets.UTF_8); System.out.println("MF-GameDump: сутки"); }
			catch (Throwable e) { System.out.println("MF-GameDump: сутки — ошибка " + e); e.printStackTrace(); }
		});
	}

	private static void put(JsonArray a, Object v) {
		if (v instanceof Vector3fc c) { a.add(c.x()); a.add(c.y()); a.add(c.z()); }
		else if (v instanceof Vector4fc c) { a.add(c.x()); a.add(c.y()); a.add(c.z()); a.add(c.w()); }
		else if (v instanceof Number n) a.add(n); else if (v instanceof Boolean b) a.add(b ? 1 : 0); else a.add(String.valueOf(v));
	}

	static JsonObject dump(MinecraftServer server) {
		ServerLevel level = server.overworld(); var clock = server.registryAccess().lookupOrThrow(Registries.WORLD_CLOCK).getOrThrow(WorldClocks.OVERWORLD); var env = level.environmentAttributes();
		EnvironmentAttribute<?>[] seen = { EnvironmentAttributes.SUN_ANGLE, EnvironmentAttributes.MOON_ANGLE, EnvironmentAttributes.STAR_ANGLE, EnvironmentAttributes.STAR_BRIGHTNESS, EnvironmentAttributes.SKY_COLOR,
			EnvironmentAttributes.FOG_COLOR, EnvironmentAttributes.CLOUD_COLOR, EnvironmentAttributes.SUNRISE_SUNSET_COLOR, EnvironmentAttributes.SKY_LIGHT_LEVEL };
		JsonObject o = new JsonObject(); long was = server.clockManager().getInstance(clock).totalTicks();
		for (int rain = 0; rain <= 1; rain++) {
			level.setRainLevel(rain); JsonArray rows = new JsonArray();
			for (int t = 0; t < 24000; t += 50) { server.clockManager().setTotalTicks(clock, t); JsonArray r = new JsonArray(); r.add(t); for (var a : seen) put(r, env.getDimensionValue(a)); rows.add(r); }
			o.add(rain == 0 ? "clear" : "rain", rows);
			JsonArray turns = new JsonArray(); String last = "";
			for (int t = 0; t < 24000; t++) { server.clockManager().setTotalTicks(clock, t); level.updateSkyBrightness();
				String now = level.getSkyDarken() + " " + level.isDarkOutside() + " " + env.getDimensionValue(EnvironmentAttributes.MONSTERS_BURN) + " " + env.getDimensionValue(EnvironmentAttributes.BEES_STAY_IN_HIVE) + " " + env.getDimensionValue(EnvironmentAttributes.CREAKING_ACTIVE) + " " + env.getDimensionValue(EnvironmentAttributes.TURTLE_EGG_HATCH_CHANCE);
				if (!now.equals(last)) { JsonArray r = new JsonArray(); r.add(t); r.add(now); turns.add(r); last = now; } }
			o.add(rain == 0 ? "turns" : "turnsRain", turns);
		}
		level.setRainLevel(0); JsonArray moon = new JsonArray(); for (int d = 0; d < 9; d++) { server.clockManager().setTotalTicks(clock, d * 24000L + 18000); put(moon, env.getDimensionValue(EnvironmentAttributes.MOON_PHASE)); } o.add("moon", moon);
		JsonArray jumps = new JsonArray(); for (var m : java.util.List.of(net.minecraft.world.clock.ClockTimeMarkers.DAY, net.minecraft.world.clock.ClockTimeMarkers.NOON, net.minecraft.world.clock.ClockTimeMarkers.NIGHT, net.minecraft.world.clock.ClockTimeMarkers.MIDNIGHT))
			for (long from : new long[]{ 500, 13000, 30000 }) { server.clockManager().setTotalTicks(clock, from); server.clockManager().moveToTimeMarker(clock, m); JsonArray r = new JsonArray(); r.add(from); r.add(m.identifier().getPath()); r.add(server.clockManager().getInstance(clock).totalTicks()); jumps.add(r); }
		o.add("jumps", jumps); server.clockManager().setTotalTicks(clock, was); level.updateSkyBrightness(); return o;
	}
}
