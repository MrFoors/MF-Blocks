package mf.gamedump;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.serialization.JsonOps;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Holder;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.Registries;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.WorldGenRegion;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.biome.BiomeManager;
import net.minecraft.world.level.biome.BiomeResolver;
import net.minecraft.world.level.biome.Climate;
import net.minecraft.world.level.biome.Biomes;
import net.minecraft.world.level.biome.FixedBiomeSource;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.ChunkAccess;
import net.minecraft.world.level.chunk.ProtoChunk;
import net.minecraft.world.level.chunk.UpgradeData;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.levelgen.Aquifer;
import net.minecraft.world.level.levelgen.densityfunction.DensityVolume;
import net.minecraft.world.level.levelgen.NoiseBasedChunkGenerator;
import net.minecraft.world.level.levelgen.NoiseChunk;
import net.minecraft.world.level.levelgen.RandomState;
import net.minecraft.world.level.levelgen.blending.Blender;

import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Supplier;
import java.util.zip.CRC32;

// Настоящая земля: чанк строит сама игра (NoiseBasedChunkGenerator), мы лишь останавливаемся после каждого шага (docs/worldgen.md, разделы 1 и 7).
// Отличия от игры: биом везде равнина, у правила материала нет поверхности (травы, песка) и нет построек. Самих блоков в записи нет — только суммы.
// "want": [[y, биом, …], …] — чанки ищет сама игра: ближний к началу мира, где на высоте y эти биомы; биомы и поверхность тогда настоящие (раздел 10).
// {"map": …} — карта биомов (map ниже); "only": "all" — все украшения подряд, как в игре.
// Сцена: {"real": [[x, z], …]} — запись; {"scan": r} — разведка: по строчке на чанк в журнал Actions, файла не остаётся.
class WorldgenReal {
	private final ServerLevel level; final NoiseBasedChunkGenerator gen; private final NoiseBasedChunkGenerator game; private final RandomState state; private final Holder<Biome> plains; private final BiomeManager biomes; private final int min, max;
	/** material — без жил: бедрок и сланец; veins — ещё и жилы */
	private final Object material, veins; private final Method fill, surface, carve; private final Aquifer.FluidPicker fluids;

	/** настоящие биомы и полное правило материала; нет — равнина и только камень */ final boolean full; private final BiomeResolver at;

	WorldgenReal(ServerLevel level, boolean full) throws Exception { this(level, full, level.getChunkSource().getGenerator()); }
	/** own — генератор другого типа мира (WorldgenDump.preset): шумы тогда свои */
	@SuppressWarnings("unchecked")
	WorldgenReal(ServerLevel level, boolean full, net.minecraft.world.level.chunk.ChunkGenerator own) throws Exception { this.full = full;
		this.level = level; game = (NoiseBasedChunkGenerator) own; state = WorldgenDump.randoms(level, own); plains = level.registryAccess().lookupOrThrow(Registries.BIOME).getOrThrow(Biomes.PLAINS);
		gen = full ? game : new NoiseBasedChunkGenerator(new FixedBiomeSource(plains), game.generatorSettings()); at = full ? game.getBiomeSource().createUncachedResolver(state) : (x, y, z) -> plains; biomes = new BiomeManager(at, BiomeManager.obfuscateSeed(level.getSeed())); min = level.getMinY(); max = level.getMaxY();
		material = rule("\"minecraft:bedrock_floor\",\"minecraft:overworld/underground\""); veins = rule("\"minecraft:bedrock_floor\",\"minecraft:overworld/copper_ore_vein\",\"minecraft:overworld/iron_ore_vein\",\"minecraft:overworld/underground\"");
		fill = method("doFill"); surface = method("buildSurface"); carve = method("generateCarvers");
		var f = NoiseBasedChunkGenerator.class.getDeclaredField("globalFluidPicker"); f.setAccessible(true); fluids = ((Supplier<Aquifer.FluidPicker>) f.get(gen)).get();
	}
	private Method method(String n) { for (Method m : NoiseBasedChunkGenerator.class.getDeclaredMethods()) if (m.getName().equals(n)) { m.setAccessible(true); return m; } throw new IllegalStateException(n); }
	private Object rule(String list) { return net.minecraft.world.level.levelgen.material.rule.MaterialRule.DIRECT_CODEC.parse(level.registryAccess().createSerializationContext(JsonOps.INSTANCE), JsonParser.parseString("{\"type\":\"minecraft:sequence\",\"sequence\":[" + list + "]}")).getOrThrow(); }

