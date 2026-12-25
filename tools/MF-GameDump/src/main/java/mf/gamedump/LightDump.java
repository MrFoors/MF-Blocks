package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.LightLayer;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

// Свет: случайные постройки высоко в небе на стыке чанков, потом правки. После каждой ждём, пока игра досчитает, и записываем свет неба и блоков
// каждой клетки. Сверяет tests/light.test.ts → data/game/<версия>/light.json.
// Клетки — по порядку y, z, x; blocks — номера в pal (0 — воздух), light — по два знака 0…f: небо, блоки
public class LightDump implements ModInitializer {
	private static final int W = 20, H = 16, Y = 200, PAD = 18, FLAGS = Block.UPDATE_CLIENTS | Block.UPDATE_SKIP_ALL_SIDEEFFECTS;

	@Override
	public void onInitialize() {
		String out = System.getenv("MF_GAMEDUMP_LIGHT_OUT"); if (out == null) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			try { Files.writeString(Path.of(out), new GsonBuilder().create().toJson(dump(server.overworld())) + "\n", StandardCharsets.UTF_8); System.out.println("MF-GameDump: свет"); }
			catch (Throwable e) { System.out.println("MF-GameDump: свет — ошибка " + e); e.printStackTrace(); }
			server.halt(false);
		});
	}

	private static BlockPos at(int i) { return new BlockPos(i % W - W / 2, Y + 1 + i / (W * W), i / W % W - W / 2); }

	private static void settle(ServerLevel level) {
		var light = level.getChunkSource().getLightEngine();
		for (int n = 0; n < 3; n++) for (int cx = -2; cx <= 1; cx++) for (int cz = -2; cz <= 1; cz++) { var f = light.waitForPendingTasks(cx, cz); light.tryScheduleUpdate(); level.getServer().managedBlock(() -> { light.tryScheduleUpdate(); return f.isDone(); }); }
	}

	private static String light(ServerLevel level) {
		StringBuilder b = new StringBuilder();
		for (int i = 0; i < W * W * H; i++) { BlockPos p = at(i); b.append(Integer.toHexString(level.getBrightness(LightLayer.SKY, p))).append(Integer.toHexString(level.getBrightness(LightLayer.BLOCK, p))); }
		return b.toString();
	}

	static JsonObject dump(ServerLevel level) {
		for (int cx = -4; cx <= 3; cx++) for (int cz = -4; cz <= 3; cz++) level.setChunkForced(cx, cz, true);
		for (int cx = -4; cx <= 3; cx++) for (int cz = -4; cz <= 3; cz++) level.getChunk(cx, cz);
		// пол шире постройки: под нашим миром пусто, значит, и здесь снизу светить не должно
		for (int x = -W / 2 - PAD; x < W / 2 + PAD; x++) for (int z = -W / 2 - PAD; z < W / 2 + PAD; z++) level.setBlock(new BlockPos(x, Y, z), Blocks.STONE.defaultBlockState(), FLAGS);
		JsonArray out = new JsonArray();
		List<BlockState> any = new ArrayList<>(), lamps = new ArrayList<>(), shapes = new ArrayList<>(), few = List.of(Blocks.STONE.defaultBlockState(), Blocks.OAK_LEAVES.defaultBlockState(), Blocks.WATER.defaultBlockState(), Blocks.GLASS.defaultBlockState());
		for (Block b : BuiltInRegistries.BLOCK) for (BlockState s : b.getStateDefinition().getPossibleStates()) { if (s.isAir()) continue; any.add(s); if (s.getLightEmission() > 0) lamps.add(s); if (s.canOcclude() && s.useShapeForLightOcclusion()) shapes.add(s); }
		String[] names = { "все блоки", "плиты и ступеньки", "пещера" };
		for (int k = 0; k < 3; k++) {
			Random r = new Random(100 + k); int kind = k; Map<String, Integer> pal = new LinkedHashMap<>(); pal.put("", 0);
			java.util.function.Supplier<BlockState> pick = () -> {
				if (r.nextInt(kind == 2 ? 80 : 25) == 0) return lamps.get(r.nextInt(lamps.size()));
				if (kind == 0) return r.nextInt(3) == 0 ? few.get(r.nextInt(few.size())) : any.get(r.nextInt(any.size()));
				if (kind == 1) return r.nextInt(4) == 0 ? few.get(r.nextInt(few.size())) : shapes.get(r.nextInt(shapes.size()));
				return few.get(r.nextInt(3) == 0 ? 1 + r.nextInt(3) : 0);
			};
			int full = kind == 2 ? 62 : 38; // сколько процентов клеток занято
			JsonArray blocks = new JsonArray();
			for (int i = 0; i < W * W * H; i++) blocks.add(put(level, i, r.nextInt(100) < full ? pick.get() : Blocks.AIR.defaultBlockState(), pal));
			settle(level); JsonObject o = new JsonObject(); o.addProperty("name", names[k]); o.add("blocks", blocks); o.addProperty("light", light(level)); JsonArray steps = new JsonArray();
			for (int n = 0; n < 8; n++) { // правки: по одной, по десятку, по сотне клеток
				JsonArray cells = new JsonArray(); int count = n < 4 ? 1 : n < 6 ? 10 : 120;
				for (int j = 0; j < count; j++) { int i = r.nextInt(W * W * H); JsonArray c = new JsonArray(); c.add(i); c.add(put(level, i, r.nextInt(2) == 0 ? pick.get() : Blocks.AIR.defaultBlockState(), pal)); cells.add(c); }
				settle(level); JsonObject s = new JsonObject(); s.add("cells", cells); s.addProperty("light", light(level)); steps.add(s);
			}
			o.add("steps", steps); JsonArray p = new JsonArray(); pal.keySet().forEach(p::add); o.add("pal", p); out.add(o);
		}
		JsonObject o = new JsonObject(); o.addProperty("w", W); o.addProperty("h", H); o.add("scenes", out); return o;
	}

	private static int put(ServerLevel level, int i, BlockState s, Map<String, Integer> pal) {
		BlockPos p = at(i); level.setBlock(p, s, FLAGS); BlockState now = level.getBlockState(p); int n = pal.size(); // записываем то, что стоит на самом деле
		return pal.computeIfAbsent(now.isAir() ? "" : BlockStateParser.serialize(now), q -> n);
	}
}
