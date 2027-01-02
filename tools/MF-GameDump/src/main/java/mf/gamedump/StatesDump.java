package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.world.level.EmptyBlockGetter;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.SupportType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.VoxelShape;

import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// Выгрузка всех состояний блоков для MF-Blocks (этап Э1 плана docs/core-plan.md): то, что игра вычисляет при запуске
// и чего нет готовой таблицей в коде — номер состояния, свойства, класс блока и какие реакции он переопределяет,
// флаги (случайный тик, сигнал, компаратор, заменяемый…), формы (столкновение, опора, затенение, контур), свет, жидкость, теги.
// Запуск — сервер без экрана в GitHub Actions: переменная MF_GAMEDUMP_STATES=путь к файлу; сервер запустился — выгрузка и выход.
public class StatesDump implements ModInitializer {
	// реакции блока (BlockBehaviour / Block), которые нужны ядру: кто из блоков что переопределяет
	static final String[] HOOKS = { "onPlace", "affectNeighborsAfterRemoval", "neighborChanged", "updateShape", "updateIndirectNeighbourShapes",
		"tick", "randomTick", "canSurvive", "getSignal", "getDirectSignal", "getAnalogOutputSignal", "triggerEvent", "useWithoutItem", "useItemOn",
		"entityInside", "onProjectileHit", "attack", "onExplosionHit", "spawnAfterBreak", "stepOn", "fallOn", "updateEntityMovementAfterFallOn",
		"setPlacedBy", "playerWillDestroy", "getStateForPlacement", "isRandomlyTicking", "isSignalSource", "hasAnalogOutputSignal" };