	/** после шага: name — fill (А1), material (А2 без жил, на отдельном чанке), veins (А2 с жилами), carve (А3) */
	interface Stage { void after(String name, ProtoChunk c) throws Exception; }
	private ProtoChunk start(ChunkPos p) { ProtoChunk c = new ProtoChunk(p, UpgradeData.EMPTY, level, level.palettedContainerFactory(), null); c.fillBiomesFromNoise(at); c.setPersistedStatus(ChunkStatus.BIOMES); return c; }
	/** под какую постройку подстроить землю (Beardifier) */ net.minecraft.world.level.levelgen.structure.StructureStart fit;
	private net.minecraft.world.level.levelgen.Beardifier beard(ChunkPos p) {
		if (fit == null || !fit.getBoundingBox().intersects(p.getMinBlockX(), p.getMinBlockZ(), p.getMaxBlockX(), p.getMaxBlockZ())) return null;
		return net.minecraft.world.level.levelgen.Beardifier.forStructuresInChunk(new net.minecraft.world.level.StructureManager(level, null, null) { @Override public List<net.minecraft.world.level.levelgen.structure.StructureStart> startsForStructure(int x, int z, java.util.function.Predicate<net.minecraft.world.level.levelgen.structure.Structure> m) { return m.test(fit.getStructure()) ? List.of(fit) : List.of(); } }, p);
	}
	private NoiseChunk noise(ProtoChunk c) { return new NoiseChunk(state, beard(c.getPos()), game.generatorSettings().value(), fluids, Blender.empty(), new DensityVolume(16, game.generatorSettings().value().noiseSettings().height(), 16, c.getPos().getMinBlockX(), min, c.getPos().getMinBlockZ())); }
	/** как в игре: шаги А1–А3 с биомами; список биомов — из окна 3×3 (ChunkStatusTasks) */
	private ProtoChunk land(ChunkPos p, Stage s) throws Exception {
		ProtoChunk c = start(p); Set<Holder<Biome>> near = new HashSet<>(); ChunkPos.rangeClosed(p, 1).forEach(q -> { for (var x : (q.equals(p) ? c : start(q)).getSections()) x.getBiomes().getAll(near::add); }); Object rule = game.generatorSettings().value().materialRule().value();
		try (NoiseChunk n = noise(c)) {
			fill.invoke(gen, n, c); if (s != null) s.after("fill", c); surface.invoke(gen, c, n, state, biomes, near, rule); if (s != null) s.after("surface", c);
			carve.invoke(gen, c, Blender.empty(), n, state, biomes, (WorldGenRegion) null, rule); if (s != null) s.after("carve", c);
		}
		c.setPersistedStatus(ChunkStatus.TERRAIN); return c;
	}
	ProtoChunk terrain(ChunkPos p, Stage s) throws Exception {
		if (full) return land(p, s);
		if (s != null) { ProtoChunk c = start(p); try (NoiseChunk n = noise(c)) { fill.invoke(gen, n, c); surface.invoke(gen, c, n, state, biomes, Set.of(plains), material); s.after("material", c); } }
		ProtoChunk c = start(p); try (NoiseChunk n = noise(c)) {
			fill.invoke(gen, n, c); if (s != null) s.after("fill", c);
			surface.invoke(gen, c, n, state, biomes, Set.of(plains), veins); if (s != null) s.after("veins", c);
			carve.invoke(gen, c, Blender.empty(), n, state, biomes, (WorldGenRegion) null, veins); if (s != null) s.after("carve", c);
		}
		c.setPersistedStatus(ChunkStatus.TERRAIN); return c;
	}

