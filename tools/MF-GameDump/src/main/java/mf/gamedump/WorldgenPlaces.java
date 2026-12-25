package mf.gamedump;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.core.BlockPos;
import net.minecraft.core.SectionPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.GenerationChunkHolder;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.WorldGenRegion;
import net.minecraft.util.StaticCache2D;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.ProtoChunk;
import net.minecraft.world.level.chunk.UpgradeData;
import net.minecraft.world.level.chunk.status.ChunkPyramid;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.levelgen.RandomState;
import net.minecraft.world.level.levelgen.WorldgenRandom;
import net.minecraft.world.level.levelgen.XoroshiroRandomSource;
import net.minecraft.world.level.levelgen.structure.BoundingBox;
import net.minecraft.world.level.levelgen.structure.Structure;
import net.minecraft.world.level.levelgen.structure.StructurePiece;
import net.minecraft.world.level.levelgen.structure.StructureStart;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.CRC32;

// Постройки на своих местах (docs/worldgen.md, раздел 11): выбирает и собирает сама игра (ChunkGenerator.createStructures), мир сервера не трогаем.
// Сцена {"only": "places", "seeds": ["число мира", …], "radius": чанков, "build": ["структура", …]}.
// Запись: seeds → [структура, чанк x, z, коробка, частей, сумма коробок частей]; builds — ближняя постройка каждого вида из build, поставленная на настоящую
// голую землю (под аванпостом и деревней она подогнана — тогда ground: сумма каждых 16 слоёв земли по чанкам, до постройки); "far": [["структура", чанк x, z], …] — поставить именно эти; "brief" — одна сумма на чанк вместо послойных. Земля —
// голая (биомы, поверхность, туннели; без руд и прочих украшений), чанк за чанком — сначала x, потом z. Самих блоков в записи нет, только суммы.
class WorldgenPlaces {
	private static JsonArray list(int... v) { JsonArray a = new JsonArray(); for (int q : v) a.add(q); return a; }
	private static JsonArray box(BoundingBox b) { return list(b.minX(), b.minY(), b.minZ(), b.maxX(), b.maxY(), b.maxZ()); }
	private static long sum(StructureStart s) { CRC32 c = new CRC32(); for (StructurePiece p : s.getPieces()) c.update((box(p.getBoundingBox()) + ";").getBytes(StandardCharsets.UTF_8)); return c.getValue(); }
	private static ProtoChunk empty(ServerLevel level, ChunkPos p) { return new ProtoChunk(p, UpgradeData.EMPTY, level, level.palettedContainerFactory(), null); }

