package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Holder;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.GenerationChunkHolder;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.WorldGenRegion;
import net.minecraft.util.StaticCache2D;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.biome.BiomeManager;
import net.minecraft.world.level.biome.FeatureSorter;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.CarvingMask;
import net.minecraft.world.level.chunk.ChunkAccess;
import net.minecraft.world.level.chunk.ChunkGenerator;
import net.minecraft.world.level.chunk.ProtoChunk;
import net.minecraft.world.level.chunk.UpgradeData;
import net.minecraft.world.level.chunk.status.ChunkPyramid;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.levelgen.LegacyRandomSource;
import net.minecraft.world.level.levelgen.WorldGenerationContext;
import net.minecraft.world.level.levelgen.WorldgenRandom;
import net.minecraft.world.level.levelgen.XoroshiroRandomSource;
import net.minecraft.world.level.levelgen.carver.WorldCarver;
import net.minecraft.world.level.levelgen.feature.AbstractOreFeature;
import net.minecraft.world.level.levelgen.feature.GeodeFeature;
import net.minecraft.world.level.levelgen.feature.MonsterRoomFeature;
import net.minecraft.world.level.levelgen.placement.FeaturePlacer;
import net.minecraft.world.level.levelgen.placement.PlacedFeature;
import net.minecraft.world.level.material.Fluid;
import net.minecraft.world.level.storage.loot.LootParams;
import net.minecraft.world.level.storage.loot.parameters.LootContextParamSets;
import net.minecraft.world.level.storage.loot.parameters.LootContextParams;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.ticks.ProtoChunkTicks;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Supplier;
import java.util.stream.Stream;
import java.util.zip.CRC32;