	/** биомы чанка: сколько клеток 4×4×4 у каждого и сумма «место,биом;», порядок y, z, x */
	JsonObject biomes(ProtoChunk c) {
		TreeMap<String, Integer> count = new TreeMap<>(); CRC32 crc = new CRC32(); int k = 0, x0 = c.getPos().getMinBlockX() >> 2, z0 = c.getPos().getMinBlockZ() >> 2;
		for (int y = min >> 2; y <= max >> 2; y++) for (int z = 0; z < 4; z++) for (int x = 0; x < 4; x++) { String t = name(c.getNoiseBiome(x0 + x, y, z0 + z)); count.merge(t, 1, Integer::sum); crc.update((k++ + "," + t + ";").getBytes(StandardCharsets.UTF_8)); }
		JsonObject o = new JsonObject(), n = new JsonObject(); count.forEach(n::addProperty); o.add("count", n); o.addProperty("sum", crc.getValue()); return o;
	}
	private static String name(Holder<Biome> b) { return b.unwrapKey().get().identifier().getPath(); }

	/** ближний к началу мира чанк с этими биомами на высоте y: спираль через 3 чанка, начиная с круга from. Один биом — занимает чанк целиком, два и больше — встречаются все */
	JsonArray seek(Set<String> want, int y, int from) {
		for (int r = from; r <= 700; r++) for (int i = -r; i <= r; i++) for (int j = -r; j <= r; j += Math.abs(i) == r ? 1 : Math.max(1, 2 * r)) { int cx = i * 3, cz = j * 3;
			if (!want.contains(name(at.getNoiseBiome(cx * 4 + 1, y >> 2, cz * 4 + 1)))) continue; Set<String> got = new HashSet<>(); for (int x = 0; x < 4; x++) for (int z = 0; z < 4; z++) got.add(name(at.getNoiseBiome(cx * 4 + x, y >> 2, cz * 4 + z)));
			if (got.equals(want)) { JsonArray a = new JsonArray(); a.add(cx); a.add(cz); return a; } }
		System.out.println("НЕ НАШЛОСЬ " + want + " на " + y); return null;
	}

	/** сверка таблицы климата: самой таблицы в записи нет, только число строк и сумма; точки по миру и поиск точки появления */
	JsonObject climate() {
		var list = net.minecraft.world.level.biome.MultiNoiseBiomeSourceParameterList.knownPresets().get(net.minecraft.world.level.biome.MultiNoiseBiomeSourceParameterList.Preset.OVERWORLD); JsonObject o = new JsonObject(); CRC32 crc = new CRC32(); List<String> names = new ArrayList<>(); JsonArray parts = new JsonArray(); int n = 0;
		for (var v : list.values()) { var p = v.getFirst(); String b = v.getSecond().identifier().getPath(); if (!names.contains(b)) names.add(b); StringBuilder t = new StringBuilder();
			for (Climate.Parameter q : new Climate.Parameter[] { p.temperature(), p.humidity(), p.continentalness(), p.erosion(), p.depth(), p.weirdness() }) t.append(q.min()).append(',').append(q.max()).append(',');
			crc.update((t.append(p.offset()).append(',').append(b).append(';')).toString().getBytes(StandardCharsets.UTF_8)); if (++n % 100 == 0) parts.add(crc.getValue()); }
		o.addProperty("rows", n); o.addProperty("sum", crc.getValue()); o.add("sums", parts); JsonArray bn = new JsonArray(); names.forEach(bn::add); o.add("biomes", bn);
		var climate = state.createClimateSampler(net.minecraft.world.level.levelgen.densityfunction.SamplerContext.EMPTY_UNCACHED); JsonArray spots = new JsonArray(); java.util.Random r = new java.util.Random(1); int tie = 0;
		for (int i = 0; i < 2000; i++) { int far = i < 1000 ? 600 : 20000, x = r.nextInt(far * 2) - far, z = r.nextInt(far * 2) - far, y = r.nextInt(96) - 16; Climate.TargetPoint t = climate.sample(x, y, z); String b = name(at.getNoiseBiome(x, y, z)); if (!b.equals(list.findValueBruteForce(t).identifier().getPath())) tie++;
			JsonArray a = new JsonArray(), v = new JsonArray(); a.add(x); a.add(y); a.add(z); for (long q : new long[] { t.temperature(), t.humidity(), t.continentalness(), t.erosion(), t.depth(), t.weirdness() }) v.add(q); a.add(v); a.add(names.indexOf(b)); spots.add(a); }
		o.addProperty("ties", tie); o.add("spots", spots); JsonArray spawn = new JsonArray(); var set = game.generatorSettings().value(); var noises = level.registryAccess().lookupOrThrow(Registries.NOISE);
		for (long seed : new long[] { level.getSeed(), 0, 1, -1, 2, 42, 12345, -987654321L, 8675309, 1L << 40, Long.MIN_VALUE, 3141592653589793L }) { RandomState s = RandomState.create(noises, seed, set); BlockPos p = net.minecraft.world.level.levelgen.NoiseSpawnFinder.findSpawnPosition(set.spawnTarget(), s.samplersWithContext(net.minecraft.world.level.levelgen.densityfunction.SamplerContext.builder().enableCaches().build())); JsonArray a = new JsonArray(); a.add(String.valueOf(seed)); a.add(p.getX()); a.add(p.getZ()); spawn.add(a); }
		o.add("spawn", spawn); return o;
	}

