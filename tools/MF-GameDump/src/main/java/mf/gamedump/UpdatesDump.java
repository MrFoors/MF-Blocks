package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.SlabBlock;
import net.minecraft.world.level.block.state.BlockState;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.function.Consumer;

// Порядок оповещений в игре на простых схемах (Э3, docs/core-plan.md) — тест ядра MF-Blocks сверяет с ним свой Level.
// Каждый сценарий: место O = (0, 200, 0) в воздухе плоского мира, подготовка без оповещений, потом одно действие —
// и запись всех вызовов «сосед сменился» (n: клетка от O, блок-источник) и «форма соседа» (s: клетка от O, сторона).
// Те же сценарии — в tests/level.test.ts. Запуск: переменная MF_GAMEDUMP_UPDATES=путь к файлу (вместе с MF_GAMEDUMP_STATES).
public class UpdatesDump {
	public static volatile boolean on;
	private static JsonArray log;
	private static BlockPos origin;
	static final int QUIET = 816; // подготовка: без соседей, без форм, без onPlace (Block.UPDATE_SKIP_ALL_SIDEEFFECTS)

	public static void neighbor(BlockPos pos, Block src) {
		JsonArray e = rel("n", pos); e.add(BuiltInRegistries.BLOCK.getKey(src).getPath()); log.add(e);
	}
	public static void shape(BlockPos pos, Direction dir) {
		JsonArray e = rel("s", pos); e.add(dir.getName()); log.add(e);
	}
	private static JsonArray rel(String k, BlockPos p) {
		JsonArray e = new JsonArray(); e.add(k); e.add(p.getX() - origin.getX()); e.add(p.getY() - origin.getY()); e.add(p.getZ() - origin.getZ()); return e;
	}

	static void dump(MinecraftServer server, Path out) throws Exception {
		ServerLevel level = server.overworld();
		BlockPos o = origin = new BlockPos(0, 200, 0);
		level.getChunk(0, 0); level.getChunk(-1, -1); level.getChunk(-1, 0); level.getChunk(0, -1);
		BlockState stone = Blocks.STONE.defaultBlockState(), air = Blocks.AIR.defaultBlockState();
		JsonObject root = new JsonObject();
		run(level, root, "place", null, l -> l.setBlock(o, stone, 3));
		run(level, root, "remove", l -> l.setBlock(o, stone, QUIET), l -> l.setBlock(o, air, 3));
		run(level, root, "clients", null, l -> l.setBlock(o, stone, 2));
		run(level, root, "known", null, l -> l.setBlock(o, stone, 18));
		run(level, root, "limit0", null, l -> l.setBlock(o, stone, 3, 0));
		run(level, root, "stack", l -> l.setBlock(o.above(), stone, QUIET), l -> l.setBlock(o, Blocks.GLASS.defaultBlockState(), 3));
		run(level, root, "destroy_waterlogged", l -> l.setBlock(o, Blocks.OAK_SLAB.defaultBlockState().setValue(SlabBlock.WATERLOGGED, true), QUIET),
			l -> l.destroyBlock(o, false));
		run(level, root, "fill", null, l -> server.getCommands().performPrefixedCommand(server.createCommandSourceStack().withSuppressedOutput(), "fill 0 200 0 1 200 1 minecraft:stone"));
		run(level, root, "fill_strict", null, l -> server.getCommands().performPrefixedCommand(server.createCommandSourceStack().withSuppressedOutput(), "fill 0 200 0 1 200 0 minecraft:stone strict"));
		Files.writeString(out, new GsonBuilder().disableHtmlEscaping().create().toJson(root), StandardCharsets.UTF_8);
	}

	private static void run(ServerLevel level, JsonObject root, String name, Consumer<ServerLevel> setup, Consumer<ServerLevel> act) {
		for (BlockPos p : BlockPos.betweenClosed(origin.offset(-3, -3, -3), origin.offset(3, 3, 3))) level.setBlock(p, Blocks.AIR.defaultBlockState(), QUIET);
		if (setup != null) setup.accept(level);
		log = new JsonArray(); on = true;
		try { act.accept(level); } finally { on = false; }
		root.add(name, log);
	}
}