	static JsonObject run(ServerLevel level, JsonObject sc) throws Exception {
		var gen = level.getChunkSource().getGenerator(); var access = level.registryAccess(); var reg = access.lookupOrThrow(Registries.STRUCTURE); var sets = access.lookupOrThrow(Registries.STRUCTURE_SET); var templates = level.getServer().getStructureTemplateManager();
		var settings = ((net.minecraft.world.level.levelgen.NoiseBasedChunkGenerator) gen).generatorSettings().value(); JsonObject out = new JsonObject(), seeds = new JsonObject(); int r = sc.get("radius").getAsInt(); Map<String, StructureStart> near = new HashMap<>();
		for (JsonElement e : sc.getAsJsonArray("seeds")) { long seed = Long.parseLong(e.getAsString()); RandomState rs = RandomState.create(access.lookupOrThrow(Registries.NOISE), seed, settings); var state = gen.createState(sets, rs, seed); state.ensureStructuresGenerated(); JsonArray a = new JsonArray();
			for (int x = -r; x <= r; x++) for (int z = -r; z <= r; z++) { boolean any = false; for (var s : state.possibleStructureSets()) if (s.value().placement().isStructureChunk(state, x, z)) { any = true; break; } if (!any) continue;
				ProtoChunk c = empty(level, new ChunkPos(x, z)); gen.createStructures(access, state, level.structureManager(), c, templates, level.dimension()); TreeMap<String, StructureStart> got = new TreeMap<>(); c.getAllStarts().forEach((s, st) -> { if (st.isValid()) got.put(reg.getKey(s).getPath(), st); });
				for (var g : got.entrySet()) { StructureStart s = g.getValue(); JsonArray v = new JsonArray(); v.add(g.getKey()); v.add(x); v.add(z); v.add(box(s.getBoundingBox())); v.add(s.getPieces().size()); v.add(sum(s)); a.add(v);
					if (seed == level.getSeed()) near.merge(g.getKey(), s, (p, q) -> far(p) <= far(q) ? p : q); } }
			seeds.add(e.getAsString(), a); System.out.println("ПОСТРОЙКИ " + seed + ": " + a.size()); }
		out.add("seeds", seeds); JsonArray builds = new JsonArray(); WorldgenReal land = new WorldgenReal(level, true);
		for (JsonElement e : sc.getAsJsonArray("build")) { StructureStart s = near.get(e.getAsString()); if (s == null) { System.out.println("ПОСТРОЙКИ: рядом нет " + e.getAsString()); continue; } builds.add(build(level, land, e.getAsString(), s, false)); System.out.println("ПОСТРОЙКИ: поставлено " + e.getAsString()); }
		if (sc.has("far")) { RandomState rs = level.getChunkSource().randomState(); var state = gen.createState(sets, rs, level.getSeed()); state.ensureStructuresGenerated();
			for (JsonElement e : sc.getAsJsonArray("far")) { JsonArray q = e.getAsJsonArray(); String name = q.get(0).getAsString(); ProtoChunk c = empty(level, new ChunkPos(q.get(1).getAsInt(), q.get(2).getAsInt())); gen.createStructures(access, state, level.structureManager(), c, templates, level.dimension());
				StructureStart s = null; for (var g : c.getAllStarts().entrySet()) if (g.getValue().isValid() && reg.getKey(g.getKey()).getPath().equals(name)) s = g.getValue(); if (s == null) { System.out.println("ПОСТРОЙКИ: здесь нет " + q); continue; } builds.add(build(level, land, name, s, sc.has("brief"))); System.out.println("ПОСТРОЙКИ: поставлено " + q); } }
		out.addProperty("seed", String.valueOf(level.getSeed())); out.add("builds", builds); return out;
	}
	private static long far(StructureStart s) { long x = s.getChunkPos().x(), z = s.getChunkPos().z(); return x * x + z * z; }

