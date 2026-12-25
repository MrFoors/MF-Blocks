package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.boss.enderdragon.EndCrystal;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.dimension.end.EnderDragonFight;
import net.minecraft.world.phys.AABB;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.CRC32;

// Главный остров Края: Край сервера создаёт сама игра (чанки −11…11), здесь — только контрольные суммы слоёв 16×16×1 (блоков в записи нет:
// репозиторий открытый), кристаллы, место портала выхода, врата. Сверяет tests/end.test.ts → data/game/<версия>/structures/_end.json
public class EndDump implements ModInitializer {
	@Override
	public void onInitialize() {
		String out = System.getenv("MF_GAMEDUMP_STRUCTURES_OUT"); if (System.getenv("MF_GAMEDUMP_STRUCTURES") == null || out == null) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			try { Files.createDirectories(Path.of(out)); Files.writeString(Path.of(out, "_end.json"), new GsonBuilder().disableHtmlEscaping().create().toJson(dump(server)) + "\n", StandardCharsets.UTF_8); System.out.println("MF-GameDump: остров Края"); }
			catch (Throwable e) { System.out.println("MF-GameDump: остров Края — ошибка " + e); e.printStackTrace(); }
		});
	}

	private static Object get(Object o, String name) throws Exception { var f = o.getClass().getDeclaredField(name); f.setAccessible(true); return f.get(o); }
	private static void call(Object o, String name, Class<?>[] types, Object... args) throws Exception { var m = o.getClass().getDeclaredMethod(name, types); m.setAccessible(true); m.invoke(o, args); }

	/** слои чанка, где есть блоки: [y, сумма]; сумма — CRC32 строки состояний через «;» (z, потом x; воздух — пусто) */
	private static JsonArray layers(ServerLevel level, int cx, int cz) {
		LevelChunk c = level.getChunk(cx, cz); JsonArray a = new JsonArray(); BlockPos.MutableBlockPos p = new BlockPos.MutableBlockPos();
		for (int y = level.getMinY(); y <= level.getMaxY(); y++) {
			StringBuilder s = new StringBuilder(); boolean any = false;
			for (int z = 0; z < 16; z++) for (int x = 0; x < 16; x++) { BlockState b = c.getBlockState(p.set(cx * 16 + x, y, cz * 16 + z)); if (!b.isAir()) { any = true; s.append(BlockStateParser.serialize(b)); } s.append(';'); }
			if (!any) continue; CRC32 crc = new CRC32(); crc.update(s.toString().getBytes(StandardCharsets.UTF_8)); JsonArray l = new JsonArray(); l.add(y); l.add(crc.getValue()); a.add(l);
		}
		return a;
	}
	private static JsonObject area(ServerLevel level, int x0, int z0, int x1, int z1) { JsonObject o = new JsonObject(); for (int x = x0; x <= x1; x++) for (int z = z0; z <= z1; z++) { JsonArray l = layers(level, x, z); if (!l.isEmpty()) o.add(x + "," + z, l); } return o; }
	private static JsonArray at(double... v) { JsonArray a = new JsonArray(); for (double d : v) a.add(d); return a; }

	static JsonObject dump(MinecraftServer server) throws Exception {
		ServerLevel end = server.getLevel(Level.END); JsonObject o = new JsonObject(); o.addProperty("seed", String.valueOf(end.getSeed()));
		for (int x = -11; x <= 11; x++) for (int z = -11; z <= 11; z++) end.getChunk(x, z);
		o.add("island", area(end, -11, -11, 11, 11));
		JsonArray spikes = new JsonArray(); for (var s : net.minecraft.world.level.levelgen.feature.EndSpikeFeature.getSpikesForLevel(end)) spikes.add(at(s.getCenterX(), s.getCenterZ(), s.getRadius(), s.getHeight(), s.isGuarded() ? 1 : 0)); o.add("spikes", spikes);
		JsonArray gems = new JsonArray(); for (var g : end.getEntitiesOfClass(EndCrystal.class, new AABB(-64, 0, -64, 64, 256, 64))) gems.add(at(g.getX(), g.getY(), g.getZ())); o.add("gems", gems);
		EnderDragonFight fight = end.getDragonFight(); if (fight == null) return o;
		JsonArray gates = new JsonArray(); for (Object g : (java.util.List<?>) get(fight, "gateways")) gates.add((Integer) g); o.add("gateways", gates);
		call(fight, "spawnExitPortal", new Class<?>[]{boolean.class}, false); BlockPos p = (BlockPos) get(fight, "exitPortalLocation"); o.add("portal", at(p.getX(), p.getY(), p.getZ())); o.add("closed", area(end, -1, -1, 0, 0));
		call(fight, "spawnExitPortal", new Class<?>[]{boolean.class}, true); o.add("open", area(end, -1, -1, 0, 0));
		call(fight, "spawnNewGateway", new Class<?>[]{}); JsonObject gate = new JsonObject(); // врата: какие чанки сменились
		for (int x = -7; x <= 6; x++) for (int z = -7; z <= 6; z++) { JsonArray l = layers(end, x, z); var was = o.getAsJsonObject("island").get(x + "," + z); if (!l.equals(was) && !(x >= -1 && x <= 0 && z >= -1 && z <= 0)) gate.add(x + "," + z, l); }
		o.add("gate", gate);
		return o;
	}
}