	/** карта биомов: "seeds" — числа мира, "heights" — на каких высотах, "map" — шаг в блоках, "half" — сколько шагов в каждую сторону от начала. Строка карты — z подряд по x, повторы сжаты: «буква» или «буква + сколько» */
	JsonObject map(JsonObject sc) {
		int step = sc.get("map").getAsInt() >> 2, half = sc.get("half").getAsInt(); List<String> names = new ArrayList<>(); JsonArray maps = new JsonArray(); var set = game.generatorSettings().value(); var noises = level.registryAccess().lookupOrThrow(Registries.NOISE);
		for (JsonElement e : sc.getAsJsonArray("seeds")) { BiomeResolver to = game.getBiomeSource().createUncachedResolver(RandomState.create(noises, Long.parseLong(e.getAsString()), set));
			for (JsonElement h : sc.getAsJsonArray("heights")) { JsonObject o = new JsonObject(); JsonArray rows = new JsonArray(); o.add("seed", e); o.add("y", h);
				for (int z = -half; z < half; z++) { StringBuilder t = new StringBuilder(); int last = -1, n = 0; for (int x = -half; x <= half; x++) { int b = -1; if (x < half) { String q = name(to.getNoiseBiome(x * step, h.getAsInt() >> 2, z * step)); b = names.indexOf(q); if (b < 0) { b = names.size(); names.add(q); } } if (b == last) { n++; continue; } if (last >= 0) { t.append((char) (last < 26 ? 'a' + last : last < 52 ? 'A' + last - 26 : 0x430 + last - 52)); if (n > 1) t.append(n); } last = b; n = 1; } rows.add(t.toString()); }
				o.add("rows", rows); maps.add(o); } }
		JsonObject r = new JsonObject(); JsonArray bn = new JsonArray(); names.forEach(bn::add); r.add("biomes", bn); r.add("map", sc.get("map")); r.add("half", sc.get("half")); r.add("maps", maps); return r;
	}