	@Override
	public void onInitialize() {
		String out = System.getenv("MF_GAMEDUMP_STATES"), upd = System.getenv("MF_GAMEDUMP_UPDATES");
		if (out == null || out.isEmpty()) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			try { dump(Path.of(out)); System.out.println("MF-GameDump: состояния блоков → " + out); }
			catch (Throwable e) { e.printStackTrace(); }
			if (upd != null && !upd.isEmpty()) {
				try { UpdatesDump.dump(server, Path.of(upd)); System.out.println("MF-GameDump: порядок оповещений → " + upd); }
				catch (Throwable e) { e.printStackTrace(); }
			}
			String scIn = System.getenv("MF_GAMEDUMP_SCENES"), scOut = System.getenv("MF_GAMEDUMP_SCENES_OUT");
			if (scIn != null && !scIn.isEmpty() && scOut != null) {
				try { ScenesDump.dump(server, Path.of(scIn), Path.of(scOut)); }
				catch (Throwable e) { e.printStackTrace(); }
			}
			String it = System.getenv("MF_GAMEDUMP_ITEMS");
			if (it != null && !it.isEmpty()) {
				try { ItemsDump.dump(server, Path.of(it)); System.out.println("MF-GameDump: предметы → " + it); }
				catch (Throwable e) { e.printStackTrace(); }
			}
			String tk = System.getenv("MF_GAMEDUMP_TICKS");
			if (tk != null && !tk.isEmpty()) {
				try { TicksDump.dump(Path.of(tk)); System.out.println("MF-GameDump: порядок тиков → " + tk); }
				catch (Throwable e) { e.printStackTrace(); }
			}
			server.halt(false);
		});
	}

	static void dump(Path out) throws Exception {
		JsonObject root = new JsonObject();
		root.addProperty("version", FabricLoader.getInstance().getModContainer("minecraft").get().getMetadata().getVersion().getFriendlyString());
		root.addProperty("flags", "1 air, 2 randomTick, 4 signalSource, 8 analogOutput, 16 replaceable, 32 skylightDown, 64 canOcclude, "
			+ "128 collisionFull, 256 redstoneConductor, 512 blockEntity, 1024 requiresTool, 2048 ignitedByLava, 4096 solid, 8192 useShapeForLightOcclusion");
		root.addProperty("sturdy", "биты по Direction: 1 down, 2 up, 4 north, 8 south, 16 west, 32 east; sturdy — SupportType.FULL, center — CENTER, rigid — RIGID");
		root.addProperty("offset", "формы без случайного сдвига (цветы, бамбук, капельник): сдвиг зависит от места — offset: 1, у кого он есть");

		// блоки: имя, класс (с предками до Block), реакции, теги, свойства, номера состояний
		JsonArray blocks = new JsonArray();
		Map<Block, Integer> bidx = new HashMap<>();
		for (Block b : BuiltInRegistries.BLOCK) {
			JsonObject o = new JsonObject();
			o.addProperty("name", BuiltInRegistries.BLOCK.getKey(b).toString());
			JsonArray chain = new JsonArray();
			for (Class<?> c = b.getClass(); c != null && c != Object.class; c = c.getSuperclass()) { chain.add(c.getSimpleName()); if (c == Block.class) break; }
			o.add("class", chain);
			JsonObject hooks = new JsonObject();
			for (String h : HOOKS) { String who = declaredBy(b.getClass(), h); if (who != null) hooks.addProperty(h, who); }
			o.add("hooks", hooks);
			JsonArray tags = new JsonArray();
			b.builtInRegistryHolder().tags().map(t -> t.location().toString()).sorted().forEach(tags::add);
			o.add("tags", tags);
			JsonObject props = new JsonObject();
			for (Property<?> p : b.getStateDefinition().getProperties()) { JsonArray v = new JsonArray(); for (Object x : p.getPossibleValues()) v.add(name(p, x)); props.add(p.getName(), v); }
			o.add("props", props);
			o.addProperty("default", Block.BLOCK_STATE_REGISTRY.getId(b.defaultBlockState()));
			SoundType snd = b.defaultBlockState().getSoundType(); JsonArray so = new JsonArray(); // звуки: громкость, высота, сломали, шаг, поставили, бьют, упал
			so.add(snd.getVolume()); so.add(snd.getPitch());
			for (SoundEvent e : new SoundEvent[] { snd.getBreakSound(), snd.getStepSound(), snd.getPlaceSound(), snd.getHitSound(), snd.getFallSound() }) so.add(e.location().getPath());
			o.add("sound", so);
			o.addProperty("instrument", b.defaultBlockState().instrument().getSerializedName()); // чем играет нотный блок над ним (головы — под ними)
			bidx.put(b, blocks.size()); blocks.add(o);
		}
		root.add("blocks", blocks);

		// состояния — столбцами (номер = индекс): блок, свойства, флаги, свет, формы, опорные грани, жидкость, твёрдость, поршень
		int n = Block.BLOCK_STATE_REGISTRY.size();
		JsonArray sBlock = new JsonArray(), sProps = new JsonArray(), sFlags = new JsonArray(), sLight = new JsonArray(), sColl = new JsonArray(), sSupp = new JsonArray(),
			sOccl = new JsonArray(), sShape = new JsonArray(), sSturdy = new JsonArray(), sCenter = new JsonArray(), sRigid = new JsonArray(), sOffset = new JsonArray(), sFluid = new JsonArray(), sHard = new JsonArray(), sPush = new JsonArray(), sPath = new JsonArray(), sColor = new JsonArray();
		Map<String, Integer> shapeIdx = new LinkedHashMap<>(); List<JsonArray> shapes = new ArrayList<>();
		Map<String, Integer> strIdx = new LinkedHashMap<>(); JsonArray strs = new JsonArray();
		EmptyBlockGetter g = EmptyBlockGetter.INSTANCE; BlockPos o0 = BlockPos.ZERO;
		for (int id = 0; id < n; id++) {
			BlockState s = Block.BLOCK_STATE_REGISTRY.byId(id);
			if (s == null) { sBlock.add(-1); sProps.add(""); sFlags.add(0); sLight.add(0); sColl.add(0); sSupp.add(0); sOccl.add(0); sShape.add(0); sSturdy.add(0); sCenter.add(0); sRigid.add(0); sOffset.add(0); sFluid.add(0); sHard.add(0); sPush.add(0); sPath.add(0); sColor.add(0); continue; }
			sBlock.add(bidx.get(s.getBlock()));
			StringBuilder pv = new StringBuilder();
			for (Property<?> p : s.getProperties()) { if (pv.length() > 0) pv.append(','); pv.append(p.getName()).append('=').append(name(p, s.getValue(p))); }
			sProps.add(pv.toString());
			int f = 0;
			if (s.isAir()) f |= 1; if (s.isRandomlyTicking()) f |= 2; if (s.isSignalSource()) f |= 4; if (s.hasAnalogOutputSignal()) f |= 8;
			if (s.canBeReplaced()) f |= 16; if (s.propagatesSkylightDown()) f |= 32; if (s.canOcclude()) f |= 64; if (s.isCollisionShapeFullBlock(g, o0)) f |= 128;
			if (s.isRedstoneConductor(g, o0)) f |= 256; if (s.hasBlockEntity()) f |= 512; if (s.requiresCorrectToolForDrops()) f |= 1024; if (s.ignitedByLava()) f |= 2048;
			if (s.isSolid()) f |= 4096; if (s.useShapeForLightOcclusion()) f |= 8192;
			sFlags.add(f);
			sLight.add(s.getLightEmission() | s.getLightDampening() << 4);
			Vec3 off = s.hasOffsetFunction() ? s.getOffset(o0) : Vec3.ZERO; // сдвиг на месте 0,0,0 — убираем: на другом месте он другой
			sColl.add(shape(s.getCollisionShape(g, o0).move(off.reverse()), shapeIdx, shapes)); sSupp.add(shape(s.getBlockSupportShape(g, o0), shapeIdx, shapes));
			sOccl.add(shape(s.getOcclusionShape(), shapeIdx, shapes)); sShape.add(shape(s.getShape(g, o0).move(off.reverse()), shapeIdx, shapes));
			int st = 0, ce = 0, ri = 0;
			for (Direction d : Direction.values()) { int bit = 1 << d.ordinal(); if (s.isFaceSturdy(g, o0, d, SupportType.FULL)) st |= bit; if (s.isFaceSturdy(g, o0, d, SupportType.CENTER)) ce |= bit; if (s.isFaceSturdy(g, o0, d, SupportType.RIGID)) ri |= bit; }
			sSturdy.add(st); sCenter.add(ce); sRigid.add(ri); sOffset.add(s.hasOffsetFunction() ? 1 : 0);
			FluidState fl = s.getFluidState();
			sFluid.add(fl.isEmpty() ? 0 : str(BuiltInRegistries.FLUID.getKey(fl.getType()) + "/" + fl.getAmount() + (fl.isSource() ? "/source" : ""), strIdx, strs));
			sHard.add(s.getDestroySpeed(g, o0));
			sColor.add(s.getMapColor(g, o0).id); // цвет на карте (MapColor.id)
			sPath.add(pathType(s)); // вид клетки для поиска пути мобов (PathType, номер по порядку)
			sPush.add(str(s.getPistonPushReaction().name().toLowerCase(), strIdx, strs));
		}
		JsonObject st = new JsonObject();
		st.add("block", sBlock); st.add("props", sProps); st.add("flags", sFlags); st.add("light", sLight); st.add("collision", sColl); st.add("support", sSupp);
		st.add("occlusion", sOccl); st.add("shape", sShape); st.add("sturdy", sSturdy); st.add("center", sCenter); st.add("rigid", sRigid); st.add("offset", sOffset); st.add("fluid", sFluid); st.add("hardness", sHard); st.add("push", sPush); st.add("path", sPath); st.add("color", sColor);
		root.add("states", st);
		JsonArray sh = new JsonArray(); shapes.forEach(sh::add); root.add("shapes", sh);
		root.add("strings", strs);
		Files.createDirectories(out.toAbsolutePath().getParent());
		Files.writeString(out, new GsonBuilder().disableHtmlEscaping().create().toJson(root), StandardCharsets.UTF_8);
	}

	/** WalkNodeEvaluator.getPathTypeFromState: мир, где везде это состояние */
	static int pathType(BlockState s) throws Exception {
		var m = net.minecraft.world.level.pathfinder.WalkNodeEvaluator.class.getDeclaredMethod("getPathTypeFromState", net.minecraft.world.level.BlockGetter.class, BlockPos.class); m.setAccessible(true);
		return ((Enum<?>) m.invoke(null, new net.minecraft.world.level.BlockGetter() {
			public net.minecraft.world.level.block.entity.BlockEntity getBlockEntity(BlockPos p) { return null; }
			public BlockState getBlockState(BlockPos p) { return s; }
			public FluidState getFluidState(BlockPos p) { return s.getFluidState(); }
			public int getHeight() { return 384; }
			public int getMinY() { return -64; }
		}, BlockPos.ZERO)).ordinal();
	}

	@SuppressWarnings({ "unchecked", "rawtypes" })
	static String name(Property p, Object v) { return p.getName((Comparable) v); }

	// форма — список коробок [x0,y0,z0,x1,y1,z1] в долях блока; одинаковые — один раз (номер в таблице shapes)
	static int shape(VoxelShape v, Map<String, Integer> idx, List<JsonArray> list) {
		JsonArray a = new JsonArray();
		for (AABB b : v.toAabbs()) { JsonArray x = new JsonArray(); for (double d : new double[] { b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ }) x.add(Math.round(d * 1e6) / 1e6); a.add(x); }
		String k = a.toString(); Integer i = idx.get(k);
		if (i == null) { idx.put(k, i = list.size()); list.add(a); }
		return i;
	}
	static int str(String s, Map<String, Integer> idx, JsonArray list) { Integer i = idx.get(s); if (i == null) { idx.put(s, i = list.size() + 1); list.add(s); } return i; } // 0 — нет

	// кто переопределяет реакцию: ближайший класс от блока вверх, где метод объявлен; Block/BlockBehaviour — значит, никто (null)
	static String declaredBy(Class<?> c, String method) {
		for (Class<?> k = c; k != null && k != Object.class; k = k.getSuperclass()) {
			if (k.getSimpleName().equals("Block") || k.getSimpleName().equals("BlockBehaviour")) return null;
			for (Method m : k.getDeclaredMethods()) if (m.getName().equals(method)) return k.getSimpleName();
		}
		return null;
	}
}
