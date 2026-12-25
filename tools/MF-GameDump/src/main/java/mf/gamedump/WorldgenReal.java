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
import java.util.Arrays;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Supplier;
import java.util.zip.CRC32;

// Настоящая земля: чанк строит сама игра (NoiseBasedChunkGenerator), мы лишь останавливаемся после каждого шага (docs/worldgen.md, разделы 1 и 7).
// Отличия от игры: биом везде равнина, у правила материала нет поверхности (травы, песка) и нет построек. Самих блоков в записи нет — только суммы.
// Сцена: {"real": [[x, z], …]} — запись; {"scan": r} — разведка: по строчке на чанк в журнал Actions, файла не остаётся.
class WorldgenReal {
	private final ServerLevel level; final NoiseBasedChunkGenerator gen; private final NoiseBasedChunkGenerator game; private final RandomState state; private final Holder<Biome> plains; private final BiomeManager biomes; private final int min, max;
	/** material — без жил: бедрок и сланец; veins — ещё и жилы */
	private final Object material, veins; private final Method fill, surface, carve; private final Aquifer.FluidPicker fluids;

	@SuppressWarnings("unchecked")
	WorldgenReal(ServerLevel level) throws Exception {
		this.level = level; game = (NoiseBasedChunkGenerator) level.getChunkSource().getGenerator(); state = level.getChunkSource().randomState(); plains = level.registryAccess().lookupOrThrow(Registries.BIOME).getOrThrow(Biomes.PLAINS);
		gen = new NoiseBasedChunkGenerator(new FixedBiomeSource(plains), game.generatorSettings()); biomes = new BiomeManager((x, y, z) -> plains, BiomeManager.obfuscateSeed(level.getSeed())); min = level.getMinY(); max = level.getMaxY();
		material = rule("\"minecraft:bedrock_floor\",\"minecraft:overworld/underground\""); veins = rule("\"minecraft:bedrock_floor\",\"minecraft:overworld/copper_ore_vein\",\"minecraft:overworld/iron_ore_vein\",\"minecraft:overworld/underground\"");
		fill = method("doFill"); surface = method("buildSurface"); carve = method("generateCarvers");
		var f = NoiseBasedChunkGenerator.class.getDeclaredField("globalFluidPicker"); f.setAccessible(true); fluids = ((Supplier<Aquifer.FluidPicker>) f.get(gen)).get();
	}
	private Method method(String n) { for (Method m : NoiseBasedChunkGenerator.class.getDeclaredMethods()) if (m.getName().equals(n)) { m.setAccessible(true); return m; } throw new IllegalStateException(n); }
	private Object rule(String list) { return net.minecraft.world.level.levelgen.material.rule.MaterialRule.DIRECT_CODEC.parse(level.registryAccess().createSerializationContext(JsonOps.INSTANCE), JsonParser.parseString("{\"type\":\"minecraft:sequence\",\"sequence\":[" + list + "]}")).getOrThrow(); }

	/** после шага: name — fill (А1), material (А2 без жил, на отдельном чанке), veins (А2 с жилами), carve (А3) */
	interface Stage { void after(String name, ProtoChunk c) throws Exception; }
	private ProtoChunk start(ChunkPos p) { ProtoChunk c = new ProtoChunk(p, UpgradeData.EMPTY, level, level.palettedContainerFactory(), null); c.fillBiomesFromNoise((x, y, z) -> plains); c.setPersistedStatus(ChunkStatus.BIOMES); return c; }
	private NoiseChunk noise(ProtoChunk c) { return new NoiseChunk(state, null, game.generatorSettings().value(), fluids, Blender.empty(), new DensityVolume(16, max - min + 1, 16, c.getPos().getMinBlockX(), min, c.getPos().getMinBlockZ())); }
	ProtoChunk terrain(ChunkPos p, Stage s) throws Exception {
		if (s != null) { ProtoChunk c = start(p); try (NoiseChunk n = noise(c)) { fill.invoke(gen, n, c); surface.invoke(gen, c, n, state, biomes, Set.of(plains), material); s.after("material", c); } }
		ProtoChunk c = start(p); try (NoiseChunk n = noise(c)) {
			fill.invoke(gen, n, c); if (s != null) s.after("fill", c);
			surface.invoke(gen, c, n, state, biomes, Set.of(plains), veins); if (s != null) s.after("veins", c);
			carve.invoke(gen, c, Blender.empty(), n, state, biomes, (WorldGenRegion) null, veins); if (s != null) s.after("carve", c);
		}
		c.setPersistedStatus(ChunkStatus.TERRAIN); return c;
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