	private static JsonObject build(ServerLevel level, WorldgenReal land, String name, StructureStart start, boolean brief) throws Exception {
		var reg = level.registryAccess().lookupOrThrow(Registries.STRUCTURE); Structure structure = start.getStructure(); int step = structure.step().ordinal(), index = 0; for (Structure s : (Iterable<Structure>) reg.stream()::iterator) { if (s == structure) break; if (s.step().ordinal() == step) index++; }
		BoundingBox b = start.getBoundingBox(); int x0 = SectionPos.blockToSectionCoord(b.minX()), x1 = SectionPos.blockToSectionCoord(b.maxX()), z0 = SectionPos.blockToSectionCoord(b.minZ()), z1 = SectionPos.blockToSectionCoord(b.maxZ()), min = level.getMinY(), max = level.getMaxY();
		land.fit = structure.terrainAdaptation() == net.minecraft.world.level.levelgen.structure.TerrainAdjustment.NONE ? null : start;
		Map<Long, ProtoChunk> chunks = new HashMap<>(); Map<Long, BlockState[]> was = new HashMap<>(); for (int x = x0 - 2; x <= x1 + 2; x++) for (int z = z0 - 2; z <= z1 + 2; z++) { ProtoChunk c = land.terrain(new ChunkPos(x, z), null); chunks.put(c.getPos().pack(), c); was.put(c.getPos().pack(), WorldgenDump.blocks(c, min, max)); }
		var fs = ChunkPyramid.GENERATION_PYRAMID.getStepTo(ChunkStatus.FEATURES); java.util.function.Function<ChunkPos, WorldGenRegion> region = c -> new WorldGenRegion(level, StaticCache2D.<GenerationChunkHolder>create(c.x(), c.z(), fs.directDependencies().size() - 1, (x, z) -> { ProtoChunk q = chunks.get(ChunkPos.pack(x, z)); return new WorldgenDump.Ready(q != null ? q : empty(level, new ChunkPos(x, z))); }), fs, chunks.get(c.pack()));
		List<ChunkPos> order = new ArrayList<>(); for (int z = z0; z <= z1; z++) for (int x = x0; x <= x1; x++) order.add(new ChunkPos(x, z));
		JsonObject o = new JsonObject(); o.addProperty("kind", name); o.add("chunk", list(start.getChunkPos().x(), start.getChunkPos().z()));
		if (land.fit != null) { JsonObject ground = new JsonObject(); for (ProtoChunk c : chunks.values()) { JsonArray v = new JsonArray(); BlockState[] a = was.get(c.getPos().pack()); int part = brief ? a.length : 4096; for (int s = 0; s < a.length; s += part) { CRC32 crc = new CRC32(); for (int i = 0; i < part; i++) crc.update((WorldgenDump.str(a[s + i]) + ";").getBytes(StandardCharsets.UTF_8)); v.add(crc.getValue()); } ground.add(c.getPos().x() + "," + c.getPos().z(), v); } o.add("ground", ground); }
		for (ChunkPos c : order) { WorldGenRegion g = region.apply(c); WorldgenRandom random = new WorldgenRandom(new XoroshiroRandomSource(0L)); long d = random.setDecorationSeed(level.getSeed(), c.getMinBlockX(), c.getMinBlockZ()); random.setFeatureSeed(d, index, step);
			start.placeInChunk(g, level.structureManager().forWorldGenRegion(g), level.getChunkSource().getGenerator(), random, new BoundingBox(c.getMinBlockX(), min + 1, c.getMinBlockZ(), c.getMaxBlockX(), max, c.getMaxBlockZ()), c); }
		o.add("box", box(start.getBoundingBox())); JsonObject layers = new JsonObject(); JsonArray data = new JsonArray(), mobs = new JsonArray(); TreeMap<String, Integer> count = new TreeMap<>();
		for (ProtoChunk c : chunks.values()) { BlockState[] a = was.get(c.getPos().pack()), n = WorldgenDump.blocks(c, min, max); JsonObject l = new JsonObject(); boolean edge = c.getPos().x() < x0 - 1 || c.getPos().x() > x1 + 1 || c.getPos().z() < z0 - 1 || c.getPos().z() > z1 + 1;
			for (int y = 0; y <= max - min; y++) { CRC32 crc = new CRC32(); int k = 0; for (int i = 0; i < 256; i++) if (a[y * 256 + i] != n[y * 256 + i]) { k++; String t = WorldgenDump.str(n[y * 256 + i]); count.merge(t, 1, Integer::sum); crc.update((i + "," + t + ";").getBytes(StandardCharsets.UTF_8)); } if (k > 0) { JsonArray v = new JsonArray(); v.add(k); v.add(crc.getValue()); l.add(String.valueOf(min + y), v); } }
			if (brief && l.size() > 0) { CRC32 crc = new CRC32(); int k = 0; for (int i = 0; i < n.length; i++) if (a[i] != n[i]) { k++; crc.update((i + "," + WorldgenDump.str(n[i]) + ";").getBytes(StandardCharsets.UTF_8)); } l = new JsonObject(); JsonArray v = new JsonArray(); v.add(k); v.add(crc.getValue()); l.add("all", v); }
			if (l.size() > 0) layers.add(c.getPos().x() + "," + c.getPos().z(), l); if (edge) continue; WorldGenRegion g = region.apply(c.getPos());
			for (int i = 0; i < n.length; i++) { if (a[i] == n[i] || !n[i].hasBlockEntity()) continue; BlockPos p = new BlockPos(c.getPos().getMinBlockX() + (i & 15), min + i / 256, c.getPos().getMinBlockZ() + (i / 16 & 15)); BlockEntity be = g.getBlockEntity(p); if (be == null) continue; CompoundTag t = be.saveWithoutMetadata(level.registryAccess());
				JsonArray v = new JsonArray(); v.add(p.getX() + "," + p.getY() + "," + p.getZ()); v.add(BuiltInRegistries.BLOCK_ENTITY_TYPE.getKey(be.getType()).getPath()); v.add(t.getStringOr("LootTable", "")); v.add(String.valueOf(t.getLongOr("LootTableSeed", 0L))); data.add(v); }
			for (CompoundTag t : c.getEntities()) { JsonArray v = new JsonArray(); v.add(t.getStringOr("id", "")); var q = t.getListOrEmpty("Pos"); for (int i = 0; i < 3; i++) v.add(q.getDoubleOr(i, 0)); v.add(t.getStringOr("LootTable", "")); v.add(String.valueOf(t.getLongOr("LootTableSeed", 0L))); mobs.add(v); } }
		JsonObject cn = new JsonObject(); count.forEach(cn::addProperty); o.add("count", cn); o.add("layers", layers); o.add("data", data); o.add("mobs", mobs); return o;
	}
}