	/** суммы непустых слоёв: y → [сколько не воздуха, сумма «место,состояние;»] */
	JsonObject sums(ChunkAccess c) {
		BlockState[] b = WorldgenDump.blocks(c, min, max); TreeMap<String, Integer> count = new TreeMap<>(); JsonObject o = new JsonObject(), layers = new JsonObject();
		for (int y = 0; y <= max - min; y++) { CRC32 crc = new CRC32(); int n = 0; for (int k = 0; k < 256; k++) { BlockState s = b[y * 256 + k]; String t = WorldgenDump.str(s); if (t.equals("minecraft:air")) continue; n++; count.merge(t, 1, Integer::sum); crc.update((k + "," + t + ";").getBytes(StandardCharsets.UTF_8)); } if (n > 0) { JsonArray v = new JsonArray(); v.add(n); v.add(crc.getValue()); layers.add(String.valueOf(min + y), v); } }
		JsonObject cn = new JsonObject(); count.forEach(cn::addProperty); o.add("count", cn);
		// клетки, где жидкость потечёт, когда чанк готов (markPosForPostProcessing)
		TreeSet<String> flow = new TreeSet<>(); var lists = c.getPostProcessing(); for (int i = 0; i < lists.length; i++) if (lists[i] != null) for (short v : lists[i]) { BlockPos q = ProtoChunk.unpackOffsetCoordinates(v, c.getSectionYFromSectionIndex(i), c.getPos()); flow.add(q.getX() + "," + q.getY() + "," + q.getZ()); }
		if (!flow.isEmpty()) { CRC32 crc = new CRC32(); flow.forEach(t -> crc.update((t + ";").getBytes(StandardCharsets.UTF_8))); JsonArray v = new JsonArray(); v.add(flow.size()); v.add(crc.getValue()); o.add("flow", v); }
		o.add("layers", layers); return o;
	}
	/** числа формулы плотности в нескольких точках чанка: видно, какая часть разошлась */
	JsonObject density(ChunkPos p) {
		Registry<net.minecraft.world.level.levelgen.densityfunction.DensityFunction> reg = level.registryAccess().lookupOrThrow(Registries.DENSITY_FUNCTION); JsonObject o = new JsonObject(); JsonArray at = new JsonArray(); int[][] pts = { { 0, -60, 0 }, { 3, -37, 9 }, { 8, -12, 4 }, { 13, 5, 14 }, { 6, 30, 11 }, { 15, 58, 2 }, { 10, 90, 7 }, { 1, 150, 15 } };
		for (int[] q : pts) { JsonArray a = new JsonArray(); a.add(p.getMinBlockX() + q[0]); a.add(q[1]); a.add(p.getMinBlockZ() + q[2]); at.add(a); } o.add("at", at);
		for (var id : new TreeSet<>(reg.keySet())) { if (!id.getPath().startsWith("overworld/")) continue; JsonArray v = new JsonArray(); for (JsonElement e : at) { JsonArray a = e.getAsJsonArray(); v.add(state.sampleBlockValueUncached(reg.getValue(id), a.get(0).getAsInt(), a.get(1).getAsInt(), a.get(2).getAsInt())); } o.add(id.getPath().substring(10), v); }
		return o;
	}
	/** разведка: что под землёй в каждом чанке */
	void scan(int r) throws Exception {
		for (int x = -r; x < r; x++) for (int z = -r; z < r; z++) { int[] n = new int[8]; ChunkPos p = new ChunkPos(x, z); int[] solid = new int[2];
			terrain(p, (name, c) -> { if (name.equals("material")) return; BlockState[] b = WorldgenDump.blocks(c, min, max); int full = 0, top = 0; for (int k = 0; k < b.length; k++) { String t = WorldgenDump.str(b[k]); int y = min + k / 256; if (t.equals("minecraft:air")) { if (name.equals("fill") && y < 40) n[0]++; continue; } full++; top = Math.max(top, y); if (name.equals("fill")) { if (t.startsWith("minecraft:water") && y < 40) n[1]++; if (t.startsWith("minecraft:lava")) n[2]++; if (t.startsWith("minecraft:water") && y >= 40) n[3]++; } if (name.equals("veins")) { if (t.contains("copper")) n[4]++; if (t.contains("iron")) n[5]++; } }
				if (name.equals("veins")) solid[0] = full; if (name.equals("carve")) { solid[1] = full; n[6] = solid[0] - full; n[7] = top; } });
			System.out.println("РАЗВЕДКА " + x + " " + z + " пусто=" + n[0] + " вода=" + n[1] + " лава=" + n[2] + " море=" + n[3] + " медь=" + n[4] + " железо=" + n[5] + " вырезано=" + n[6] + " верх=" + n[7]); }
	}
}