// Генерация мира, украшения под землёй (docs/worldgen.md, шаг Б): что и куда ставит сама игра при том же числе мира.
// Земля — своя, слоями: самих блоков мира в записи нет, репозиторий открытый. Сцена (tests/worldgen/*.json): {"chunks": [[x, z], …] — какие чанки украсить,
// "ground": [["блок", толщина], …] от дна −64, "steps": [a, b] — ступеньки, "burrows": [a, b, w] — ходы вдоль z: пусто, где x mod a < w и y mod b < w,
// "biomes": […] — биомы кубиками 12×16×12, "only": вид украшений: ore, geode, room, under — эти три вместе, plants — поверхность без деревьев, trees — деревья, woods — деревья и растения вместе}.
// "from" и чанки растений — подальше от начала мира: там сервер уже осветил настоящие чанки, а грибам свет важен; "also" — ещё чанки, кроме найденных.
// Ставится тем же путём, что в ChunkGenerator.applyBiomeDecoration: своё случайное у каждой штуки, номер — из общего списка всех биомов.
// "only": "carve" — туннели и каньоны: карта вырезанного у каждого чанка, как в NoiseBasedChunkGenerator.generateCarvers, но без применения к земле
// (земля не нужна); сумма каждого вырезателя отдельно и всех вместе по слоям.
// "dim": "the_nether" или "the_end" — другое измерение, только вместе с "want" (настоящие чанки) или "places". Порядок их штук — _features.nether.json, _features.end.json.
// "only": "gates" — двадцать врат главного острова Края: куда ведут и где ставят игрока.
// Запись: сколько клеток поменяла каждая штука и их сумма, счёт блоков, сумма каждого изменённого слоя 16×16. _features.json — порядок штук по шагам.
public class WorldgenDump implements ModInitializer {
	@Override
	public void onInitialize() {
		String in = System.getenv("MF_GAMEDUMP_WORLDGEN"), out = System.getenv("MF_GAMEDUMP_WORLDGEN_OUT");
		if (in == null || in.isEmpty() || out == null) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			try { dump(server, Path.of(in), Path.of(out)); } catch (Throwable e) { e.printStackTrace(); }
			server.halt(false);
		});
	}
	private static void write(Path f, JsonElement j) throws Exception { Files.writeString(f, new GsonBuilder().disableHtmlEscaping().create().toJson(j) + "\n", StandardCharsets.UTF_8); }
	static String str(BlockState s) {
		String t = BlockStateParser.serialize(s); int i = t.indexOf('['); if (i < 0) return t;
		String[] p = t.substring(i + 1, t.length() - 1).split(","); Arrays.sort(p); return t.substring(0, i) + "[" + String.join(",", p) + "]";
	}

	@SuppressWarnings("unchecked")
	private static List<FeatureSorter.StepFeatureData> steps(ChunkGenerator g) throws Exception {
		var f = ChunkGenerator.class.getDeclaredField("featuresPerStep"); f.setAccessible(true); return ((Supplier<List<FeatureSorter.StepFeatureData>>) f.get(g)).get();
	}

	private static JsonObject order(Registry<PlacedFeature> reg, List<FeatureSorter.StepFeatureData> steps) {
		JsonObject all = new JsonObject(); JsonArray order = new JsonArray();
		for (var s : steps) { JsonArray a = new JsonArray(); for (PlacedFeature f : s.features()) a.add(String.valueOf(reg.getKey(f))); order.add(a); }
		all.add("steps", order); return all;
	}
	static void dump(MinecraftServer server, Path in, Path out) throws Exception {
		ServerLevel level = server.overworld(); ChunkGenerator gen = level.getChunkSource().getGenerator(); var access = level.registryAccess();
		Files.createDirectories(out); Registry<PlacedFeature> reg = access.lookupOrThrow(Registries.PLACED_FEATURE); var steps = steps(gen);
		ServerLevel nether = server.getLevel(net.minecraft.world.level.Level.NETHER); ChunkGenerator netherGen = nether.getChunkSource().getGenerator(); var netherSteps = steps(netherGen);
		write(out.resolve("_features.json"), order(reg, steps)); write(out.resolve("_features.nether.json"), order(reg, netherSteps));
		ServerLevel end = server.getLevel(net.minecraft.world.level.Level.END); ChunkGenerator endGen = end.getChunkSource().getGenerator(); var endSteps = steps(endGen); write(out.resolve("_features.end.json"), order(reg, endSteps)); write(out.resolve("_climate.json"), new WorldgenReal(level, true).climate());
		List<Path> files; try (Stream<Path> s = Files.list(in)) { files = s.filter(p -> p.toString().endsWith(".json")).sorted().toList(); }
		for (Path f : files) { String name = f.getFileName().toString().replace(".json", "");
			try { JsonObject sc = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject(); String dim = sc.has("dim") ? sc.get("dim").getAsString() : ""; if (sc.has("preset") || sc.has("flat")) { ChunkGenerator g = preset(level, sc); run(level, g, reg, steps(g), sc, out, name); } else if (dim.equals("the_nether")) run(nether, netherGen, reg, netherSteps, sc, out, name); else if (dim.equals("the_end")) run(end, endGen, reg, endSteps, sc, out, name); else run(level, gen, reg, steps, sc, out, name); System.out.println("MF-GameDump: генерация " + name); }
			catch (Throwable e) { System.out.println("MF-GameDump: генерация " + name + " — ошибка " + e); e.printStackTrace(); } }
	}

	/** другой тип мира: "preset" — имя из world_preset ("biome" — какой биом у «одного биома»), "flat" — заготовка суперплоского */
	static ChunkGenerator preset(ServerLevel level, JsonObject sc) {
		var access = level.registryAccess();
		if (sc.has("flat")) return new net.minecraft.world.level.levelgen.FlatLevelSource(access.lookupOrThrow(Registries.FLAT_LEVEL_GENERATOR_PRESET).getValue(Identifier.parse(sc.get("flat").getAsString())).settings());
		ChunkGenerator g = access.lookupOrThrow(Registries.WORLD_PRESET).getValue(Identifier.parse(sc.get("preset").getAsString())).createWorldDimensions().overworld();
		return !sc.has("biome") ? g : new net.minecraft.world.level.levelgen.NoiseBasedChunkGenerator(new net.minecraft.world.level.biome.FixedBiomeSource(access.lookupOrThrow(Registries.BIOME).getOrThrow(ResourceKey.create(Registries.BIOME, Identifier.parse(sc.get("biome").getAsString())))), ((net.minecraft.world.level.levelgen.NoiseBasedChunkGenerator) g).generatorSettings());
	}
	/** шумы генератора (ChunkMap): у своего мира — его собственные */
	static net.minecraft.world.level.levelgen.RandomState randoms(ServerLevel level, ChunkGenerator g) { return g == level.getChunkSource().getGenerator() ? level.getChunkSource().randomState() : randoms(level, g, level.getSeed()); }
	static net.minecraft.world.level.levelgen.RandomState randoms(ServerLevel level, ChunkGenerator g, long seed) { var noises = level.registryAccess().lookupOrThrow(Registries.NOISE); return g instanceof net.minecraft.world.level.levelgen.NoiseBasedChunkGenerator n ? net.minecraft.world.level.levelgen.RandomState.create(noises, seed, n.generatorSettings().value()) : net.minecraft.world.level.levelgen.RandomState.create(noises, seed, false, net.minecraft.world.level.block.Blocks.STONE.defaultBlockState(), 63, net.minecraft.world.level.levelgen.NoiseRouterData.none()); }

	/** держатель готового чанка — WorldGenRegion берёт чанки через него */
	static class Ready extends GenerationChunkHolder {
		final ChunkAccess chunk;
		Ready(ChunkAccess c) { super(c.getPos()); chunk = c; }
		@Override public ChunkAccess getChunkIfPresentUnchecked(ChunkStatus s) { return chunk; }
		@Override protected void addSaveDependency(java.util.concurrent.CompletableFuture<?> f) { }
		@Override public int getTicketLevel() { return 0; }
		@Override public int getQueueLevel() { return 0; }
	}

	private static void carve(ServerLevel level, ChunkGenerator gen, JsonObject sc, Path out, String name) throws Exception {
		int min = level.getMinY(), max = level.getMaxY(); List<Holder<Biome>> biomes = new ArrayList<>(); for (JsonElement e : sc.getAsJsonArray("biomes")) biomes.add(level.registryAccess().lookupOrThrow(Registries.BIOME).getOrThrow(ResourceKey.create(Registries.BIOME, Identifier.parse(e.getAsString()))));
		WorldGenerationContext context = new WorldGenerationContext(gen, level); WorldgenRandom random = new WorldgenRandom(new LegacyRandomSource(0L)); JsonArray log = new JsonArray();
		for (JsonElement e : sc.getAsJsonArray("chunks")) { ChunkPos at = new ChunkPos(e.getAsJsonArray().get(0).getAsInt(), e.getAsJsonArray().get(1).getAsInt()); JsonObject o = new JsonObject(); o.add("chunk", e); JsonArray each = new JsonArray();
			for (int only = 0; only <= 3; only++) { CarvingMask mask = new CarvingMask(min + 1, max - 7); // 3 — все вместе
				for (int dx = -8; dx <= 8; dx++) for (int dz = -8; dz <= 8; dz++) { ChunkPos from = new ChunkPos(at.x() + dx, at.z() + dz); int i = 0;
					for (Holder<WorldCarver> h : gen.getBiomeGenerationSettings(biomes.get(Math.floorMod(from.x() + from.z(), biomes.size()))).getCarvers()) { if (only == 3 || only == i) { random.setLargeFeatureSeed(level.getSeed() + i, from.x(), from.z()); if (h.value().isStartChunk(random)) h.value().carve(context, random, at, from, mask); } i++; } }
				boolean[] cut = new boolean[(max - min + 1) * 256]; mask.visit((x, z, y0, y1) -> { for (int y = y0; y <= y1; y++) cut[(y - min) * 256 + z * 16 + x] = true; });
				CRC32 all = new CRC32(); int count = 0; JsonObject layers = new JsonObject();
				for (int y = 0; y <= max - min; y++) { CRC32 crc = new CRC32(); int n = 0; for (int k = 0; k < 256; k++) if (cut[y * 256 + k]) { n++; byte[] t = (k + ";").getBytes(StandardCharsets.UTF_8); crc.update(t); all.update((y * 256 + k + ";").getBytes(StandardCharsets.UTF_8)); } count += n; if (n > 0) { JsonArray v = new JsonArray(); v.add(n); v.add(crc.getValue()); layers.add(String.valueOf(min + y), v); } }
				if (only < 3) { JsonArray v = new JsonArray(); v.add(count); v.add(all.getValue()); each.add(v); } else { o.add("each", each); o.addProperty("count", count); o.add("layers", layers); } }
			log.add(o); }
		JsonObject r = new JsonObject(); r.addProperty("seed", String.valueOf(level.getSeed())); r.add("chunks", log); write(out.resolve(name + ".json"), r);
	}

	@SuppressWarnings("unchecked")
	private static void run(ServerLevel level, ChunkGenerator game, Registry<PlacedFeature> reg, List<FeatureSorter.StepFeatureData> steps, JsonObject sc, Path out, String name) throws Exception {
		if (sc.has("scan")) { new WorldgenReal(level, false).scan(sc.get("scan").getAsInt()); return; }
		if (sc.has("map")) { write(out.resolve(name + ".json"), new WorldgenReal(level, true, game).map(sc)); return; }
		if (sc.get("only").getAsString().equals("places")) { write(out.resolve(name + ".json"), WorldgenPlaces.run(level, game, sc)); return; }
		if (sc.get("only").getAsString().equals("gates")) { write(out.resolve(name + ".json"), WorldgenGates.run(level)); return; }
		if (sc.get("only").getAsString().equals("carve")) { carve(level, game, sc, out, name); return; }
		boolean own0 = sc.has("want"), real = own0 || sc.has("real"); WorldgenReal land = real ? new WorldgenReal(level, own0, game) : null;
		if (own0) { JsonArray found = new JsonArray(); for (JsonElement e : sc.getAsJsonArray("want")) { TreeSet<String> w = new TreeSet<>(); JsonArray a = e.getAsJsonArray(); for (int i = 1; i < a.size(); i++) w.add(a.get(i).getAsString()); JsonArray c = land.seek(w, a.get(0).getAsInt(), sc.has("from") ? sc.get("from").getAsInt() : 0); if (c != null && !found.contains(c)) found.add(c); } if (sc.has("also")) for (JsonElement e : sc.getAsJsonArray("also")) if (!found.contains(e)) found.add(e); sc.add("real", found); }
		 Map<Long, JsonObject> stages = new HashMap<>(); final ChunkGenerator gen = real ? land.gen : game; if (real) { sc.add("chunks", sc.get("real")); }
		var access = level.registryAccess(); List<int[]> list = new ArrayList<>(); int x0 = 1 << 30, x1 = -(1 << 30), z0 = x0, z1 = x1;
		for (JsonElement e : sc.getAsJsonArray("chunks")) { int[] c = { e.getAsJsonArray().get(0).getAsInt(), e.getAsJsonArray().get(1).getAsInt() }; list.add(c); x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); z0 = Math.min(z0, c[1]); z1 = Math.max(z1, c[1]); }
		x0--; z0--; x1++; z1++; int min = level.getMinY(), max = level.getMaxY();
		// ─── земля ───
		List<BlockState> col = new ArrayList<>(); int first = 0; if (!real) for (JsonElement e : sc.getAsJsonArray("ground")) { JsonArray l = e.getAsJsonArray(); BlockState b = BlockStateParser.parseForBlock(BuiltInRegistries.BLOCK, l.get(0).getAsString(), false).blockState(); for (int i = 0; i < l.get(1).getAsInt(); i++) col.add(b); if (first == 0) first = l.get(1).getAsInt(); }
		JsonArray st = sc.getAsJsonArray("steps"), bu = sc.getAsJsonArray("burrows"), bi = sc.getAsJsonArray("biomes"); int low = first; List<Holder<Biome>> biomes = new ArrayList<>(); if (!real) for (JsonElement e : bi) biomes.add(access.lookupOrThrow(Registries.BIOME).getOrThrow(ResourceKey.create(Registries.BIOME, Identifier.parse(e.getAsString()))));
		Map<Long, ProtoChunk> chunks = new LinkedHashMap<>(); Map<Long, BlockState[]> ground = new HashMap<>(); BlockPos.MutableBlockPos p = new BlockPos.MutableBlockPos();
		for (int cz = z0; cz <= z1; cz++) for (int cx = x0; cx <= x1; cx++) {
			boolean near = false, own = false; for (int[] d : list) { near |= Math.abs(d[0] - cx) < 2 && Math.abs(d[1] - cz) < 2; own |= d[0] == cx && d[1] == cz; } if (!near && (real || sc.get("only").getAsString().matches("plants|trees"))) continue; // земля — только там, где украшаем
			if (real) {
				JsonObject o = new JsonObject(); ProtoChunk c = land.terrain(new ChunkPos(cx, cz), own ? (step, q) -> o.add(step, land.sums(q)) : null); if (own) { if (land.full) o.add("biomes", land.biomes(c)); else o.add("density", land.density(c.getPos())); stages.put(c.getPos().pack(), o); } chunks.put(c.getPos().pack(), c); ground.put(c.getPos().pack(), blocks(c, min, max)); continue; }
			ProtoChunk c = new ProtoChunk(new ChunkPos(cx, cz), UpgradeData.EMPTY, level, level.palettedContainerFactory(), null);
			c.fillBiomesFromNoise((qx, qy, qz) -> biomes.get(Math.floorMod(Math.floorDiv(qx, 3) + Math.floorDiv(qy, 4) + Math.floorDiv(qz, 3), biomes.size()))); c.setPersistedStatus(ChunkStatus.BIOMES);
			for (int x = cx * 16; x < cx * 16 + 16; x++) for (int z = cz * 16; z < cz * 16 + 16; z++) { int up = st == null ? 0 : Math.floorMod(Math.floorDiv(x, st.get(0).getAsInt()) + Math.floorDiv(z, st.get(1).getAsInt()), 4);
				for (int i = 0; i < col.size() + up; i++) { int k = i < low ? i : Math.max(low - 1, i - up), y = min + i; if (bu != null && i > 0 && Math.floorMod(x, bu.get(0).getAsInt()) < bu.get(2).getAsInt() && Math.floorMod(y, bu.get(1).getAsInt()) < bu.get(2).getAsInt()) continue; c.setBlockState(p.set(x, y, z), col.get(k), 0); } }
			c.setPersistedStatus(ChunkStatus.TERRAIN); chunks.put(c.getPos().pack(), c); ground.put(c.getPos().pack(), blocks(c, min, max));
		}
		JsonObject r = new JsonObject(); r.addProperty("seed", String.valueOf(level.getSeed())); r.addProperty("zoom", String.valueOf(BiomeManager.obfuscateSeed(level.getSeed())));

		// ─── украшение ───
		var featureStep = ChunkPyramid.GENERATION_PYRAMID.getStepTo(ChunkStatus.FEATURES); JsonArray log = new JsonArray();
		for (int[] d : list) { ChunkPos at = new ChunkPos(d[0], d[1]); ProtoChunk center = chunks.get(at.pack());
			WorldGenRegion g = new WorldGenRegion(level, StaticCache2D.<GenerationChunkHolder>create(at.x(), at.z(), featureStep.directDependencies().size() - 1, (x, z) -> { ProtoChunk q = chunks.get(ChunkPos.pack(x, z)); return new Ready(q != null ? q : new ProtoChunk(new ChunkPos(x, z), UpgradeData.EMPTY, level, level.palettedContainerFactory(), null)); }), featureStep, center);
			TreeSet<String> near = new TreeSet<>(); Map<PlacedFeature, Boolean> possible = new java.util.IdentityHashMap<>();
			ChunkPos.rangeClosed(at, 1).forEach(q -> { for (var s : chunks.get(q.pack()).getSections()) s.getBiomes().getAll(b -> { near.add(b.unwrapKey().get().identifier().toString()); for (var set : gen.getBiomeGenerationSettings(b).features()) set.forEach(h -> possible.put(h.value(), true)); }); });
			WorldgenRandom random = new WorldgenRandom(new XoroshiroRandomSource(0L)); long seed = random.setDecorationSeed(level.getSeed(), at.getMinBlockX(), at.getMinBlockZ()); FeaturePlacer placer = new FeaturePlacer(g, gen);
			JsonObject o = new JsonObject(); JsonArray ca = new JsonArray(); ca.add(at.x()); ca.add(at.z()); o.add("chunk", ca); JsonArray na = new JsonArray(); near.forEach(na::add); o.add("near", na); JsonArray done = new JsonArray();
			for (int step = 0; step < steps.size(); step++) { var l = steps.get(step).features(); for (int i = 0; i < l.size(); i++) { PlacedFeature f = l.get(i); if (!possible.containsKey(f) || !mine(sc, f)) continue;
				Map<Long, BlockState[]> was = new HashMap<>(); ChunkPos.rangeClosed(at, 1).forEach(q -> was.put(q.pack(), blocks(chunks.get(q.pack()), min, max)));
				random.setFeatureSeed(seed, i, step); placer.placeWithBiomeCheck(f, random, at.getWorldPosition().atY(min)); int n = 0; CRC32 crc = new CRC32();
				for (ChunkPos q : ChunkPos.rangeClosed(at, 1).toList()) { BlockState[] a = was.get(q.pack()), b = blocks(chunks.get(q.pack()), min, max); for (int k = 0; k < a.length; k++) if (a[k] != b[k]) { n++; crc.update((q.x() + "," + q.z() + "," + k + "," + str(b[k]) + ";").getBytes(StandardCharsets.UTF_8)); } }
				JsonArray e = new JsonArray(); e.add(String.valueOf(reg.getKey(f))); e.add(step); e.add(i); e.add(n); e.add(crc.getValue()); done.add(e); } }
			if (sc.has("herds")) { // стада нового чанка: кто, где, куда смотрит; случайное — от числа мира и чанка
				gen.spawnOriginalMobs(g); JsonArray h = new JsonArray(); for (CompoundTag t : center.getEntities()) { var at0 = t.getListOrEmpty("Pos"); JsonArray e = new JsonArray(); e.add(t.getStringOr("id", "")); for (int i = 0; i < 3; i++) e.add(at0.getDoubleOr(i, 0)); e.add(t.getListOrEmpty("Rotation").getFloatOr(0, 0)); h.add(e); }
				JsonObject one = new JsonObject(); one.add("chunk", ca); one.add("herd", h); log.add(one); continue; }
			o.add("placed", done); if (real) stages.get(at.pack()).entrySet().forEach(e -> o.add(e.getKey(), e.getValue())); log.add(o); }
		r.add("chunks", log); if (sc.has("herds")) { write(out.resolve(name + ".json"), r); return; }
		JsonObject layers = new JsonObject(); TreeMap<String, Integer> count = new TreeMap<>();
		for (ProtoChunk c : chunks.values()) { BlockState[] b = blocks(c, min, max), g = ground.get(c.getPos().pack()); JsonObject a = new JsonObject();
			for (int y = 0; y <= max - min; y++) { CRC32 crc = new CRC32(); int n = 0; for (int k = y * 256; k < y * 256 + 256; k++) if (b[k] != g[k]) { n++; count.merge(str(b[k]), 1, Integer::sum); crc.update(((k & 255) + "," + str(b[k]) + ";").getBytes(StandardCharsets.UTF_8)); } if (n > 0) { JsonArray v = new JsonArray(); v.add(n); v.add(crc.getValue()); a.add(String.valueOf(min + y), v); } }
			layers.add(c.getPos().x() + "," + c.getPos().z(), a); }
		JsonObject cn = new JsonObject(); count.forEach(cn::addProperty); r.add("count", cn); r.add("layers", layers);
		// ─── сундуки, рассадники, жидкость, которая потечёт ───
		TreeMap<String, JsonObject> data = new TreeMap<>(); TreeSet<String> flow = new TreeSet<>();
		for (ProtoChunk c : chunks.values()) { for (BlockPos q : c.getBlockEntitiesPos()) { var e = c.getBlockEntity(q); if (e == null) continue; CompoundTag t = e.saveWithFullMetadata(access); JsonObject o = new JsonObject(); o.addProperty("id", t.getStringOr("id", "")); if (t.contains("LootTable")) { o.addProperty("LootTable", t.getStringOr("LootTable", "")); long ls = t.getLongOr("LootTableSeed", 0L); o.addProperty("LootTableSeed", String.valueOf(ls)); SimpleContainer sim = new SimpleContainer(27); // вещи — как при первом открытии без игрока
				level.getServer().reloadableRegistries().getLootTable(ResourceKey.create(Registries.LOOT_TABLE, Identifier.parse(t.getStringOr("LootTable", "")))).fill(sim, new LootParams.Builder(level).withParameter(LootContextParams.ORIGIN, Vec3.atCenterOf(q)).create(LootContextParamSets.CHEST), ls); o.add("items", StructuresDump.items(sim, access)); } String mob = t.getCompoundOrEmpty("SpawnData").getCompoundOrEmpty("entity").getStringOr("id", ""); if (!mob.isEmpty()) o.addProperty("mob", mob); data.put(q.getX() + "," + q.getY() + "," + q.getZ(), o); }
			for (var t : ((ProtoChunkTicks<Fluid>) c.getFluidTicks()).scheduledTicks()) flow.add(t.pos().getX() + "," + t.pos().getY() + "," + t.pos().getZ()); }
		if (!data.isEmpty()) { JsonObject d = new JsonObject(); data.forEach(d::add); r.add("data", d); }
		if (!flow.isEmpty()) { CRC32 crc = new CRC32(); flow.forEach(t -> crc.update((t + ";").getBytes(StandardCharsets.UTF_8))); JsonArray v = new JsonArray(); v.add(flow.size()); v.add(crc.getValue()); r.add("flow", v); }
		write(out.resolve(name + ".json"), r);
	}
	private static boolean mine(JsonObject sc, PlacedFeature f) { return switch (sc.get("only").getAsString()) { case "all" -> true; case "ore" -> f.feature().value() instanceof AbstractOreFeature; case "geode" -> f.feature().value() instanceof GeodeFeature; case "room" -> f.feature().value() instanceof MonsterRoomFeature;
		case "under" -> f.feature().value() instanceof AbstractOreFeature || f.feature().value() instanceof GeodeFeature || f.feature().value() instanceof MonsterRoomFeature; case "plants" -> f.getFeatures().allMatch(h -> PLANTS.contains(h.value().getClass().getSimpleName())); case "trees" -> f.getFeatures().allMatch(h -> known(h.value(), TREES)) && f.getFeatures().anyMatch(h -> TREES.contains(h.value().getClass().getSimpleName()) && !h.value().getClass().getSimpleName().contains("Selector"));
		case "woods" -> f.getFeatures().allMatch(h -> known(h.value(), TREES) || PLANTS.contains(h.value().getClass().getSimpleName())); case "deep" -> f.getFeatures().anyMatch(h -> h.value().getClass().getSimpleName().equals("SculkPatchFeature") || h.value() instanceof net.minecraft.world.level.levelgen.feature.MultifaceGrowthFeature m && m.placeBlock() == net.minecraft.world.level.block.Blocks.SCULK_VEIN);
		case "stamps" -> f.getFeatures().anyMatch(h -> h.value() instanceof net.minecraft.world.level.levelgen.feature.TemplateFeature || h.value() instanceof net.minecraft.world.level.levelgen.feature.FossilFeature || h.value() instanceof net.minecraft.world.level.levelgen.feature.RootSystemFeature r && r.treeFeature().value().getFeatures().anyMatch(q -> q.value() instanceof net.minecraft.world.level.levelgen.feature.TemplateFeature)); // из шаблонов: окаменелости, колодец, серный родник
		case "caves" -> f.getFeatures().allMatch(h -> { String n = h.value().getClass().getSimpleName(); return (CAVES.contains(n) || TREES.contains(n) || PLANTS.contains(n)) && !(h.value() instanceof net.minecraft.world.level.levelgen.feature.MultifaceGrowthFeature m && m.placeBlock() == net.minecraft.world.level.block.Blocks.SCULK_VEIN); })
			&& f.getFeatures().anyMatch(h -> CAVES.contains(h.value().getClass().getSimpleName()) || TREES.contains(h.value().getClass().getSimpleName()) && !known(h.value(), TREES)); default -> throw new IllegalArgumentException("only"); }; }
	/** остальное: пещеры с мхом и капельником, озёра, кораллы, льды, валуны, бледный сад (деревья с бледным мхом); скалка, окаменелостей и шаблонов — нет */
	private static final java.util.Set<String> CAVES = java.util.Set.of("LakeFeature", "VegetationPatchFeature", "WaterloggedVegetationPatchFeature", "RootSystemFeature", "SpeleothemFeature", "SpeleothemClusterFeature", "LargeDripstoneFeature", "MultifaceGrowthFeature",
		"OverlayFeature", "SequenceFeature", "NoOpFeature", "CoralClawFeature", "CoralTreeFeature", "BlockBlobFeature", "SpikeFeature", "BlueIceFeature", "UnderwaterMagmaFeature", "IcebergFeature");
	/** деревья, стволы, грибы, бамбук; бледный мох и сердце скрипуна — ещё нет */
	private static final java.util.Set<String> TREES = java.util.Set.of("TreeFeature", "FallenTreeFeature", "HugeBrownMushroomFeature", "HugeRedMushroomFeature", "BambooFeature", "RandomSelectorFeature", "RandomBooleanSelectorFeature", "SimpleRandomSelectorFeature", "WeightedRandomSelectorFeature", "SimpleBlockFeature");
	private static boolean known(net.minecraft.world.level.levelgen.feature.Feature f, java.util.Set<String> l) { return l.contains(f.getClass().getSimpleName()) && !(f instanceof net.minecraft.world.level.levelgen.feature.TreeFeature t && t.decorators().stream().anyMatch(d -> d.getClass().getSimpleName().matches("PaleMossDecorator|CreakingHeartDecorator"))); }
	/** поверхность без деревьев: украшение берётся, если все его части — из этих видов */
	private static final java.util.Set<String> PLANTS = java.util.Set.of("SimpleBlockFeature", "DiskFeature", "BlockColumnFeature", "VinesFeature", "SpringFeature", "SnowAndFreezeFeature", "SimpleRandomSelectorFeature", "WeightedRandomSelectorFeature");
	static BlockState[] blocks(ChunkAccess c, int min, int max) {
		BlockState[] a = new BlockState[(max - min + 1) * 256]; int i = 0;
		for (int y = min; y <= max; y++) { var s = c.getSection(c.getSectionIndex(y)); for (int z = 0; z < 16; z++) for (int x = 0; x < 16; x++) a[i++] = s.getBlockState(x, y & 15, z); }
		return a;
	}
}
