package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.serialization.JsonOps;
import it.unimi.dsi.fastutil.shorts.ShortList;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Holder;
import net.minecraft.core.SectionPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtOps;
import net.minecraft.nbt.Tag;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.GenerationChunkHolder;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.WorldGenRegion;
import net.minecraft.util.RandomSource;
import net.minecraft.util.StaticCache2D;
import net.minecraft.world.Container;
import net.minecraft.world.SimpleContainer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.LevelHeightAccessor;
import net.minecraft.world.level.NoiseColumn;
import net.minecraft.world.level.biome.Biomes;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.LiquidBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.ChunkAccess;
import net.minecraft.world.level.chunk.ProtoChunk;
import net.minecraft.world.level.chunk.UpgradeData;
import net.minecraft.world.level.chunk.status.ChunkPyramid;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.levelgen.FlatLevelSource;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.level.levelgen.LegacyRandomSource;
import net.minecraft.world.level.levelgen.RandomState;
import net.minecraft.world.level.levelgen.densityfunction.SamplerContext;
import net.minecraft.world.level.levelgen.WorldgenRandom;
import net.minecraft.world.level.levelgen.XoroshiroRandomSource;
import net.minecraft.world.level.levelgen.flat.FlatLevelGeneratorSettings;
import net.minecraft.world.level.levelgen.structure.BoundingBox;
import net.minecraft.world.level.levelgen.structure.Structure;
import net.minecraft.world.level.levelgen.structure.StructurePiece;
import net.minecraft.world.level.levelgen.structure.StructureStart;
import net.minecraft.world.level.levelgen.structure.pieces.StructurePieceSerializationContext;
import net.minecraft.world.level.storage.loot.LootParams;
import net.minecraft.world.level.storage.loot.LootTable;
import net.minecraft.world.level.storage.loot.parameters.LootContextParamSets;
import net.minecraft.world.level.storage.loot.parameters.LootContextParams;
import net.minecraft.world.phys.Vec3;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.stream.Stream;
import java.util.zip.CRC32;

// Структуры (docs/structures.md): постройку собирает и ставит сама игра — тем же путём, что при создании мира: Structure.generate, потом
// по чанкам StructureStart.placeInChunk в WorldGenRegion со случайным этого чанка. Земля — своя (слои из сцены, ступеньки — по желанию),
// чанки — заготовки (ProtoChunk) в памяти, мир сервера не трогаем. Число мира — из server.properties (level-seed).
// Сцена (tests/structures/*.json): {"structure", "chunk": [x, z], "ground": [["блок", толщина], …] от дна мира вверх, "steps": [a, b], "nether": true — мир Незера, "biome": биом}.
// Запись: список частей (до и после постановки), контрольная сумма каждого слоя 16×16×1 (что изменилось против земли) и счёт блоков, данные
// блоков (таблица и число сундука, вещи после открытия), мобы. Самих блоков в записи нет: это почти файл игры, а репозиторий открытый.
public class StructuresDump implements ModInitializer {
	@Override
	public void onInitialize() {
		String in = System.getenv("MF_GAMEDUMP_STRUCTURES"), out = System.getenv("MF_GAMEDUMP_STRUCTURES_OUT");
		if (in == null || in.isEmpty() || out == null) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			try { dump(server, Path.of(in), Path.of(out)); } catch (Throwable e) { e.printStackTrace(); }
			server.halt(false);
		});
	}

	private static void write(Path f, JsonElement j) throws Exception { Files.writeString(f, new GsonBuilder().disableHtmlEscaping().create().toJson(j) + "\n", StandardCharsets.UTF_8); }

	static void dump(MinecraftServer server, Path in, Path out) throws Exception {
		ServerLevel level = server.overworld();
		Files.createDirectories(out);
		write(out.resolve("_random.json"), randoms(level));
		write(out.resolve("_order.json"), order(level));
		try { write(out.resolve("_cellar.json"), cellar(server, level)); } catch (Throwable e) { System.out.println("MF-GameDump: подвал — ошибка " + e); e.printStackTrace(); }
		List<Path> files;
		try (Stream<Path> s = Files.list(in)) { files = s.filter(p -> p.toString().endsWith(".json")).sorted().toList(); }
		for (Path f : files) {
			String name = f.getFileName().toString();
			try {
				write(out.resolve(name), run(server, JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject()));
				System.out.println("MF-GameDump: структура " + name);
			} catch (Throwable e) { System.out.println("MF-GameDump: структура " + name + " — ошибка " + e); e.printStackTrace(); }
		}
	}

	/** подвал иглу в живом мире: что с профессией жителя. Как есть — и с открытой клеткой без зомби. Запись: [тик, профессия, уровень, опыт, сделок], когда поменялось */
	private static JsonObject cellar(MinecraftServer server, ServerLevel level) {
		var rules = level.getGameRules(); rules.set(net.minecraft.world.level.gamerules.GameRules.ADVANCE_TIME, false, server); rules.set(net.minecraft.world.level.gamerules.GameRules.SPAWN_MOBS, false, server);
		for (int cx = -2; cx <= 2; cx++) for (int cz = -2; cz <= 2; cz++) level.setChunkForced(cx, cz, true);
		boolean ready = false; // хватает середины: подвал весь в ней
		for (int i = 0; i < 6000 && !ready; i++) { tick(server, level); ready = level.shouldTickBlocksAt(ChunkPos.pack(0, 0)) && level.areEntitiesActuallyLoadedAndTicking(new ChunkPos(0, 0)); }
		JsonObject o = new JsonObject(); o.addProperty("ready", ready); BlockPos at = new BlockPos(0, 200, 0);
		var t = server.getStructureTemplateManager().getOrCreate(Identifier.withDefaultNamespace("igloo/bottom")); var box = new BoundingBox(0, 200, 0, t.getSize().getX() - 1, 199 + t.getSize().getY(), t.getSize().getZ() - 1);
		for (boolean open : new boolean[]{ false, true }) {
			for (var e : level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, net.minecraft.world.phys.AABB.of(box).inflate(40))) e.discard();
			for (BlockPos p : BlockPos.betweenClosed(-3, 197, -3, 9, 208, 11)) level.setBlock(p, Blocks.STONE.defaultBlockState(), 2);
			tick(server, level);
			t.placeInWorld(level, at, at, new net.minecraft.world.level.levelgen.structure.templatesystem.StructurePlaceSettings().addProcessor(net.minecraft.world.level.levelgen.structure.templatesystem.BlockIgnoreProcessor.STRUCTURE_BLOCK), RandomSource.create(1L), 2);
			if (open) { for (BlockPos p : BlockPos.betweenClosed(0, 200, 0, box.maxX(), box.maxY(), box.maxZ())) if (level.getBlockState(p).is(Blocks.IRON_BARS)) level.setBlock(p, Blocks.AIR.defaultBlockState(), 3);
				for (var z : level.getEntitiesOfClass(net.minecraft.world.entity.monster.zombie.ZombieVillager.class, net.minecraft.world.phys.AABB.of(box))) z.discard(); }
			JsonArray log = new JsonArray(); String last = "";
			for (int i = 0; i <= 1200; i++) {
				if (i > 0) tick(server, level); var l = level.getEntitiesOfClass(net.minecraft.world.entity.npc.villager.Villager.class, net.minecraft.world.phys.AABB.of(box)); if (l.isEmpty()) { log.add("нет жителя, тик " + i); break; }
				var v = l.get(0); CompoundTag n = new CompoundTag(); try (var rep = new net.minecraft.util.ProblemReporter.ScopedCollector(org.slf4j.LoggerFactory.getLogger("mf"))) { var w = net.minecraft.world.level.storage.TagValueOutput.createWithContext(rep, level.registryAccess()); v.saveWithoutId(w); n = w.buildResult(); }
				JsonArray q = new JsonArray(); q.add(v.getVillagerData().profession().unwrapKey().get().identifier().getPath()); q.add(v.getVillagerData().level()); q.add(v.getVillagerXp()); q.add(n.getCompoundOrEmpty("Offers").getListOrEmpty("Recipes").size());
				if (q.toString().equals(last)) continue; last = q.toString(); JsonArray r = new JsonArray(); r.add(i); r.addAll(q); log.add(r);
			}
			o.add(open ? "open" : "closed", log);
		}
		return o;
	}
	private static void tick(MinecraftServer server, ServerLevel level) {
		level.resetEmptyTime(); level.tick(() -> true); while (level.getChunkSource().pollTask()) { }
		if (!level.areEntitiesActuallyLoadedAndTicking(new ChunkPos(0, 0))) { long until = System.nanoTime() + 10_000_000L; server.managedBlock(() -> System.nanoTime() > until); }
	}

	/** место структуры в очереди своего шага — от него случайное чанка (ChunkGenerator.applyBiomeDecoration) */
	private static JsonObject order(ServerLevel level) {
		JsonObject o = new JsonObject(); Map<Integer, Integer> n = new HashMap<>(); var reg = level.registryAccess().lookupOrThrow(Registries.STRUCTURE);
		reg.stream().forEach(s -> { int st = s.step().ordinal(), i = n.merge(st, 1, Integer::sum) - 1; JsonArray a = new JsonArray(); a.add(st); a.add(i); o.add(String.valueOf(reg.getKey(s)), a); });
		return o;
	}

	/** случайные числа игры — для сверки своих генераторов: подряд int(10), int(16), float, double, long, bool, gauss */
	private static JsonArray draws(RandomSource r) {
		JsonArray a = new JsonArray();
		for (int i = 0; i < 3; i++) { a.add(r.nextInt(10)); a.add(r.nextInt(16)); a.add(String.valueOf(r.nextFloat())); a.add(String.valueOf(r.nextDouble())); a.add(String.valueOf(r.nextLong())); a.add(r.nextBoolean()); a.add(String.valueOf(r.nextGaussian())); }
		return a;
	}
	private static JsonObject randoms(ServerLevel level) {
		JsonObject o = new JsonObject(); long seed = level.getSeed(); o.addProperty("seed", String.valueOf(seed));
		o.add("legacy", draws(new LegacyRandomSource(seed)));
		o.add("legacyAt", draws(new LegacyRandomSource(seed).forkPositional().at(-7, 70, 123)));
		o.add("xoroshiro", draws(new XoroshiroRandomSource(seed)));
		o.add("xoroshiroAt", draws(new XoroshiroRandomSource(seed).forkPositional().at(-7, 70, 123)));
		WorldgenRandom w = new WorldgenRandom(new LegacyRandomSource(0L)); w.setLargeFeatureSeed(seed, -5, 9); o.add("start", draws(w)); // сборка структуры
		w.setLargeFeatureWithSalt(seed, -5, 9, 14357620); o.add("salt", draws(w));
		WorldgenRandom x = new WorldgenRandom(new XoroshiroRandomSource(1L)); long d = x.setDecorationSeed(seed, -80, 144); x.setFeatureSeed(d, 3, 4); o.add("chunk", draws(x)); // постановка в чанке
		o.add("region", draws(level.getChunkSource().randomState().getOrCreateRandomFactory(Identifier.withDefaultNamespace("worldgen_region_random")).at(-80, 0, 144)));
		return o;
	}

	// ─── земля ───
	/** слои от дна; steps [a, b] — ступеньки: столбик выше на (⌊x/a⌋ + ⌊z/b⌋) mod 4 — добавка к первому слою */
	private static class Ground extends FlatLevelSource {
		final List<BlockState> col = new ArrayList<>(); final int first, sx, sz; final boolean nether;
		Ground(FlatLevelGeneratorSettings s, JsonObject sc) throws Exception {
			super(s); nether = sc.has("nether");
			for (JsonElement e : sc.getAsJsonArray("ground")) { JsonArray l = e.getAsJsonArray(); BlockState b = BlockStateParser.parseForBlock(BuiltInRegistries.BLOCK, l.get(0).getAsString(), false).blockState(); for (int i = 0; i < l.get(1).getAsInt(); i++) col.add(b); }
			first = sc.getAsJsonArray("ground").get(0).getAsJsonArray().get(1).getAsInt();
			JsonArray st = sc.getAsJsonArray("steps"); sx = st == null ? 0 : st.get(0).getAsInt(); sz = st == null ? 0 : st.get(1).getAsInt();
		}
		int up(int x, int z) { return sx == 0 ? 0 : Math.floorMod(Math.floorDiv(x, sx) + Math.floorDiv(z, sz), 4); }
		BlockState at(int x, int i, int z) { int u = up(x, z); if (i >= first) i = Math.max(first - 1, i - u); return i < 0 || i >= col.size() ? Blocks.AIR.defaultBlockState() : col.get(i); }
		int size(int x, int z) { return col.size() + up(x, z); }
		@Override public int getBaseHeight(int x, int z, Heightmap.Types type, LevelHeightAccessor h, RandomState r) {
			for (int i = size(x, z) - 1; i >= 0; i--) if (type.isOpaque().test(at(x, i, z))) return h.getMinY() + i + 1;
			return h.getMinY();
		}
		@Override public NoiseColumn getBaseColumn(int x, int z, LevelHeightAccessor h, RandomState r) {
			BlockState[] c = new BlockState[size(x, z)]; for (int i = 0; i < c.length; i++) c[i] = at(x, i, z);
			return new NoiseColumn(h.getMinY(), c);
		}
		@Override public int getSeaLevel() { return nether ? 32 : 63; }
		// высоты генератора Незера: от 0 до 127 — от них случайная высота окаменелости; обычный мир — от −64: шахта, крепость
		@Override public int getMinY() { return nether ? 0 : -64; }
		@Override public int getGenDepth() { return nether ? 128 : super.getGenDepth(); }
	}

	/** держатель готовой заготовки чанка — WorldGenRegion берёт чанки через него */
	private static class Ready extends GenerationChunkHolder {
		final ChunkAccess chunk;
		Ready(ChunkAccess c) { super(c.getPos()); chunk = c; }
		@Override public ChunkAccess getChunkIfPresentUnchecked(ChunkStatus s) { return chunk; }
		@Override protected void addSaveDependency(java.util.concurrent.CompletableFuture<?> f) { }
		@Override public int getTicketLevel() { return 0; }
		@Override public int getQueueLevel() { return 0; }
	}

	private static JsonElement json(Tag t) { return NbtOps.INSTANCE.convertTo(JsonOps.INSTANCE, t); }
	private static JsonArray pieces(StructureStart start, StructurePieceSerializationContext ctx) { JsonArray a = new JsonArray(); for (StructurePiece p : start.getPieces()) a.add(json(p.createTag(ctx))); return a; }
	/** состояние строкой, свойства по алфавиту — так же считает и MF-Blocks */
	private static String str(BlockState s) {
		String t = BlockStateParser.serialize(s); int i = t.indexOf('['); if (i < 0) return t;
		String[] p = t.substring(i + 1, t.length() - 1).split(","); Arrays.sort(p); return t.substring(0, i) + "[" + String.join(",", p) + "]";
	}
	private static JsonArray items(Container c, net.minecraft.core.HolderLookup.Provider reg) {
		JsonArray a = new JsonArray(); var ops = reg.createSerializationContext(JsonOps.INSTANCE);
		for (int i = 0; i < c.getContainerSize(); i++) { ItemStack s = c.getItem(i); if (s.isEmpty()) continue; JsonObject o = new JsonObject(); o.addProperty("slot", i); o.add("item", ItemStack.CODEC.encodeStart(ops, s).getOrThrow()); a.add(o); }
		return a;
	}

	/** exploration_map → карта номер 0, как будто клад нашёлся */
	private static void found(JsonElement e) {
		if (e.isJsonArray()) for (JsonElement x : e.getAsJsonArray()) found(x);
		if (!e.isJsonObject()) return;
		JsonObject o = e.getAsJsonObject();
		if (o.has("type") && o.get("type").isJsonPrimitive() && o.get("type").getAsString().endsWith("exploration_map")) { for (String k : List.copyOf(o.keySet())) o.remove(k); o.addProperty("type", "minecraft:set_components"); JsonObject c = new JsonObject(); c.addProperty("minecraft:map_id", 0); o.add("components", c); }
		else for (String k : o.keySet()) found(o.get(k));
	}

	private static JsonObject run(MinecraftServer server, JsonObject sc) throws Exception {
		ServerLevel level = sc.has("nether") ? server.getLevel(net.minecraft.world.level.Level.NETHER) : server.overworld();
		var access = level.registryAccess(); var reg = access.lookupOrThrow(Registries.STRUCTURE);
		Holder.Reference<Structure> holder = reg.getOrThrow(ResourceKey.create(Registries.STRUCTURE, Identifier.parse(sc.get("structure").getAsString())));
		Structure structure = holder.value();
		Ground ground = new Ground(new FlatLevelGeneratorSettings(Optional.empty(), access.lookupOrThrow(Registries.BIOME).getOrThrow(sc.has("biome") ? ResourceKey.create(Registries.BIOME, Identifier.parse(sc.get("biome").getAsString())) : Biomes.PLAINS), List.of()), sc);
		ChunkPos at = new ChunkPos(sc.getAsJsonArray("chunk").get(0).getAsInt(), sc.getAsJsonArray("chunk").get(1).getAsInt());
		RandomState rs = level.getChunkSource().randomState();
		StructureStart start = structure.generate(holder, level.dimension(), access, ground, ground.getBiomeSource(), rs.createClimateSampler(SamplerContext.EMPTY_UNCACHED), rs,
			server.getStructureTemplateManager(), level.getSeed(), at, 0, level, b -> true);
		JsonObject r = new JsonObject(); r.addProperty("seed", String.valueOf(level.getSeed()));
		int step = structure.step().ordinal(), index = 0;
		for (Structure s : (Iterable<Structure>) reg.stream()::iterator) { if (s == structure) break; if (s.step().ordinal() == step) index++; }
		r.addProperty("step", step); r.addProperty("index", index); r.addProperty("valid", start.isValid());
		if (!start.isValid()) return r;
		var ctx = StructurePieceSerializationContext.fromLevel(level);
		r.add("pieces", pieces(start, ctx));

		// чанки вокруг: сама постройка с запасом (руины и порталы вылезают за коробку)
		BoundingBox box = start.getBoundingBox(); int pad = 3;
		int x0 = SectionPos.blockToSectionCoord(box.minX()) - pad, x1 = SectionPos.blockToSectionCoord(box.maxX()) + pad, z0 = SectionPos.blockToSectionCoord(box.minZ()) - pad, z1 = SectionPos.blockToSectionCoord(box.maxZ()) + pad;
		Map<Long, ProtoChunk> chunks = new HashMap<>(); BlockPos.MutableBlockPos p = new BlockPos.MutableBlockPos(); int min = level.getMinY();
		for (int cx = x0; cx <= x1; cx++) for (int cz = z0; cz <= z1; cz++) {
			ProtoChunk c = new ProtoChunk(new ChunkPos(cx, cz), UpgradeData.EMPTY, level, level.palettedContainerFactory(), null);
			c.setPersistedStatus(ChunkStatus.BIOMES); // карты высот «_WG» считаются по земле и потом не меняются
			for (int x = 0; x < 16; x++) for (int z = 0; z < 16; z++) { int bx = cx * 16 + x, bz = cz * 16 + z; for (int i = 0, n = ground.size(bx, bz); i < n; i++) c.setBlockState(p.set(bx, min + i, bz), ground.at(bx, i, bz), 0); }
			c.setPersistedStatus(ChunkStatus.TERRAIN);
			chunks.put(c.getPos().pack(), c);
		}
		var featureStep = ChunkPyramid.GENERATION_PYRAMID.getStepTo(ChunkStatus.FEATURES);
		java.util.function.Function<ChunkPos, WorldGenRegion> region = c -> new WorldGenRegion(level, StaticCache2D.<GenerationChunkHolder>create(c.x(), c.z(), featureStep.directDependencies().size() - 1, (x, z) -> {
			ProtoChunk q = chunks.get(ChunkPos.pack(x, z)); return new Ready(q != null ? q : new ProtoChunk(new ChunkPos(x, z), UpgradeData.EMPTY, level, level.palettedContainerFactory(), null)); }), featureStep, chunks.get(c.pack()));
		List<ChunkPos> order = ChunkPos.rangeClosed(new ChunkPos(x0 + 1, z0 + 1), new ChunkPos(x1 - 1, z1 - 1)).toList(); // сначала x, потом z
		for (ChunkPos c : order) {
			WorldGenRegion g = region.apply(c); WorldgenRandom random = new WorldgenRandom(new XoroshiroRandomSource(0L));
			long d = random.setDecorationSeed(level.getSeed(), c.getMinBlockX(), c.getMinBlockZ()); random.setFeatureSeed(d, index, step);
			BoundingBox area = new BoundingBox(c.getMinBlockX(), level.getMinY() + 1, c.getMinBlockZ(), c.getMaxBlockX(), level.getMaxY(), c.getMaxBlockZ()); // getWritableArea
			start.placeInChunk(g, level.structureManager().forWorldGenRegion(g), ground, random, area, c);
			chunks.get(c.pack()).setPersistedStatus(ChunkStatus.FEATURES);
		}
		r.add("placed", pieces(start, ctx));
		// чанк готов — отмеченные блоки подстраиваются под соседей (LevelChunk.postProcessGeneration)
		for (ChunkPos c : order) {
			WorldGenRegion g = region.apply(c); ProtoChunk q = chunks.get(c.pack()); ShortList[] marks = q.getPostProcessing();
			for (int i = 0; i < marks.length; i++) if (marks[i] != null) for (short s : marks[i].toShortArray()) {
				BlockPos bp = ProtoChunk.unpackOffsetCoordinates(s, q.getSectionYFromSectionIndex(i), c); BlockState st = g.getBlockState(bp); if (st.getBlock() instanceof LiquidBlock) continue;
				BlockState ns = Block.updateFromNeighbourShapes(st, g, bp); if (ns != st) g.setBlock(bp, ns, 276);
			}
		}

		// ─── что вышло ───
		TreeMap<String, Integer> count = new TreeMap<>(); JsonObject layers = new JsonObject(); JsonArray data = new JsonArray(), mobs = new JsonArray(); int total = 0;
		for (ChunkPos c : ChunkPos.rangeClosed(new ChunkPos(x0, z0), new ChunkPos(x1, z1)).toList()) {
			ProtoChunk q = chunks.get(c.pack()); JsonObject l = new JsonObject(); WorldGenRegion g = null;
			for (int y = min; y <= level.getMaxY(); y++) {
				CRC32 crc = new CRC32(); int n = 0;
				for (int z = c.getMinBlockZ(); z <= c.getMaxBlockZ(); z++) for (int x = c.getMinBlockX(); x <= c.getMaxBlockX(); x++) {
					BlockState st = q.getBlockState(p.set(x, y, z)); if (st == ground.at(x, y - min, z)) continue;
					String s = str(st); n++; count.merge(s, 1, Integer::sum); crc.update((x + "," + y + "," + z + "," + s + ";").getBytes(StandardCharsets.UTF_8));
				}
				if (n > 0) { JsonArray a = new JsonArray(); a.add(n); a.add(crc.getValue()); l.add(String.valueOf(y), a); total += n; }
			}
			if (l.size() > 0) layers.add(c.x() + "," + c.z(), l);
			for (BlockPos bp : BlockPos.betweenClosed(c.getMinBlockX(), min, c.getMinBlockZ(), c.getMaxBlockX(), level.getMaxY(), c.getMaxBlockZ())) {
				if (!q.getBlockState(bp).hasBlockEntity()) continue; if (g == null) g = x0 < c.x() && c.x() < x1 && z0 < c.z() && c.z() < z1 ? region.apply(c) : null; if (g == null) continue;
				BlockEntity be = g.getBlockEntity(bp); if (be == null) continue;
				CompoundTag t = be.saveWithoutMetadata(access); JsonObject o = new JsonObject(); JsonArray pos = new JsonArray(); pos.add(bp.getX()); pos.add(bp.getY()); pos.add(bp.getZ()); o.add("pos", pos);
				o.addProperty("id", String.valueOf(BuiltInRegistries.BLOCK_ENTITY_TYPE.getKey(be.getType())));
				String lt = t.getStringOr("LootTable", "");
				if (!lt.isEmpty()) { // сундук: вещи — как при первом открытии (RandomizableContainer.unpackLootTable без игрока)
					long ls = t.getLongOr("LootTableSeed", 0L); o.addProperty("table", lt); o.addProperty("lootSeed", String.valueOf(ls));
					LootTable table = server.reloadableRegistries().getLootTable(ResourceKey.create(Registries.LOOT_TABLE, Identifier.parse(lt)));
					SimpleContainer sim = new SimpleContainer(be instanceof Container k ? k.getContainerSize() : 27);
					table.fill(sim, new LootParams.Builder(level).withParameter(LootContextParams.ORIGIN, Vec3.atCenterOf(bp)).create(LootContextParamSets.CHEST), ls);
					o.add("items", items(sim, access));
					// карта сокровищ: клада в этом мире нет, поэтому второй раз — с готовой картой вместо поиска: какие вещи и в каких слотах
					var ops = access.createSerializationContext(JsonOps.INSTANCE); String tj = LootTable.DIRECT_CODEC.encodeStart(ops, table).getOrThrow().toString();
					if (tj.contains("exploration_map")) {
						JsonObject tm = JsonParser.parseString(tj).getAsJsonObject(); found(tm); SimpleContainer with = new SimpleContainer(sim.getContainerSize());
						LootTable.DIRECT_CODEC.parse(ops, tm).getOrThrow().fill(with, new LootParams.Builder(level).withParameter(LootContextParams.ORIGIN, Vec3.atCenterOf(bp)).create(LootContextParamSets.CHEST), ls);
						o.add("withMap", items(with, access));
					}
				} else if (be instanceof Container k) o.add("items", items(k, access));
				if (be instanceof net.minecraft.world.level.block.entity.SpawnerBlockEntity) o.addProperty("spawn", t.getCompoundOrEmpty("SpawnData").getCompoundOrEmpty("entity").getStringOr("id", ""));
				data.add(o);
			}
			for (CompoundTag e : q.getEntities()) { JsonObject o = new JsonObject(); for (String k : new String[]{ "id", "Pos", "Rotation", "PersistenceRequired", "VillagerData", "Age", "IsBaby", "Item", "Facing" }) if (e.contains(k)) o.add(k, json(e.get(k)));
				String lt = e.getStringOr("LootTable", ""); if (!lt.isEmpty()) { long ls = e.getLongOr("LootTableSeed", 0L); SimpleContainer sim = new SimpleContainer(27); // вагонетка с сундуком
					server.reloadableRegistries().getLootTable(ResourceKey.create(Registries.LOOT_TABLE, Identifier.parse(lt))).fill(sim, new LootParams.Builder(level).withParameter(LootContextParams.ORIGIN, Vec3.ZERO).create(LootContextParamSets.CHEST), ls);
					o.addProperty("table", lt); o.addProperty("lootSeed", String.valueOf(ls)); o.add("items", items(sim, access)); }
				mobs.add(o); }
		}
		r.addProperty("total", total); JsonObject cn = new JsonObject(); count.forEach(cn::addProperty); r.add("count", cn); r.add("layers", layers); r.add("data", data); r.add("mobs", mobs);
		return r;
	}
}
