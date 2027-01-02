package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.structure.BoundingBox;
import net.minecraft.world.phys.AABB;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

// Записыватель сцен (Э4, docs/core-plan.md): сцена — файл tests/scenes/<имя>.json; сервер игры строит её, прогоняет тики мира
// и записывает каждую клетку сцены на каждом тике. Тест tests/scenes.test.ts прогоняет ту же сцену через ядро MF-Blocks и сравнивает.
// Сцена: ticks — сколько тиков; area — записываемая коробка [x0,y0,z0,x1,y1,z1]; setup — мир до начала, как есть, без обновлений
// ([x,y,z,состояние] или [x0,y0,z0,x1,y1,z1,состояние]); actions — [тик, "setblock", x,y,z, состояние] или
// [тик, "fill", x0,y0,z0,x1,y1,z1, состояние] — как команды /setblock и /fill перед тиком мира номер «тик»; [тик, "use", x,y,z] — нажать
// (рычаг, кнопка — как правая кнопка игрока); после состояния можно « destroy» — блок сломан; randomTickSpeed — 0 по умолчанию; drops — выпадение предметов из блоков (по умолчанию нет).
// Запись: start — непустые клетки после setup (тик 0); ticks[i] — что поменялось за тик i+1 ([x,y,z,состояние], "" — воздух);
// log[i] — что игра сделала за тик i+1 по порядку: ["tick" (тик блока) | "sched" (поставлен тик, номер внутри тика) | "ftick"/"fsched" (то же для жидкостей) | "queue" (событие
// блока поставлено) | "event" (выполнено), x,y,z, блок, тип события или номер].
public class ScenesDump {
	static final int QUIET = 816 | 2;
	/** журнал тика (ServerLevelMixin): [что, x, y, z, блок, тип события] — тики и события блоков по порядку; null — не пишем */
	public static JsonArray log;
	/** сущности, появившиеся за тик (addFreshEntity): [номер, тип, x, y, z, vx, vy, vz, что (предмет:число или блок)] — скорость случайная, ядро берёт её отсюда */
	public static JsonArray spawns;
	/** взрывы за тик (ExplosionMixin): сила лучей и порядок блоков — случайные, ядро берёт их отсюда */
	public static JsonArray booms;
	/** застрявшие в блоке сущности за тик (EntitySpaceMixin): [номер, случайное число] */
	public static JsonArray rands;
	/** урон и толчки «жертве» за сцену: [тик, что, три числа] */
	static JsonArray hurts; static int hurtTick; static net.minecraft.world.entity.npc.villager.Villager victim;
	public static void hurt(Entity e, String what, double a, double b, double c) { if (hurts == null || e != victim) return; JsonArray r = new JsonArray(); r.add(hurtTick); r.add(what); r.add(a); r.add(b); r.add(c); hurts.add(r); }
	/** ленты случайного за тик (TapeRandom): [что, x, y, z, [[вид, число]…]] — костная мука, компостер, добыча… */
	public static JsonArray tapes;
	/** мобы появляются сами (NaturalMixin): кого поставила игра — rec.wild: [номер действия, номер попытки, вид, x, y, z, поворот, ширина, высота]; sea — уровень моря сцены */ public static JsonArray wilds; public static Integer sea; static long wildSeed; static int wildTry; static int wildAct; static java.util.List<Entity> wildNow = new java.util.ArrayList<>();
	public static void wild(ServerLevel level, Entity e) { if (wilds == null) return; JsonArray a = new JsonArray(); a.add(wildAct); a.add(wildTry); a.add(BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()).getPath()); a.add(e.getX()); a.add(e.getY()); a.add(e.getZ()); a.add(e.getYRot()); a.add(e.getBbWidth()); a.add(e.getBbHeight()); wilds.add(a); wildNow.add(e); level.getRandom().setSeed(wildSeed * 31 + wildNow.size()); }
	static JsonArray outfits; static int outfitAct;
	/** моб и все, кто на нём: t — вид, b — детёныш, l — левша, p — поднимает вещи, e — {слот: стопка}, r — седоки */
	static JsonObject dressed(ServerLevel level, Entity e) {
		JsonObject o = new JsonObject(); o.addProperty("t", BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()).getPath()); var ops = level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE);
		if (e instanceof net.minecraft.world.entity.Mob m) { if (m.isBaby()) o.addProperty("b", 1); if (m.isLeftHanded()) o.addProperty("l", 1); if (m.canPickUpLoot()) o.addProperty("p", 1); if (m instanceof net.minecraft.world.entity.monster.zombie.Zombie z) { var v = new JsonArray(); v.add(z.canBreakDoors() ? 1 : 0); for (var at : java.util.List.of(net.minecraft.world.entity.ai.attributes.Attributes.SPAWN_REINFORCEMENTS_CHANCE, net.minecraft.world.entity.ai.attributes.Attributes.KNOCKBACK_RESISTANCE, net.minecraft.world.entity.ai.attributes.Attributes.FOLLOW_RANGE, net.minecraft.world.entity.ai.attributes.Attributes.MAX_HEALTH)) v.add(m.getAttributeValue(at)); v.add(m.getHealth()); o.add("z", v); } /* handleAttributes */ JsonObject g = new JsonObject();
			for (var s : net.minecraft.world.entity.EquipmentSlot.VALUES) { var it = m.getItemBySlot(s); if (!it.isEmpty()) g.add(s.getName(), net.minecraft.world.item.ItemStack.CODEC.encodeStart(ops, it).getOrThrow()); } if (g.size() > 0) o.add("e", g); }
		if (!e.getPassengers().isEmpty()) { JsonArray r = new JsonArray(); for (Entity p : e.getPassengers()) r.add(dressed(level, p)); o.add("r", r); } return o; }
	static void wildGone(ServerLevel level) { var all = new java.util.ArrayList<Entity>(); for (Entity e : level.getAllEntities()) if (e instanceof net.minecraft.world.entity.Mob) all.add(e); all.addAll(wildNow); for (Entity e : all) e.discard(); wildNow.clear(); } // и всадники с верблюдами
	/** биом во всех участках сцены */ static String biomeNow = "";
	static void biomeAll(ServerLevel level, String name) { if (biomeNow.equals(name)) return; biomeNow = name; var h = level.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.BIOME).getOrThrow(net.minecraft.resources.ResourceKey.create(net.minecraft.core.registries.Registries.BIOME, net.minecraft.resources.Identifier.withDefaultNamespace(name))); for (int cx = -3; cx <= 3; cx++) for (int cz = -3; cz <= 3; cz++) level.getChunk(cx, cz).fillBiomesFromNoise((x, y, z) -> h); }
	/** сон (BedMixin): [тик, сообщение], [тик, "lie", x, y, z], [тик, "up", x, y, z, поворот], [тик, "stand", x, y, z] — куда встать; без чисел — некуда */ public static JsonArray rests; public static int restT;
	public static void rest(Object... l) { if (rests == null) return; JsonArray a = new JsonArray(); a.add(restT); for (Object o : l) { if (o instanceof Number n) a.add(n); else a.add((String) o); } rests.add(a); }
	/** набег (действие "raid"): каждый тик — rec.raids: [состояние, до волны, волн было, живых, доля полоски, название, здоровье волны]; новые разбойники — rec.raiders: [тик, вид, x, y, z, главарь ли, что в руке, на ком сидит] */
	static net.minecraft.world.entity.raid.Raid raid; static JsonArray raidLog, raidNew; static int raidKill; static Map<Integer, Integer> raidBorn = new java.util.TreeMap<>(); static net.minecraft.world.Difficulty raidWas;
	static java.util.List<net.minecraft.world.entity.raid.Raider> raiders() { var l = new ArrayList<>(raid.getAllRaiders()); l.sort(java.util.Comparator.comparingInt(Entity::getId)); return l; }
	static void raidCull(ServerLevel level, int t) { if (raidKill <= 0) return; for (var e : raiders()) { int age = t - raidBorn.getOrDefault(e.getId(), t); if (age == 10 || age == 15 || age == raidKill) e.hurtServer(level, level.damageSources().generic(), age == raidKill ? 1000 : 5); } }
	static void raidTick(int t) { var ev = (net.minecraft.server.level.ServerBossEvent) field(net.minecraft.world.entity.raid.Raid.class, "raidEvent", raid);
		for (var e : raiders()) if (raidBorn.putIfAbsent(e.getId(), t) == null) { JsonArray q = new JsonArray(); q.add(t); q.add(BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()).getPath()); q.add(e.getX()); q.add(e.getY()); q.add(e.getZ()); q.add(e.isPatrolLeader()); q.add(stack(e.getMainHandItem())); q.add(e.getVehicle() == null ? "" : BuiltInRegistries.ENTITY_TYPE.getKey(e.getVehicle().getType()).getPath()); raidNew.add(q); }
		JsonArray q = new JsonArray(); q.add(String.valueOf(field(net.minecraft.world.entity.raid.Raid.class, "status", raid))); q.add((Integer) field(net.minecraft.world.entity.raid.Raid.class, "raidCooldownTicks", raid)); q.add(raid.getGroupsSpawned()); q.add(raid.getTotalRaidersAlive()); q.add(ev.getProgress()); q.add(ev.getName().getString()); q.add(raid.getTotalHealth()); raidLog.add(q); }
	/** маяк (BeaconMixin): [тик, "snd", звук], [тик, "fx", эффект, тиков, усилитель], [тик, "set", получилось] */ public static JsonArray auras; public static int auraT;
	public static void aura(Object... l) { if (auras == null) return; JsonArray a = new JsonArray(); a.add(auraT); for (Object o : l) { if (o instanceof Number n) a.add(n); else if (o instanceof Boolean b) a.add(b); else a.add(String.valueOf(o)); } auras.add(a); }
	/** рассадник испытаний и хранилище: всё случайное одного их тика — одной лентой "trial" (пустая не пишется); trialAt — чья сейчас добыча без места (LootMixin) */
	private static JsonArray keys = new JsonArray(); public static BlockPos trialAt; private static TapeRandom trialTape;
	public static void trialStart(BlockPos pos) { trialAt = tapes == null ? null : pos.immutable(); trialTape = null; }
	public static net.minecraft.util.RandomSource trialRandom(net.minecraft.util.RandomSource r) { if (trialAt == null) return r; if (trialTape == null) trialTape = new TapeRandom(r); return trialTape; }
	public static void trialEnd() { if (trialAt != null && trialTape != null && !trialTape.tape.isEmpty()) tape("trial", trialAt, trialTape); trialAt = null; trialTape = null; }
	public static void tape(String what, net.minecraft.core.BlockPos p, TapeRandom t) { JsonArray a = new JsonArray(); a.add(what); a.add(p.getX()); a.add(p.getY()); a.add(p.getZ()); a.add(t.tape); tapes.add(a); }
	/** сущности, появившиеся от действия перед тиком (поджог TNT) — пойдут в spawns этого тика первыми */
	static long eggSeed;
	/** скот: вид по биому (обычный, тёплый, холодный) */
	static net.minecraft.resources.Identifier breed(Entity e) { net.minecraft.core.component.DataComponentType<?> t = e instanceof net.minecraft.world.entity.animal.cow.Cow ? net.minecraft.core.component.DataComponents.COW_VARIANT : e instanceof net.minecraft.world.entity.animal.pig.Pig ? net.minecraft.core.component.DataComponents.PIG_VARIANT : net.minecraft.core.component.DataComponents.CHICKEN_VARIANT; Object h = e.get(t); return h == null ? null : ((net.minecraft.core.Holder<?>) h).unwrapKey().get().identifier(); }
	static void breed(Entity e, String k) { var id = net.minecraft.resources.Identifier.withDefaultNamespace(k); var r = e.level().registryAccess();
		if (e instanceof net.minecraft.world.entity.animal.cow.Cow) e.setComponent(net.minecraft.core.component.DataComponents.COW_VARIANT, r.lookupOrThrow(net.minecraft.core.registries.Registries.COW_VARIANT).get(id).orElseThrow());
		else if (e instanceof net.minecraft.world.entity.animal.pig.Pig) e.setComponent(net.minecraft.core.component.DataComponents.PIG_VARIANT, r.lookupOrThrow(net.minecraft.core.registries.Registries.PIG_VARIANT).get(id).orElseThrow());
		else e.setComponent(net.minecraft.core.component.DataComponents.CHICKEN_VARIANT, r.lookupOrThrow(net.minecraft.core.registries.Registries.CHICKEN_VARIANT).get(id).orElseThrow()); }
	static JsonArray preSpawns, preTapes;
	/** "hard": true — сложность «сложная»; идёт ли удар игрока (beat) */ static boolean tough, beating;
	/** подмога зомби (finalizeSpawn всё выбирает случайно): обычный взрослый без вещей, сам никого не зовёт, случайное — от зерна 0 */
	static void plain(net.minecraft.world.entity.monster.zombie.Zombie z) { for (var at : java.util.List.of(net.minecraft.world.entity.ai.attributes.Attributes.FOLLOW_RANGE, net.minecraft.world.entity.ai.attributes.Attributes.KNOCKBACK_RESISTANCE, net.minecraft.world.entity.ai.attributes.Attributes.MAX_HEALTH, net.minecraft.world.entity.ai.attributes.Attributes.SPAWN_REINFORCEMENTS_CHANCE)) z.getAttribute(at).removeModifiers();
		z.setBaby(false); z.setHealth(20); z.setCanBreakDoors(false); z.setCanPickUpLoot(false); z.setPersistenceRequired(); z.stopRiding(); z.getAttribute(net.minecraft.world.entity.ai.attributes.Attributes.SPAWN_REINFORCEMENTS_CHANCE).setBaseValue(0);
		for (var slot : net.minecraft.world.entity.EquipmentSlot.values()) z.setItemSlot(slot, net.minecraft.world.item.ItemStack.EMPTY); z.getRandom().setSeed(0); }
	public static void spawned(Entity e) { if (spawns == null) return; if (tough && (beating || log != null) && e instanceof net.minecraft.world.entity.monster.zombie.Zombie z) plain(z); if (e instanceof net.minecraft.world.entity.monster.Vex vx) vx.getAttribute(net.minecraft.world.entity.ai.attributes.Attributes.FOLLOW_RANGE).removeModifiers(); /* случайная прибавка к зрению из finalizeSpawn */ if (e instanceof net.minecraft.world.entity.monster.creaking.Creaking cr) cr.getAttribute(net.minecraft.world.entity.ai.attributes.Attributes.FOLLOW_RANGE).removeModifiers(); JsonArray a = ent(e); spawns.add(a);
		if ((e instanceof net.minecraft.world.entity.AgeableMob || e instanceof net.minecraft.world.entity.monster.Silverfish || e instanceof net.minecraft.world.entity.monster.Vex || e instanceof net.minecraft.world.entity.monster.Witch /* из жителя — молнией */ || hog(e)) && log != null || e instanceof net.minecraft.world.entity.animal.allay.Allay && !folk.contains(e) /* вторая тихоня — от осколка, ещё до тика */ || e instanceof net.minecraft.world.entity.boss.wither.WitherBoss && !folk.contains(e) /* собрали из черепов */ || e instanceof net.minecraft.world.entity.animal.golem.AbstractGolem || e instanceof net.minecraft.world.entity.monster.zombie.Zombie && log != null) { if (e instanceof net.minecraft.world.entity.animal.golem.IronGolem || e instanceof net.minecraft.world.entity.boss.wither.WitherBoss) folk.add(e); ((net.minecraft.util.RandomSource) field(Entity.class, "random", e)).setSeed(0); if (e instanceof net.minecraft.world.entity.animal.chicken.Chicken c) c.eggTime = 1000000; if (e instanceof net.minecraft.world.entity.animal.goat.Goat g) goat(g); if (hog(e)) rebrain((net.minecraft.world.entity.LivingEntity) e); if (e instanceof net.minecraft.world.entity.npc.villager.Villager v && !folk.contains(v)) { folk.add(v); v.refreshBrain((ServerLevel) v.level()); } /* ребёнок жителей */ }
		if (e instanceof net.minecraft.world.entity.projectile.throwableitemprojectile.ThrownEgg) ((net.minecraft.util.RandomSource) field(Entity.class, "random", e)).setSeed(eggSeed); // от 0 цыплёнок не вылупится; "egg": зерно в сцене
		if (e instanceof net.minecraft.world.entity.projectile.ShulkerBullet b) bullet(b); // родился в тике — случайное от зерна 0
		if (e instanceof net.minecraft.world.entity.animal.bee.Bee b && (log != null || b.hasHive())) bee(b, 0); // и вылетела из улья
		if (e instanceof net.minecraft.world.entity.boss.enderdragon.EnderDragon && log != null) ((net.minecraft.util.RandomSource) field(Entity.class, "random", e)).setSeed(0); // дракон боя
		if (e instanceof net.minecraft.world.entity.projectile.FishingHook h) { // поплавок: дальше всё случайное (качание, поклёвка) — от зерна 0; второе зерно — от UUID и времени мира: их младшие 48 бит
			((net.minecraft.util.RandomSource) field(Entity.class, "random", h)).setSeed(0);
			a.set(8, new com.google.gson.JsonPrimitive((h.getUUID().getLeastSignificantBits() & 0xFFFFFFFFFFFFL) + ":" + (h.level().getGameTime() & 0xFFFFFFFFFFFFL))); } }
	/** бой с драконом (действие "fight"): центр — 0, 0, 0; портал выхода — на высоте y. Игрок рядом есть всегда. Число мира (от него столбы) — в запись */
	static net.minecraft.world.level.dimension.end.EnderDragonFight fight;
	static void war(ServerLevel level, boolean killed, boolean before, int y) { var c = net.minecraft.world.level.dimension.end.EnderDragonFight.class;
		fight = new net.minecraft.world.level.dimension.end.EnderDragonFight(false, killed, before, java.util.Optional.empty(), 0, java.util.Optional.empty(), java.util.Optional.of(new BlockPos(0, y, 0)), new ArrayList<>(), List.of());
		fight.init(level, level.getSeed(), BlockPos.ZERO); fight.skipArenaLoadedCheck(); put(c, "ticksSinceLastPlayerScan", fight, Integer.MIN_VALUE);
		((net.minecraft.server.level.ServerBossEvent) field(c, "dragonEvent", fight)).addPlayer(net.fabricmc.fabric.api.entity.FakePlayer.get(level)); level.setDragonFight(fight);
		try { var m = c.getDeclaredMethod("spawnExitPortal", boolean.class); m.setAccessible(true); m.invoke(fight, killed); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	/** бой окончен: столбы и врата — прочь из мира, другим сценам они мешают */
	static void peace(ServerLevel level) { level.setDragonFight(null); fight = null; level.getChunkSource().removeTicketWithRadius(net.minecraft.server.level.TicketType.DRAGON, new net.minecraft.world.level.ChunkPos(0, 0), 9);
		for (BlockPos p : BlockPos.betweenClosed(-100, 0, -100, 100, 120, 100)) if (!level.getBlockState(p).isAir()) level.setBlock(p, Blocks.AIR.defaultBlockState(), QUIET); }
	/** пчела: случайное из конструктора (когда искать цветок, как часто проверять улей и цветок) — от её зерна */
	static void bee(net.minecraft.world.entity.animal.bee.Bee b, long seed) { var r = (net.minecraft.util.RandomSource) field(Entity.class, "random", b); r.setSeed(seed); put(net.minecraft.world.entity.animal.bee.Bee.class, "remainingCooldownBeforeLocatingNewFlower", b, 20 + r.nextInt(41));
		for (String[] q : new String[][] { { "ValidateHiveGoal", "VALIDATE_HIVE_COOLDOWN" }, { "ValidateFlowerGoal", "validateFlowerCooldown" } }) for (var wg : ((net.minecraft.world.entity.ai.goal.GoalSelector) field(net.minecraft.world.entity.Mob.class, "goalSelector", b)).getAvailableGoals()) if (wg.getGoal().getClass().getSimpleName().equals(q[0])) put(wg.getGoal().getClass(), q[1], wg.getGoal(), 20 + r.nextInt(21)); }
	public static void put(Class<?> c, String name, Object o, Object v) { try { var f = c.getDeclaredField(name); f.setAccessible(true); f.set(o, v); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	/** коза: ум заново — задержки датчиков от зерна (память остаётся); случайное мира в её тик — GoatMixin, углы прыжка — LongJumpMixin */
	static void goat(net.minecraft.world.entity.animal.goat.Goat g) { folk.add(g); try { var m = net.minecraft.world.entity.animal.goat.Goat.class.getDeclaredMethod("makeBrain", net.minecraft.world.entity.ai.Brain.Packed.class); m.setAccessible(true);
		var f = net.minecraft.world.entity.LivingEntity.class.getDeclaredField("brain"); f.setAccessible(true); f.set(g, m.invoke(g, g.getBrain().pack())); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	/** хоглин и зоглин — так же, как коза: ум заново, случайное мира — HoglinMixin */
	static void rebrain(net.minecraft.world.entity.LivingEntity g) { folk.add(g); if (g instanceof net.minecraft.world.entity.animal.armadillo.Armadillo) put(net.minecraft.world.entity.animal.armadillo.Armadillo.class, "scuteTime", g, 1000000); /* щиток сам не роняет */ if (g instanceof net.minecraft.world.entity.animal.camel.Camel c) c.resetLastPoseChangeTick(Math.max(0, c.level().getGameTime() - 53)); /* давно стоит, как после finalizeSpawn */ for (Class<?> c = g.getClass(); c != null; c = c.getSuperclass()) try { var m = c.getDeclaredMethod("makeBrain", net.minecraft.world.entity.ai.Brain.Packed.class); m.setAccessible(true);
		var f = net.minecraft.world.entity.LivingEntity.class.getDeclaredField("brain"); f.setAccessible(true); f.set(g, m.invoke(g, g.getBrain().pack())); return; } catch (NoSuchMethodException e) { } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	/** пуля шалкера: случайное — от зерна 0, первый поворот — заново */
	static void bullet(net.minecraft.world.entity.projectile.ShulkerBullet b) { try { ((net.minecraft.util.RandomSource) field(Entity.class, "random", b)).setSeed(0); Class<?> c = net.minecraft.world.entity.projectile.ShulkerBullet.class;
		if (!(b.getOwner() instanceof net.minecraft.world.entity.monster.Shulker s) || s.getTarget() == null) return; var d = c.getDeclaredField("currentMoveDirection"); d.setAccessible(true); d.set(b, net.minecraft.core.Direction.UP);
		var m = c.getDeclaredMethod("selectNextMoveDirection", net.minecraft.core.Direction.Axis.class, Entity.class); m.setAccessible(true); m.invoke(b, s.getAttachFace().getAxis(), s.getTarget()); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	static boolean hog(Entity e) { return e instanceof net.minecraft.world.entity.monster.hoglin.Hoglin || e instanceof net.minecraft.world.entity.monster.Zoglin || e instanceof net.minecraft.world.entity.monster.piglin.AbstractPiglin || e instanceof net.minecraft.world.entity.monster.breeze.Breeze || e instanceof net.minecraft.world.entity.monster.warden.Warden || pet(e); }
	/** животные с памятью: ум заново, случайное мира — PetMixin */
	public static boolean pet(Entity e) { return e instanceof net.minecraft.world.entity.animal.axolotl.Axolotl || e instanceof net.minecraft.world.entity.animal.frog.Frog || e instanceof net.minecraft.world.entity.animal.frog.Tadpole || e instanceof net.minecraft.world.entity.animal.armadillo.Armadillo || e instanceof net.minecraft.world.entity.animal.camel.Camel || e instanceof net.minecraft.world.entity.animal.sniffer.Sniffer || e instanceof net.minecraft.world.entity.monster.creaking.Creaking || e instanceof net.minecraft.world.entity.animal.golem.CopperGolem || e instanceof net.minecraft.world.entity.animal.happyghast.HappyGhast || e instanceof net.minecraft.world.entity.animal.nautilus.AbstractNautilus || e instanceof net.minecraft.world.entity.animal.allay.Allay; }
	/** "watch": true в сцене — датчики козы видят игрока сцены (он не в мире, NearestLivingEntitySensor его не находит) — SightMixin */
	public static boolean watched;
	/** стрела для лука и арбалета: 9-е в действии — стопка (нет — обычная) */
	static net.minecraft.world.item.ItemStack ammo(net.minecraft.server.level.ServerLevel level, com.google.gson.JsonArray x, int n) {
		if (x.size() < 9) return new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.ARROW, n);
		return net.minecraft.world.item.ItemStack.CODEC.parse(level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE), x.get(8)).getOrThrow().copyWithCount(n);
	}
	static void call(Class<?> c, String name, Object o) { try { var m = c.getDeclaredMethod(name); m.setAccessible(true); m.invoke(o); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	static Object field(Class<?> c, String name, Object o) { try { var f = c.getDeclaredField(name); f.setAccessible(true); return f.get(o); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	/** шар опыта не появился, а влился в лежащий (ExperienceOrb.tryMergeToExisting): [номер того шара, "experience_orb_merge", место награды] */
	public static void merged(Entity orb, net.minecraft.world.phys.Vec3 pos) { if (spawns == null) return; JsonArray a = new JsonArray(); a.add(orb.getId()); a.add("experience_orb_merge"); a.add(pos.x); a.add(pos.y); a.add(pos.z); a.add(0); a.add(0); a.add(0); a.add(""); spawns.add(a); }
	/** сущность: [номер, тип, x, y, z, vx, vy, vz, что] — предмет «id:число», падающий блок — состояние, контейнер — предметы по слотам */
	static JsonArray ent(Entity e) {
		JsonArray a = new JsonArray(); a.add(e.getId()); a.add(BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()).getPath());
		a.add(e.getX()); a.add(e.getY()); a.add(e.getZ()); var v = e.getDeltaMovement(); a.add(v.x); a.add(v.y); a.add(v.z);
		if (e instanceof net.minecraft.world.entity.item.ItemEntity it) a.add(BuiltInRegistries.ITEM.getKey(it.getItem().getItem()).getPath() + ":" + it.getItem().getCount());
		else if (e instanceof net.minecraft.world.entity.item.FallingBlockEntity f) a.add(str(f.getBlockState()));
		else if (e instanceof net.minecraft.world.entity.boss.enderdragon.EndCrystal) a.add("1:0:0:0:0"); // кристалл Края — у нас среди мобов
		else if (e instanceof net.minecraft.world.entity.decoration.ArmorStand st) a.add(st.getHealth() + ":" + st.getYRot() + ":" + st.getYRot() + ":" + st.getYRot() + ":0"); // стойка для брони
		else if (e instanceof net.minecraft.world.entity.vehicle.boat.AbstractBoat bt) a.add(bt.getDamage() + ":" + bt.getYRot() + ":" + bt.getYRot() + ":" + bt.getYRot() + ":0"); // лодка: вместо здоровья — сколько накопила ударов
		else if (e instanceof net.minecraft.world.entity.projectile.FireworkRocketEntity rk) a.add("life:" + field(net.minecraft.world.entity.projectile.FireworkRocketEntity.class, "lifetime", rk)); // ракета — сколько лететь
		else if (e instanceof net.minecraft.world.entity.projectile.EyeOfEnder ey) a.add("whole:" + field(net.minecraft.world.entity.projectile.EyeOfEnder.class, "surviveAfterDeath", ey)); // око Эндера — упадёт предметом или разобьётся
		else if (e instanceof net.minecraft.world.entity.decoration.Cushion) a.add("1:" + e.getYRot() + ":" + e.getYRot() + ":" + e.getYRot() + ":0"); // подушка — тоже
		else if (e instanceof net.minecraft.world.entity.item.PrimedTnt t) a.add(String.valueOf(t.getFuse())); // подожжённый TNT — сколько тиков до взрыва (короткий фитиль — случайный)
		else if (e instanceof net.minecraft.world.entity.ExperienceOrb o) a.add(o.getValue() + ":" + ((mf.gamedump.mixin.OrbAccess) o).mfCount()); // шар опыта — «очки:сколько слито»
		else if (e instanceof net.minecraft.world.Container c) { // вагонетка с воронкой, сундуком: «слот=id:число» через пробел
			StringBuilder b = new StringBuilder(); for (int i = 0; i < c.getContainerSize(); i++) { var st = c.getItem(i); if (!st.isEmpty()) b.append(b.length() > 0 ? " " : "").append(i).append('=').append(BuiltInRegistries.ITEM.getKey(st.getItem()).getPath()).append(':').append(st.getCount()); }
			a.add(b.toString()); }
		else if (e instanceof net.minecraft.world.entity.Mob m && e != victim) a.add(m.getHealth() + ":" + m.getYRot() + ":" + m.yBodyRot + ":" + m.yHeadRot + ":" + m.getXRot()); // моб: здоровье, повороты — ход, тело, голова, наклон
		else if (e instanceof net.minecraft.world.entity.projectile.arrow.AbstractArrow w && w.getOwner() instanceof net.minecraft.world.entity.Mob) a.add(String.valueOf(field(net.minecraft.world.entity.projectile.arrow.AbstractArrow.class, "baseDamage", w))); // стрела скелета: урон случайный
		else a.add("");
		return a;
	}
	/** MF_GAMEDUMP_SCENES_FULL=1 — в журнал ещё оповещения соседей (nb) и формы у наблюдателей (shape): для разбора, файлы в 5 раз больше */
	static final boolean FULL = System.getenv("MF_GAMEDUMP_SCENES_FULL") != null;
	public static void note(String what, BlockPos p, net.minecraft.world.level.block.Block b, int type) {
		if (log == null || !FULL && (what.equals("nb") || what.equals("shape"))) return;
		note(what, p, BuiltInRegistries.BLOCK.getKey(b).getPath(), type);
	}
	/** тики жидкостей: "fsched" (поставлен, номер внутри тика) и "ftick" (выполнен), имя — жидкость (water, flowing_lava…) */
	public static void note(String what, BlockPos p, net.minecraft.world.level.material.Fluid f, int type) {
		if (log != null) note(what, p, BuiltInRegistries.FLUID.getKey(f).getPath(), type);
	}
	/** номер внутри тика у игры сквозной на все сцены — пишем от первого в сцене, чтобы запись сцены не менялась, когда меняются сцены до неё */
	static long subBase = -1;
	static void note(String what, BlockPos p, String name, int type) {
		if (what.endsWith("sched") && type >= 0) { if (subBase < 0) subBase = type; type -= (int) subBase; }
		JsonArray e = new JsonArray(); e.add(what); e.add(p.getX()); e.add(p.getY()); e.add(p.getZ()); e.add(name); if (type >= 0) e.add(type); log.add(e);
	}

	/** живые жители сцены (beast): случайное мира в их тик — от зерна (VillagerMixin) */
	public static final java.util.Set<Entity> folk = java.util.Collections.newSetFromMap(new java.util.WeakHashMap<>());
	static boolean timed; static net.minecraft.world.Difficulty usual;
	static void dump(MinecraftServer server, Path in, Path out) throws Exception {
		usual = server.overworld().getDifficulty();
		ServerLevel level = server.overworld();
		GameRules rules = level.getGameRules();
		rules.set(GameRules.ADVANCE_WEATHER, false, server);
		rules.set(GameRules.ADVANCE_TIME, false, server);
		rules.set(GameRules.BLOCK_DROPS, false, server);
		rules.set(GameRules.SPAWN_MOBS, false, server);
		boolean ticking = wake(server, level); ServerLevel hell = null;
		Files.createDirectories(out);
		List<Path> files;
		try (Stream<Path> s = Files.list(in)) { files = s.filter(p -> p.toString().endsWith(".json")).sorted().toList(); }
		for (Path f : files) {
			String name = f.getFileName().toString().replaceAll("\\.json$", "");
			try {
				JsonObject sc = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject(); ServerLevel where = level;
				if (sc.has("dim")) { // "dim": "the_nether" — сцена в Незере: своя земля убрана, весь биом — пустоши
					if (hell == null) { hell = server.getLevel(net.minecraft.world.level.Level.NETHER); wake(server, hell); }
					where = hell; for (BlockPos p : BlockPos.betweenClosed(-32, 0, -32, 47, 127, 47)) if (!hell.getBlockState(p).isAir()) hell.setBlock(p, Blocks.AIR.defaultBlockState(), QUIET);
					var all = new BoundingBox(-48, 0, -48, 63, 255, 63); hell.getBlockTicks().clearArea(all); hell.getFluidTicks().clearArea(all); biomeNow = ""; biomeAll(hell, "nether_wastes"); }
				here = where; JsonObject r; try { r = run(server, where, sc); } finally { here = null; if (where != level) biomeNow = "plains"; }
				r.addProperty("ticking", ticking);
				Files.writeString(out.resolve(name + ".json"), new GsonBuilder().disableHtmlEscaping().create().toJson(r), StandardCharsets.UTF_8);
				System.out.println("MF-GameDump: сцена " + name);
			} catch (Throwable e) { System.out.println("MF-GameDump: сцена " + name + " — ошибка " + e); e.printStackTrace(); }
		}
	}

	/** участки 5×5 у начала координат: живые, с сущностями */
	private static boolean wake(MinecraftServer server, ServerLevel level) {
		for (int cx = -2; cx <= 2; cx++) for (int cz = -2; cz <= 2; cz++) level.setChunkForced(cx, cz, true);
		// участки грузятся и «включаются» не сразу (в фоне): ждём, пока все 5×5 тикают блоками и сущностями. Запланированные тики в игре
		// идут только в участках с загруженными сущностями (isPositionTickingWithEntitiesLoaded) — иначе вода дальше границы участка стоит.
		// Сущности грузятся задачами сервера — мы внутри SERVER_STARTED, поэтому прокручиваем их сами (managedBlock)
		boolean ticking = false;
		for (int i = 0; i < 3000 && !(ticking = ready(level, 2)); i++) {
			level.resetEmptyTime(); level.tick(() -> true);
			while (level.getChunkSource().pollTask()) { }
			long until = System.nanoTime() + 10_000_000L; server.managedBlock(() -> System.nanoTime() > until); // задачи сервера: загрузка сущностей участков
		}
		System.out.println("MF-GameDump: участки сцен готовы — " + ticking);
		StringBuilder sb = new StringBuilder();
		for (int cx = -2; cx <= 2; cx++) for (int cz = -2; cz <= 2; cz++) { ChunkPos c = new ChunkPos(cx, cz);
			sb.append(cx).append(',').append(cz).append(':').append(level.shouldTickBlocksAt(c.pack()) ? 'B' : '-').append(level.areEntitiesActuallyLoadedAndTicking(c) ? 'E' : '-')
				.append(level.getChunkSource().chunkMap.getDistanceManager().getChunkLevel(c.pack(), true)).append(' '); }
		System.out.println("MF-GameDump: участки " + sb); return ticking;
	}

	private static boolean ready(ServerLevel level, int r) {
		for (int cx = -r; cx <= r; cx++) for (int cz = -r; cz <= r; cz++) {
			ChunkPos c = new ChunkPos(cx, cz);
			if (!level.shouldTickBlocksAt(c.pack()) || !level.areEntitiesActuallyLoadedAndTicking(c)) return false;
		}
		return true;
	}

	private static BlockState state(String s) throws Exception {
		if (s.isEmpty() || s.equals("air") || s.equals("minecraft:air")) return Blocks.AIR.defaultBlockState();
		return BlockStateParser.parseForBlock(BuiltInRegistries.BLOCK, s, false).blockState();
	}
	private static String str(BlockState s) { return s.isAir() ? "" : BlockStateParser.serialize(s); }
	private static int[] ints(JsonArray a, int from, int n) { int[] r = new int[n]; for (int i = 0; i < n; i++) r[i] = a.get(from + i).getAsInt(); return r; }

	/** погода сцены (weather): после каждого тика — идёт ли дождь, гроза, их сила */ static JsonArray skies = null;
	private static JsonObject run(MinecraftServer server, ServerLevel level, JsonObject sc) throws Exception {
		int[] area = ints(sc.getAsJsonArray("area"), 0, 6);
		// "far": сколько блоков вокруг рамки ещё следить за сущностями (дракон летает далеко): участки там тоже включить
		int far = sc.has("far") ? sc.get("far").getAsInt() : 4, fc = sc.has("far") ? (far + 24) / 16 + 1 : 2;
		if (fc > 2) { for (int cx = -fc; cx <= fc; cx++) for (int cz = -fc; cz <= fc; cz++) level.setChunkForced(cx, cz, true);
			for (int i = 0; i < 3000 && !ready(level, fc); i++) { level.resetEmptyTime(); level.tick(() -> true); while (level.getChunkSource().pollTask()) { } long until = System.nanoTime() + 5_000_000L; server.managedBlock(() -> System.nanoTime() > until); }
			System.out.println("MF-GameDump: дальние участки " + fc + " — " + ready(level, fc)); }
		BlockPos a = new BlockPos(area[0], area[1], area[2]), b = new BlockPos(area[3], area[4], area[5]);
		BoundingBox wide = BoundingBox.fromCorners(a.offset(-8, -8, -8), b.offset(8, 8, 8));
		// чистое место: воздух без обновлений, без запланированных тиков и сущностей (кроме игроков)
		for (BlockPos p : BlockPos.betweenClosed(a.offset(-8, -8, -8), b.offset(8, 8, 8))) level.setBlock(p, Blocks.AIR.defaultBlockState(), QUIET);
		if (sc.has("time")) for (BlockPos p : BlockPos.betweenClosed(-32, a.getY() - 8, -32, 47, 200, 47)) if (!level.getBlockState(p).isAir()) level.setBlock(p, Blocks.AIR.defaultBlockState(), QUIET); // постройки прошлых сцен дают тень
		level.getBlockTicks().clearArea(wide); level.getFluidTicks().clearArea(wide);
		for (Entity e : level.getEntities((Entity) null, AABB.of(wide).inflate(Math.max(16, far)).setMinY(level.getMinY() - 64).setMaxY(level.getMaxY() + 64), e -> !(e instanceof Player))) { if (e instanceof net.minecraft.world.Container c) c.clearContent(); e.discard(); } // весь столб по высоте: TNT прошлой сцены, упавший вниз, взорвётся в этой; вагонетка с воронкой при удалении высыпает содержимое — опустошить
		// «далеко ли деревня» (PoiManager) помнит участки, где раньше жил житель, и без него: ночью зомби там ищут деревню — забыть
		Object villages = field(net.minecraft.world.entity.ai.village.poi.PoiManager.class, "distanceTracker", level.getPoiManager()); level.getPoiManager().sectionsToVillage(net.minecraft.core.SectionPos.of(a)); ((Map<?, ?>) field(villages.getClass(), "levels", villages)).clear();
		level.getGameRules().set(GameRules.RANDOM_TICK_SPEED, sc.has("randomTickSpeed") ? sc.get("randomTickSpeed").getAsInt() : 0, server);
		level.getGameRules().set(GameRules.BLOCK_DROPS, sc.has("drops") && sc.get("drops").getAsBoolean(), server); // "drops": true — блоки выпадают предметами (фермы); по умолчанию нет
		// "time": время суток (18000 — ночь, 6000 — полдень) и сложность «нормально» — для монстров; без него — как было
		eggSeed = sc.has("egg") ? sc.get("egg").getAsLong() : 0;
		if (sc.has("time")) { cmd(server, "time set " + sc.get("time").getAsInt()); tough = sc.has("hard"); server.setDifficulty(tough ? net.minecraft.world.Difficulty.HARD : net.minecraft.world.Difficulty.NORMAL, true); timed = true; }
		else if (timed) { cmd(server, "time set 0"); server.setDifficulty(usual, true); timed = tough = false; }
		// мир до начала — как есть
		if (sc.has("setup")) for (JsonElement el : sc.getAsJsonArray("setup")) {
			JsonArray t = el.getAsJsonArray();
			if (t.size() == 4 || t.size() == 5) { BlockPos p = new BlockPos(t.get(0).getAsInt(), t.get(1).getAsInt(), t.get(2).getAsInt()); level.setBlock(p, state(t.get(3).getAsString()), QUIET);
				if (t.size() == 5) cmd(server, "data merge block " + p.getX() + " " + p.getY() + " " + p.getZ() + " " + t.get(4).getAsString()); } // блок-сущность: SNBT (предметы в контейнере)
			else { int[] c = ints(t, 0, 6); BlockState s = state(t.get(6).getAsString());
				for (BlockPos p : BlockPos.betweenClosed(c[0], c[1], c[2], c[3], c[4], c[5])) level.setBlock(p, s, QUIET); }
		}
		level.getBlockTicks().clearArea(wide); level.getFluidTicks().clearArea(wide); // мир до начала — тихий: заполнение контейнеров не будит компараторы
		Map<Long, String> now = new HashMap<>(), inv = new HashMap<>();
		JsonObject r = new JsonObject(); JsonArray start = new JsonArray();
		for (BlockPos p : BlockPos.betweenClosed(a, b)) { String s = str(level.getBlockState(p)); now.put(p.asLong(), s);
			if (!s.isEmpty()) { JsonArray c = new JsonArray(); c.add(p.getX()); c.add(p.getY()); c.add(p.getZ()); c.add(s); start.add(c); } }
		r.add("start", start);
		JsonArray startItems = new JsonArray();
		for (BlockPos p : BlockPos.betweenClosed(a, b)) { String s = items(level, p) + board(level, p) + lamp(level, p); inv.put(p.asLong(), s); if (!s.isEmpty()) startItems.add(cell(p, s)); }
		r.add("startItems", startItems);
		watched = sc.has("watch"); hurts = new JsonArray(); victim = null; net.fabricmc.fabric.api.entity.FakePlayer.get(level).setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, net.minecraft.world.item.ItemStack.EMPTY);
		JsonArray hands = new JsonArray(), seedTicks = new JsonArray(), tapeTicks = new JsonArray(), randTicks = new JsonArray(), boomTicks = new JsonArray(), moving = new JsonArray(), logs = new JsonArray(), itemTicks = new JsonArray(), spawnTicks = new JsonArray(), entTicks = new JsonArray();
		JsonArray ticks = new JsonArray(), acts = sc.has("actions") ? sc.getAsJsonArray("actions") : new JsonArray();
		int n = sc.get("ticks").getAsInt();
		long t0 = level.getGameTime(); subBase = -1;
		JsonArray trades = new JsonArray(); Map<Integer, String> deals = new HashMap<>(); JsonArray bags = new JsonArray(); Map<Integer, String> bagWas = new HashMap<>();
		JsonArray signs = new JsonArray(); // нажатия на таблички (rec.signs)
		auras = new JsonArray(); net.fabricmc.fabric.api.entity.FakePlayer.get(level).getWardenSpawnTracker().reset();
		if (sc.has("time")) { // свет считается в фоне — дождаться теней
			var light = level.getChunkSource().getLightEngine();
			for (int i = 0; i < 200 && (i < 5 || light.hasLightWork()); i++) { light.tryScheduleUpdate(); while (level.getChunkSource().pollTask()) { } long until = System.nanoTime() + 10_000_000L; server.managedBlock(() -> System.nanoTime() > until); } }
		if (sc.has("lit")) for (int cx = -2; cx <= 2; cx++) for (int cz = -2; cz <= 2; cz++) { var done = level.getChunkSource().getLightEngine().waitForPendingTasks(cx, cz); server.managedBlock(done::isDone); } // много света сразу (natural): дождаться всего
		for (int t = 1; t <= n; t++) { auraT = t;
			for (JsonElement el : acts) { JsonArray x = el.getAsJsonArray(); if (x.get(0).getAsInt() != t) continue;
				String kind = x.get(1).getAsString(), cmd;
				if (kind.equals("setblock")) cmd = "setblock " + x.get(2) + " " + x.get(3) + " " + x.get(4) + " " + blockArg(x.get(5).getAsString());
				else if (kind.equals("fill")) cmd = "fill " + x.get(2) + " " + x.get(3) + " " + x.get(4) + " " + x.get(5) + " " + x.get(6) + " " + x.get(7) + " " + blockArg(x.get(8).getAsString());
				else if (kind.equals("data")) cmd = "data merge block " + x.get(2) + " " + x.get(3) + " " + x.get(4) + " " + x.get(5).getAsString(); // положили предметы
				else if (kind.equals("mob")) { // стоячая живая сущность вместо игрока (житель без ИИ, как игрок 0.6×1.95): [тик, "mob", x, y, z] — на новое место (y < -999 — убрать)
					double mx = x.get(2).getAsDouble(), my = x.get(3).getAsDouble() < -999 ? 2000 : x.get(3).getAsDouble(), mz = x.get(4).getAsDouble(); // убранный — высоко в небе (убитый живёт ещё 20 тиков и нажимает плиту)
					cmd(server, "execute unless entity @e[tag=mfmob] run summon minecraft:villager " + mx + " " + my + " " + mz + " {NoAI:1b,NoGravity:1b,Invulnerable:1b,Silent:1b,Tags:[\"mfmob\"]}");
					cmd(server, "tp @e[tag=mfmob] " + mx + " " + my + " " + mz); continue; }
				else if (kind.equals("hero")) { // [тик, "hero", x, y, z, поворот, наклон] (взгляд — по желанию) — игрок (FakePlayer) стоит здесь и виден шарам опыта (ServerLevel.players); y < -999 — убрать. Подбирать он не подбирает (не тикает)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); @SuppressWarnings("unchecked") var list = (java.util.List<net.minecraft.server.level.ServerPlayer>) field(ServerLevel.class, "players", level); list.remove(pl);
					if (x.get(3).getAsDouble() < -999) continue; float hy = x.size() > 5 ? x.get(5).getAsFloat() : 0, hp = x.size() > 6 ? x.get(6).getAsFloat() : 0; pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), hy, hp); pl.setYHeadRot(hy); pl.yHeadRotO = hy; pl.setHealth(20); list.add(pl); continue; }
				else if (kind.equals("victim")) { // [тик, "victim", x, y, z, yaw, щит 0/1] — житель вместо игрока, его можно ранить (здоровья — с запасом), со щитом смотрит на yaw; y < -999 — убрать
					if (victim != null) { victim.discard(); victim = null; } if (x.get(3).getAsDouble() < -999) continue;
					var v = net.minecraft.world.entity.EntityTypes.VILLAGER.create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND); float yaw = x.get(5).getAsFloat();
					v.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), yaw, 0); v.setYHeadRot(yaw); v.yBodyRot = yaw; v.setNoAi(true); v.setNoGravity(true);
					v.getAttribute(net.minecraft.world.entity.ai.attributes.Attributes.MAX_HEALTH).setBaseValue(1024); v.setHealth(1024); level.addFreshEntity(v); victim = v;
					if (x.get(6).getAsInt() == 1) { v.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.SHIELD)); v.startUsingItem(net.minecraft.world.InteractionHand.MAIN_HAND); }
					continue; }
				else if (kind.equals("place")) { // [тик, "place", x, y, z, предмет, поворот] — игрок (FakePlayer) смотрит с поворотом yaw (0 — юг, 90 — запад, 180 — север, 270 — восток) и ставит предмет на верх блока x,y-1,z
					BlockPos q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt() - 1, x.get(4).getAsInt());
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); float yaw = x.get(6).getAsFloat();
					pl.snapTo(q.getX() + .5 - 2 * Math.sin(Math.toRadians(-yaw)), q.getY() + 1, q.getZ() + .5 - 2 * Math.cos(Math.toRadians(yaw)), yaw, 45);
					var stack = new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(5).getAsString())));
					pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack);
					spawns = preSpawns != null ? preSpawns : new JsonArray(); // иссушитель из черепов
					stack.useOn(new net.minecraft.world.item.context.UseOnContext(pl, net.minecraft.world.InteractionHand.MAIN_HAND,
						new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(q).add(0, .5, 0), net.minecraft.core.Direction.UP, q, false)));
					preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("use")) { use(level, new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt())); continue; }
				else if (kind.equals("beast")) { // [тик, "beast", вид, x, y, z, поворот, зерно] — живой моб с ИИ; всё его случайное — от зерна
					var m = (net.minecraft.world.entity.Mob) BuiltInRegistries.ENTITY_TYPE.getValue(net.minecraft.resources.Identifier.parse(x.get(2).getAsString())).create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND); float yaw = x.get(6).getAsFloat();
					m.snapTo(x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(5).getAsDouble(), yaw, 0); m.setYHeadRot(yaw); m.yBodyRot = yaw; m.setPersistenceRequired();
					if (m instanceof net.minecraft.world.entity.animal.chicken.Chicken c) c.eggTime = x.size() > 10 ? x.get(10).getAsInt() : 1000000; // 11-е — через сколько тиков снесёт яйцо
					if (x.size() > 9 && (m instanceof net.minecraft.world.entity.animal.cow.Cow || m instanceof net.minecraft.world.entity.animal.pig.Pig || m instanceof net.minecraft.world.entity.animal.chicken.Chicken)) breed(m, x.get(9).getAsString()); // 10-е — вид: warm, cold
					if (x.size() > 8 && m instanceof net.minecraft.world.entity.AgeableMob g) { g.setAge(x.get(8).getAsInt()); m.snapTo(x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(5).getAsDouble(), yaw, 0); } // 9-е — возраст: меньше нуля — детёныш
					if (x.size() > 8 && x.get(8).getAsInt() < 0 && m instanceof net.minecraft.world.entity.monster.zombie.Zombie z) z.setBaby(true);
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.monster.cubemob.AbstractCubeMob cube) { cube.setSize(x.get(9).getAsInt(), true); var mc = cube.getMoveControl(); Class<?> cc = mc.getClass(); if (m instanceof net.minecraft.world.entity.monster.cubemob.SulfurCube) cc = cc.getSuperclass(); var fy = cc.getDeclaredField("yRot"); fy.setAccessible(true); fy.setFloat(mc, yaw); } // размер слизня; сторона хода — из зерна не восстановить, ставим как поворот
					if (m instanceof net.minecraft.world.entity.monster.skeleton.WitherSkeleton || m instanceof net.minecraft.world.entity.monster.zombie.ZombifiedPiglin) { // меч, как после finalizeSpawn
						boolean w = m instanceof net.minecraft.world.entity.monster.skeleton.WitherSkeleton; m.setItemSlot(net.minecraft.world.entity.EquipmentSlot.MAINHAND, new net.minecraft.world.item.ItemStack(w ? net.minecraft.world.item.Items.STONE_SWORD : net.minecraft.world.item.Items.GOLDEN_SWORD));
						if (w) { m.getAttribute(net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_DAMAGE).setBaseValue(4); ((net.minecraft.world.entity.monster.skeleton.AbstractSkeleton) m).reassessWeaponGoal(); } }
					else if (m instanceof net.minecraft.world.entity.monster.skeleton.AbstractSkeleton) m.setItemSlot(net.minecraft.world.entity.EquipmentSlot.MAINHAND, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.BOW)); // create без finalizeSpawn лук не даёт
					((net.minecraft.util.RandomSource) field(Entity.class, "random", m)).setSeed(x.get(7).getAsLong());
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.monster.PatrollingMonster pat && x.get(9).isJsonArray()) { JsonArray goal = x.get(9).getAsJsonArray(); pat.setPatrolLeader(goal.size() > 0); if (goal.size() > 0) pat.setPatrolTarget(new BlockPos(goal.get(0).getAsInt(), goal.get(1).getAsInt(), goal.get(2).getAsInt())); } // 10-е у разбойников — в патруле: [] — рядовой, [x, y, z] — главарь и куда идёт
					if (m instanceof net.minecraft.world.entity.animal.turtle.Turtle tu) tu.setHomePos(tu.blockPosition()); // дом — где появилась (finalizeSpawn)
					if (m instanceof net.minecraft.world.entity.monster.illager.Vindicator || m instanceof net.minecraft.world.entity.monster.illager.Pillager) m.setItemSlot(net.minecraft.world.entity.EquipmentSlot.MAINHAND, new net.minecraft.world.item.ItemStack(m instanceof net.minecraft.world.entity.monster.illager.Pillager ? net.minecraft.world.item.Items.CROSSBOW : net.minecraft.world.item.Items.IRON_AXE)); // оружие ставит finalizeSpawn
					if (hog(m)) { if (x.size() > 8 && x.get(8).getAsInt() < 0 && m instanceof net.minecraft.world.entity.monster.Zoglin z) z.setBaby(true); if (x.size() > 8 && x.get(8).getAsInt() < 0 && m instanceof net.minecraft.world.entity.monster.piglin.Piglin z) z.setBaby(true);
						if (m instanceof net.minecraft.world.entity.monster.piglin.AbstractPiglin) { String arm = x.size() > 9 ? x.get(9).getAsString() : m instanceof net.minecraft.world.entity.monster.piglin.Piglin ? "golden_sword" : "golden_axe"; m.setItemSlot(net.minecraft.world.entity.EquipmentSlot.MAINHAND, new net.minecraft.world.item.ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(arm)))); } // 10-е у пиглина — оружие (ставит finalizeSpawn)
						rebrain(m); }
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.boss.enderdragon.EnderDragon dr) dr.getPhaseManager().setPhase(net.minecraft.world.entity.boss.enderdragon.phases.EnderDragonPhase.getById(x.get(9).getAsInt())); // 10-е у дракона — фаза (без неё висит на месте)
					if (m instanceof net.minecraft.world.entity.monster.warden.Warden wd) { boolean up = x.size() > 9 && x.get(9).getAsString().equals("emerge"); put(net.minecraft.world.entity.Mob.class, "persistenceRequired", wd, false); // 10-е у хранителя — «emerge» (вылезает из земли) или через сколько тиков уйти в землю (обычно 1200 — finalizeSpawn)
						wd.getBrain().setMemoryWithExpiry(net.minecraft.world.entity.ai.memory.MemoryModuleType.DIG_COOLDOWN, net.minecraft.util.Unit.INSTANCE, x.size() > 9 && !up ? x.get(9).getAsLong() : 1200L);
						if (up) { wd.setPose(net.minecraft.world.entity.Pose.EMERGING); wd.getBrain().setMemoryWithExpiry(net.minecraft.world.entity.ai.memory.MemoryModuleType.IS_EMERGING, net.minecraft.util.Unit.INSTANCE, 134L); } }
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.animal.axolotl.Axolotl ax) ax.setAirSupply(x.get(9).getAsInt()); // 10-е у аксолотля — сколько воздуха
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.animal.frog.Frog fr) fr.getBrain().setMemory(net.minecraft.world.entity.ai.memory.MemoryModuleType.LONG_JUMP_COOLDOWN_TICKS, x.get(9).getAsInt()); // у лягушки — отсчёт прыжка
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.animal.nautilus.AbstractNautilus na) na.getBrain().setMemory(net.minecraft.world.entity.ai.memory.MemoryModuleType.ATTACK_TARGET_COOLDOWN, x.get(9).getAsInt()); // у наутилуса — когда искать фугу
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.animal.frog.Tadpole) put(net.minecraft.world.entity.animal.frog.Tadpole.class, "age", m, x.get(9).getAsInt()); // у головастика — возраст
					if (m instanceof net.minecraft.world.entity.monster.Vex) m.setItemSlot(net.minecraft.world.entity.EquipmentSlot.MAINHAND, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.IRON_SWORD)); // меч ставит finalizeSpawn
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.monster.zombie.Drowned) m.setItemSlot(net.minecraft.world.entity.EquipmentSlot.MAINHAND, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.TRIDENT)); // 10-е у утопленника — с трезубцем
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.animal.dolphin.Dolphin d) d.setAirSupply(x.get(9).getAsInt()); // 10-е у дельфина — сколько воздуха
					if (m instanceof net.minecraft.world.entity.animal.equine.Llama) try { var sm = net.minecraft.world.entity.animal.equine.Llama.class.getDeclaredMethod("setStrength", int.class); sm.setAccessible(true); sm.invoke(m, 3); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } // силу даёт finalizeSpawn; без неё — 0, и детёныш роняет игру
					if (x.size() > 9 && m instanceof net.minecraft.world.entity.animal.panda.Panda pa) { var gs = x.get(9).getAsString().split(":"); for (var ge : net.minecraft.world.entity.animal.panda.Panda.Gene.values()) { if (ge.getSerializedName().equals(gs[0])) pa.setMainGene(ge); if (ge.getSerializedName().equals(gs[1])) pa.setHiddenGene(ge); } pa.setAttributes(); } // 10-е у панды — гены «главный:скрытый»
					if (m instanceof net.minecraft.world.entity.animal.fox.Fox) call(net.minecraft.world.entity.animal.fox.Fox.class, "setTargetGoals", m); // на кого охотится — ставит finalizeSpawn
					for (var wg : ((net.minecraft.world.entity.ai.goal.GoalSelector) field(net.minecraft.world.entity.Mob.class, "goalSelector", m)).getAvailableGoals()) try { // случайное из конструкторов целей — тоже от зерна
						var g = wg.getGoal(); String gn = g.getClass().getSimpleName(); if (!gn.equals("FollowFlockLeaderGoal") && !gn.equals("SleepGoal")) continue;
						var f = g.getClass().getDeclaredField(gn.equals("SleepGoal") ? "countdown" : "nextStartTick"); f.setAccessible(true); f.setInt(g, gn.equals("SleepGoal") ? m.getRandom().nextInt(70) : net.minecraft.util.Mth.positiveCeilDiv(200 + m.getRandom().nextInt(200) % 20, 2)); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
					if (m instanceof net.minecraft.world.entity.animal.squid.Squid) try { var f = net.minecraft.world.entity.animal.squid.Squid.class.getDeclaredField("tentacleSpeed"); f.setAccessible(true); f.setFloat(m, 1.0F / (m.getRandom().nextFloat() + 1.0F) * 0.2F); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } // темп щупалец — тоже от зерна
					if (m instanceof net.minecraft.world.entity.animal.golem.IronGolem g) { folk.add(g); if (x.size() > 9) g.setPlayerCreated(true); }
					if (m instanceof net.minecraft.world.entity.boss.wither.WitherBoss) folk.add(m);
					if (m instanceof net.minecraft.world.entity.npc.wanderingtrader.WanderingTrader) folk.add(m); // сделки — от зерна (LootMixin)
					if (m instanceof net.minecraft.world.entity.npc.villager.Villager v) { folk.add(v); v.refreshBrain(level); } // ум заново: задержки датчиков — от зерна; случайное мира и перемешивание — VillagerMixin, ShuffleMixin
					if (m instanceof net.minecraft.world.entity.animal.goat.Goat g) { goat(g); if (x.size() > 9) { var o = x.getAsJsonArray().get(9).getAsJsonArray(); // 10-е у козы — [отсчёт прыжка, отсчёт тарана, орущая (0/1)]: их ставит finalizeSpawn
						g.getBrain().setMemory(net.minecraft.world.entity.ai.memory.MemoryModuleType.LONG_JUMP_COOLDOWN_TICKS, o.get(0).getAsInt()); g.getBrain().setMemory(net.minecraft.world.entity.ai.memory.MemoryModuleType.RAM_COOLDOWN_TICKS, o.get(1).getAsInt()); if (o.size() > 2) g.setScreamingGoat(o.get(2).getAsInt() == 1); } }
					spawns = preSpawns != null ? preSpawns : new JsonArray(); level.addFreshEntity(m); if (m instanceof net.minecraft.world.entity.animal.golem.AbstractGolem) { ((net.minecraft.util.RandomSource) field(Entity.class, "random", m)).setSeed(x.get(7).getAsLong()); if (pet(m)) rebrain(m); }
					if (m instanceof net.minecraft.world.entity.animal.bee.Bee q) { bee(q, x.get(7).getAsLong()); if (x.size() > 9) { var o = x.get(9).getAsJsonArray(); // 10-е у пчелы — [с пыльцой 0/1, улей [x, y, z] или null, тиков без пыльцы]
						if (o.get(0).getAsInt() == 1) try { var sn = net.minecraft.world.entity.animal.bee.Bee.class.getDeclaredMethod("setHasNectar", boolean.class); sn.setAccessible(true); sn.invoke(q, true); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
						if (!o.get(1).isJsonNull()) { int[] h = ints(o.get(1).getAsJsonArray(), 0, 3); q.setHivePos(new BlockPos(h[0], h[1], h[2])); } if (o.size() > 2) put(net.minecraft.world.entity.animal.bee.Bee.class, "ticksWithoutNectarSinceExitingHive", q, o.get(2).getAsInt()); } }
					preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("time")) { cmd(server, "time set " + x.get(2).getAsInt()); continue; } // [тик, "time", время суток]
				else if (kind.equals("brush")) { // [тик, "brush", x, y, z, сторона] — взмах кистью (BrushableBlockEntity.brush)
					BlockPos q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); booms = new JsonArray();
					if (level.getBlockEntity(q) instanceof net.minecraft.world.level.block.entity.BrushableBlockEntity bb) bb.brush(level.getGameTime(), level, net.fabricmc.fabric.api.entity.FakePlayer.get(level), net.minecraft.core.Direction.byName(x.get(5).getAsString()), new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.BRUSH));
					preSpawns = spawns; log = null; spawns = null; booms = null; continue; }
				else if (kind.equals("weather")) { // [тик, "weather", ясно, до перемены, дождь?, гроза?] — setWeatherParameters; дальше погода меняется сама
					level.getGameRules().set(GameRules.ADVANCE_WEATHER, true, server); server.setWeatherParameters(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsBoolean(), x.get(5).getAsBoolean()); if (skies == null) skies = new JsonArray(); continue; }
				else if (kind.equals("flame")) { // [тик, "flame", x, y, z, зерно] — тик огня (FireBlock.tick) со случайным мира от зерна
					BlockPos q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); booms = new JsonArray();
					level.getRandom().setSeed(x.get(5).getAsLong()); level.getBlockState(q).tick(level, q, level.getRandom()); preSpawns = spawns; log = null; spawns = null; booms = null; continue; }
				else if (kind.equals("open")) { // [тик, "open", x, y, z, 1/0] — игрок открыл сундук, закрыл
					BlockPos q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); var st = level.getBlockState(q); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); pl.snapTo(q.getX() + .5, q.getY() + 1, q.getZ() + 2.5, 0, 0);
					var box = net.minecraft.world.level.block.ChestBlock.getContainer((net.minecraft.world.level.block.ChestBlock) st.getBlock(), st, level, q, true); if (x.get(5).getAsInt() != 0) box.startOpen(pl); else box.stopOpen(pl); continue; }
				else if (kind.equals("age")) { // [тик, "age", x0, y0, z0, x1, y1, z1, зерно, кругов] — случайные тики всей коробки по кругу (y, z, x), случайное мира — от зерна
					log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); booms = new JsonArray(); level.getRandom().setSeed(x.get(8).getAsLong());
					for (int go = x.get(9).getAsInt(); go > 0; go--) for (int by = x.get(3).getAsInt(); by <= x.get(6).getAsInt(); by++) for (int bz = x.get(4).getAsInt(); bz <= x.get(7).getAsInt(); bz++) for (int bx = x.get(2).getAsInt(); bx <= x.get(5).getAsInt(); bx++) {
						BlockPos q = new BlockPos(bx, by, bz); var st = level.getBlockState(q); if (st.isRandomlyTicking()) st.randomTick(level, q, level.getRandom()); }
					preSpawns = spawns; log = null; spawns = null; booms = null; continue; }
				else if (kind.equals("rtick")) { // [тик, "rtick", x, y, z] — случайный тик блока (BlockState.randomTick)
					BlockPos q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); booms = new JsonArray();
					level.getBlockState(q).randomTick(level, q, level.getRandom()); preSpawns = spawns; log = null; spawns = null; booms = null; continue; }
				else if (kind.equals("drip") || kind.equals("stalk")) { // [тик, "drip", x, y, z] — с сосульки точно капнет (maybeTransferFluid); [тик, "stalk", x, y, z, 1] — растёт она сама, 0 — сталагмит под ней
					BlockPos q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); var st = level.getBlockState(q); log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); booms = new JsonArray();
					if (kind.equals("drip")) net.minecraft.world.level.block.PointedDripstoneBlock.maybeTransferFluid(st, level, q, 0); else { long seed = 0; while (net.minecraft.util.RandomSource.create(seed).nextBoolean() != (x.get(5).getAsInt() == 1)) seed++; ((net.minecraft.world.level.block.SpeleothemBlock) st.getBlock()).growStalactiteOrStalagmiteIfPossible(st, level, q, net.minecraft.util.RandomSource.create(seed)); }
					preSpawns = spawns; log = null; spawns = null; booms = null; continue; }
				else if (kind.equals("item")) { // [тик, "item", x, y, z, предмет, сколько] — предмет лежит (без скорости; вместо названия — стопка целиком, с компонентами); 8-е — через сколько тиков можно поднять (игрок бросил — 40)
					spawns = preSpawns != null ? preSpawns : new JsonArray(); var lying = new net.minecraft.world.entity.item.ItemEntity(level, x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(5).isJsonObject() ? net.minecraft.world.item.ItemStack.CODEC.parse(level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE), x.get(5)).getOrThrow() : new net.minecraft.world.item.ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(5).getAsString())), x.get(6).getAsInt()), 0, 0, 0); if (x.size() > 7) lying.setPickUpDelay(x.get(7).getAsInt()); level.addFreshEntity(lying); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("hold")) { // [тик, "hold", предмет] — у игрока в руке («» — ничего)
					String id = x.get(2).getAsString(); net.fabricmc.fabric.api.entity.FakePlayer.get(level).setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, id.isEmpty() ? net.minecraft.world.item.ItemStack.EMPTY : new net.minecraft.world.item.ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(id)), 64)); continue; }
				else if (kind.equals("feed")) { // [тик, "feed", x, y, z, предмет] — игрок жмёт предметом по мобу, ближайшему к точке (Player.interactOn): накормить, постричь; в руке потом — то, что было
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var hand = net.minecraft.world.InteractionHand.MAIN_HAND; var had = pl.getItemInHand(hand).copy(); var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
					var m = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, new AABB(c, c).inflate(16), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null);
					pl.setItemInHand(hand, new net.minecraft.world.item.ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(5).getAsString())), 1));
					spawns = preSpawns != null ? preSpawns : new JsonArray(); tapes = preTapes != null ? preTapes : new JsonArray();
					if (m != null) pl.interactOn(m, hand, m.position());
					preSpawns = spawns; spawns = null; preTapes = tapes; tapes = null; pl.setItemInHand(hand, had); continue; }
				else if (kind.equals("fruit")) { // [тик, "fruit", x, y, z] — ближайший к точке моб съел плод хоруса (TeleportRandomlyConsumeEffect): случайное — его собственное, от зерна
					var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
					var m = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, new AABB(c, c).inflate(24), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null);
					if (m != null) new net.minecraft.world.item.consume_effects.TeleportRandomlyConsumeEffect().apply(level, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.CHORUS_FRUIT), m); continue; }
				else if (kind.equals("dose")) { // [тик, "dose", x, y, z, [[эффект, тиков, усилитель]…]] — ближайшему к точке мобу
					var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
					var m = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, new AABB(c, c).inflate(24), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null);
					if (m != null) for (var d : x.get(5).getAsJsonArray()) { var q = d.getAsJsonArray(); m.addEffect(new net.minecraft.world.effect.MobEffectInstance(BuiltInRegistries.MOB_EFFECT.get(net.minecraft.resources.Identifier.parse("minecraft:" + q.get(0).getAsString())).orElseThrow(), q.get(1).getAsInt(), q.get(2).getAsInt())); }
					continue; }
				else if (kind.equals("cure")) { // [тик, "cure", x, y, z, тиков] — ближайший зомби-житель, которого уже лечат: осталось столько
					var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
					var m = level.getEntitiesOfClass(net.minecraft.world.entity.monster.zombie.ZombieVillager.class, new AABB(c, c).inflate(24)).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null);
					if (m != null) { var f = net.minecraft.world.entity.monster.zombie.ZombieVillager.class.getDeclaredField("villagerConversionTime"); f.setAccessible(true); if (f.getInt(m) > 0) f.setInt(m, x.get(5).getAsInt()); } continue; }
				else if (kind.equals("chop")) { // [тик, "chop", x, y, z] — игрок в творческом ломает блок (ServerPlayerGameMode.destroyBlock); ещё 1 в конце — блок пропал сам (removeBlock)
					if (x.size() > 5) { level.removeBlock(new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()), false); continue; }
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); boolean had = pl.getAbilities().instabuild; pl.getAbilities().instabuild = true;
					pl.gameMode.destroyBlock(new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt())); pl.getAbilities().instabuild = had; continue; }
				else if (kind.equals("rocket")) { // [тик, "rocket", x, y, z, стопка] — пустить ракету с земли (FireworkRocketItem.useOn)
					spawns = preSpawns != null ? preSpawns : new JsonArray(); level.addFreshEntity(new net.minecraft.world.entity.projectile.FireworkRocketEntity(level, x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), net.minecraft.world.item.ItemStack.CODEC.parse(level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE), x.get(5)).getOrThrow())); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("eye")) { // [тик, "eye", x, y, z, x2, y2, z2] — око Эндера отсюда к этой точке (EnderEyeItem.use)
					var ey = new net.minecraft.world.entity.projectile.EyeOfEnder(level, x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()); ey.setItem(new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.ENDER_EYE));
					ey.signalTo(new net.minecraft.world.phys.Vec3(x.get(5).getAsDouble(), x.get(6).getAsDouble(), x.get(7).getAsDouble())); spawns = preSpawns != null ? preSpawns : new JsonArray(); level.addFreshEntity(ey); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("glide")) { // [тик, "glide", x, y, z, поворот, наклон, vx, vy, vz] — стойка летит на элитрах (LivingEntity.travelFallFlying — как у игрока)
					spawns = preSpawns != null ? preSpawns : new JsonArray(); var st = new net.minecraft.world.entity.decoration.ArmorStand(level, x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()); st.snapTo(st.getX(), st.getY(), st.getZ(), x.get(5).getAsFloat(), x.get(6).getAsFloat());
					st.setItemSlot(net.minecraft.world.entity.EquipmentSlot.CHEST, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.ELYTRA)); st.setDeltaMovement(x.get(7).getAsDouble(), x.get(8).getAsDouble(), x.get(9).getAsDouble());
					try { var m = Entity.class.getDeclaredMethod("setSharedFlag", int.class, boolean.class); m.setAccessible(true); m.invoke(st, 7, true); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
					level.addFreshEntity(st); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("boost")) { // [тик, "boost", какая по счёту стойка, стопка] — ракета в полёте
					spawns = preSpawns != null ? preSpawns : new JsonArray(); var l = level.getEntitiesOfClass(net.minecraft.world.entity.decoration.ArmorStand.class, AABB.of(wide).inflate(far)); l.sort(java.util.Comparator.comparingInt(Entity::getId));
					level.addFreshEntity(new net.minecraft.world.entity.projectile.FireworkRocketEntity(level, net.minecraft.world.item.ItemStack.CODEC.parse(level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE), x.get(3)).getOrThrow(), l.get(x.get(2).getAsInt()))); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("boat")) { // [тик, "boat", вид, x, y, z, поворот] — лодка
					spawns = preSpawns != null ? preSpawns : new JsonArray(); var bt = BuiltInRegistries.ENTITY_TYPE.getValue(net.minecraft.resources.Identifier.parse(x.get(2).getAsString())).create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND);
					bt.snapTo(x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(5).getAsDouble(), x.get(6).getAsFloat(), 0); level.addFreshEntity(bt); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("row") || kind.equals("bash")) { // [тик, "row", x, y, z] — игрок садится в ближайшую к точке лодку (дальше — "input", "dismount"); [тик, "bash", x, y, z, урон] — бьёт её
					var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level);
					var bt = level.getEntitiesOfClass(net.minecraft.world.entity.vehicle.boat.AbstractBoat.class, new AABB(c, c).inflate(8)).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null); if (bt == null) { System.out.println("MF-GameDump: нет лодки у " + c); continue; }
					if (kind.equals("bash")) { spawns = preSpawns != null ? preSpawns : new JsonArray(); bt.hurtServer(level, level.damageSources().playerAttack(pl), x.get(5).getAsFloat()); preSpawns = spawns; spawns = null; continue; }
					pl.stopRiding(); pl.setLastClientInput(net.minecraft.world.entity.player.Input.EMPTY); pl.snapTo(bt.getX(), bt.getY(), bt.getZ(), bt.getYRot(), 0); pl.setPose(net.minecraft.world.entity.Pose.STANDING);
					((mf.gamedump.mixin.RideAccess) pl).mfSetVehicle(bt); ((mf.gamedump.mixin.RideAccess) bt).mfAddPassenger(pl); continue; }
				else if (kind.equals("chart")) { // [тик, "chart", x, y, z, поворот, масштаб] — игрок (FakePlayer) здесь, в руке новая карта; без масштаба — перешёл с той же. Дальше карта «тикает» в руке каждый тик: rec.chart
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(5).getAsFloat(), 0);
					if (x.size() > 6) { chart = net.minecraft.world.item.MapItem.create(level, pl.getBlockX(), pl.getBlockZ(), x.get(6).getAsByte(), true, false); pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, chart); chartWas = new byte[16384]; chartMarks = ""; if (charts == null) charts = new JsonArray(); }
					continue; }
				else if (kind.equals("flag")) { // [тик, "flag", x, y, z] — картой по флагу (MapItem.useOn)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt());
					chart.useOn(new net.minecraft.world.item.context.UseOnContext(pl, net.minecraft.world.InteractionHand.MAIN_HAND, new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(pos), net.minecraft.core.Direction.UP, pos, false))); continue; }
				else if (kind.equals("rack")) { // [тик, "rack", x, y, z, поворот, [ботинки, поножи, нагрудник, шлем]] — стойка для брони («» — пусто)
					spawns = preSpawns != null ? preSpawns : new JsonArray(); var st = new net.minecraft.world.entity.decoration.ArmorStand(level, x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()); st.snapTo(st.getX(), st.getY(), st.getZ(), x.get(5).getAsFloat(), 0);
					var at = new net.minecraft.world.entity.EquipmentSlot[] { net.minecraft.world.entity.EquipmentSlot.FEET, net.minecraft.world.entity.EquipmentSlot.LEGS, net.minecraft.world.entity.EquipmentSlot.CHEST, net.minecraft.world.entity.EquipmentSlot.HEAD };
					for (int j = 0; j < 4; j++) { String id = x.get(6).getAsJsonArray().get(j).getAsString(); if (!id.isEmpty()) st.setItemSlot(at[j], new net.minecraft.world.item.ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(id)))); }
					level.addFreshEntity(st); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("smack")) { // [тик, "smack", x, y, z] — игрок бьёт стойку, ближайшую к точке
					spawns = preSpawns != null ? preSpawns : new JsonArray(); double sx = x.get(2).getAsDouble(), sy = x.get(3).getAsDouble(), sz = x.get(4).getAsDouble();
					var st = level.getEntitiesOfClass(net.minecraft.world.entity.decoration.ArmorStand.class, new AABB(sx - 4, sy - 4, sz - 4, sx + 4, sy + 4, sz + 4)).stream().min(java.util.Comparator.comparingDouble(e -> e.distanceToSqr(sx, sy, sz))).orElse(null);
					if (st != null) st.hurtServer(level, level.damageSources().playerAttack(net.fabricmc.fabric.api.entity.FakePlayer.get(level)), 1); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("wound")) { // [тик, "wound", x, y, z, здоровье] — у ближайшего моба теперь столько здоровья (без удара и врага)
					var wa = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()); level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, new net.minecraft.world.phys.AABB(wa, wa).inflate(16), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.distanceToSqr(wa))).ifPresent(e -> e.setHealth(x.get(5).getAsFloat())); continue; }
				else if (kind.equals("grit")) { // [тик, "grit", x, y, z, ломает ли двери 0/1, шанс позвать подмогу] — ближайшему зомби
					var z = level.getEntitiesOfClass(net.minecraft.world.entity.monster.zombie.Zombie.class, new AABB(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()).inflate(4)).stream().min(java.util.Comparator.comparingDouble(e -> e.distanceToSqr(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()))).orElseThrow();
					z.setCanBreakDoors(x.get(5).getAsInt() == 1); z.getAttribute(net.minecraft.world.entity.ai.attributes.Attributes.SPAWN_REINFORCEMENTS_CHANCE).setBaseValue(x.get(6).getAsDouble()); continue; }
				else if (kind.equals("beat")) { // [тик, "beat", x, y, z, урон] — игрок (FakePlayer) из этой точки бьёт ближайшего моба (hurtServer)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var was = pl.position(); float wy = pl.getYRot(), wp = pl.getXRot(); pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), 0, 0);
					var m = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, pl.getBoundingBox().inflate(16), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.distanceToSqr(pl))).orElse(null);
					spawns = preSpawns != null ? preSpawns : new JsonArray(); // добыча и опыт с убитого — в запись
					if (m != null) { pl.tickCount = (int) level.getGameTime(); pl.setLastHurtMob(m); beating = true; if (tough) level.getGameRules().set(GameRules.SPAWN_MOBS, true, server); m.hurtServer(level, level.damageSources().playerAttack(pl), x.get(5).getAsFloat()); if (tough) level.getGameRules().set(GameRules.SPAWN_MOBS, false, server); beating = false; } preSpawns = spawns; spawns = null; // Player.attack: волк заступается
					pl.snapTo(was.x, was.y, was.z, wy, wp); pl.setYHeadRot(wy); continue; }
				else if (kind.equals("fight")) { war(level, x.get(2).getAsInt() == 1, x.get(3).getAsInt() == 1, x.get(4).getAsInt()); continue; } // [тик, "fight", убит, убивали раньше, y портала] — бой с драконом
				else if (kind.equals("gem")) { // [тик, "gem", x, y, z, 1] — кристалл Края; 1 — поставил игрок (EndCrystalItem.useOn): возрождение
					spawns = preSpawns != null ? preSpawns : new JsonArray(); level.addFreshEntity(new net.minecraft.world.entity.boss.enderdragon.EndCrystal(level, x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble())); if (x.size() > 5 && fight != null) fight.tryRespawn(); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("smite")) { // [тик, "smite", x, y, z, урон, часть] — игрок из этой точки бьёт дракона по части тела (EnderDragonPart.hurtServer); часть −1 — ближайший кристалл
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var was = pl.position(); pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), 0, 0); int part = x.get(6).getAsInt(); Entity o = null;
					var box = AABB.of(wide).inflate(far); if (part >= 0) for (var d : level.getEntitiesOfClass(net.minecraft.world.entity.boss.enderdragon.EnderDragon.class, box)) o = d.getSubEntities()[part]; else o = level.getEntitiesOfClass(net.minecraft.world.entity.boss.enderdragon.EndCrystal.class, box).stream().min(java.util.Comparator.comparingDouble(e -> e.distanceToSqr(pl))).orElse(null);
					log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); booms = new JsonArray(); if (o != null) o.hurtServer(level, level.damageSources().playerAttack(pl), x.get(5).getAsFloat());
					if (!booms.isEmpty()) boomTicks.add(booms); booms = null; log = null; preSpawns = spawns; spawns = null; pl.snapTo(was.x, was.y, was.z, 0, 0); continue; }
				else if (kind.equals("maul")) { // [тик, "maul", x, y, z, x2, y2, z2, урон] — ближайшего к первой точке моба кусает ближайший ко второй (mobAttack)
					var near = new net.minecraft.world.entity.Mob[2]; for (int i = 0; i < 2; i++) { var c = new net.minecraft.world.phys.Vec3(x.get(2 + i * 3).getAsDouble(), x.get(3 + i * 3).getAsDouble(), x.get(4 + i * 3).getAsDouble()); near[i] = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, new AABB(c, c).inflate(16), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null); }
					spawns = preSpawns != null ? preSpawns : new JsonArray(); if (near[0] != null && near[1] != null) near[0].hurtServer(level, level.damageSources().mobAttack(near[1]), x.get(8).getAsFloat()); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("tie")) { // [тик, "tie", x, y, z, x2, y2, z2] — ближайший к первой точке моб — на поводке у ближайшего ко второй (как лама у торговца)
					var near = new net.minecraft.world.entity.Mob[2]; for (int i = 0; i < 2; i++) { var c = new net.minecraft.world.phys.Vec3(x.get(2 + i * 3).getAsDouble(), x.get(3 + i * 3).getAsDouble(), x.get(4 + i * 3).getAsDouble()); near[i] = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, new AABB(c, c).inflate(16), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null); }
					near[0].setLeashedTo(near[1], true); continue; }
				else if (kind.equals("knot")) { // [тик, "knot", x, y, z] — игрок нажал на забор или на узел на нём пустой рукой
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); var hand = net.minecraft.world.InteractionHand.MAIN_HAND; pl.setItemInHand(hand, net.minecraft.world.item.ItemStack.EMPTY);
					spawns = preSpawns != null ? preSpawns : new JsonArray(); var kn = net.minecraft.world.entity.decoration.LeashFenceKnotEntity.getKnot(level, q); if (kn.isPresent()) kn.get().interact(pl, hand, kn.get().position()); else net.minecraft.world.item.LeadItem.bindPlayerMobs(pl, level, q); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("job")) { // [тик, "job", x, y, z, профессия, одежда, уровень] — ближайшему жителю дали профессию (Villager.setVillagerData): прежние сделки забыты
					if (!(trader(level, x) instanceof net.minecraft.world.entity.npc.villager.Villager v)) continue; var ra = level.registryAccess(); var id = net.minecraft.resources.Identifier.withDefaultNamespace(x.get(5).getAsString());
					v.setVillagerData(v.getVillagerData().withProfession(ra, net.minecraft.resources.ResourceKey.create(net.minecraft.core.registries.Registries.VILLAGER_PROFESSION, id))
						.withType(ra, net.minecraft.resources.ResourceKey.create(net.minecraft.core.registries.Registries.VILLAGER_TYPE, net.minecraft.resources.Identifier.withDefaultNamespace(x.get(6).getAsString()))).withLevel(x.get(7).getAsInt())); continue; }
				else if (kind.equals("greet")) { var v = trader(level, x); // [тик, "greet", x, y, z] — ближайший житель заметил игрока (память INTERACTION_TARGET): болванчика датчики не видят
					if (v != null) v.getBrain().setMemory(net.minecraft.world.entity.ai.memory.MemoryModuleType.INTERACTION_TARGET, net.fabricmc.fabric.api.entity.FakePlayer.get(level)); continue; }
				else if (kind.equals("trade")) { // [тик, "trade", x, y, z, [номера сделок]] — игрок открывает торговлю с ближайшим жителем (если ещё не открыл) и покупает по очереди (MerchantMenu: выбрал, положил цену, взял товар); null — закрыл
					var v = trader(level, x); if (v == null) continue; var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var hand = net.minecraft.world.InteractionHand.MAIN_HAND;
					if (x.get(5).isJsonNull()) { v.setTradingPlayer(null); continue; }
					spawns = preSpawns != null ? preSpawns : new JsonArray();
					if (!v.isTrading()) pl.interactOn(v, hand, v.position());
					if (v.isTrading()) for (JsonElement el2 : x.get(5).getAsJsonArray()) { int i = el2.getAsInt(); if (i >= v.getOffers().size()) continue;
						var menu = new net.minecraft.world.inventory.MerchantMenu(0, pl.getInventory(), v); var of = v.getOffers().get(i); menu.setSelectionHint(i);
						menu.getSlot(0).set(of.getCostA().copy()); if (!of.getCostB().isEmpty()) menu.getSlot(1).set(of.getCostB().copy());
						var res = menu.getSlot(2); if (res.hasItem() && res.mayPickup(pl)) res.onTake(pl, res.remove(res.getItem().getCount())); }
					preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("tame")) { // [тик, "tame", x, y, z] — ближайшая к точке лошадь (осёл, мул) приручена игроком (AbstractHorse.tameWithName)
					var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
					level.getEntitiesOfClass(net.minecraft.world.entity.animal.equine.AbstractHorse.class, new AABB(c, c).inflate(16)).stream().min(java.util.Comparator.comparingDouble(m -> m.position().distanceToSqr(c))).ifPresent(m -> m.tameWithName(net.fabricmc.fabric.api.entity.FakePlayer.get(level))); continue; }
				else if (kind.equals("mount")) { // [тик, "mount", x, y, z] — игрок с пустой рукой садится на ближайшую лошадь (mobInteract; дальше — как "ride"); уже верхом — ничего
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); if (pl.isPassenger()) continue; var hand = net.minecraft.world.InteractionHand.MAIN_HAND; var had = pl.getItemInHand(hand).copy();
					var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
					var m = level.getEntitiesOfClass(net.minecraft.world.entity.animal.Animal.class, new AABB(c, c).inflate(16), e -> e instanceof net.minecraft.world.entity.animal.equine.AbstractHorse || e instanceof net.minecraft.world.entity.monster.Strider || e instanceof net.minecraft.world.entity.animal.pig.Pig).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null); if (m == null) continue;
					pl.setItemInHand(hand, net.minecraft.world.item.ItemStack.EMPTY); pl.interactOn(m, hand, m.position()); pl.setItemInHand(hand, had); pl.setPose(net.minecraft.world.entity.Pose.STANDING);
					((mf.gamedump.mixin.RideAccess) pl).mfSetVehicle(m); ((mf.gamedump.mixin.RideAccess) m).mfAddPassenger(pl); continue; }
				else if (kind.equals("ride")) { // [тик, "ride", cx, cy, cz, поворот] — игрок (FakePlayer) садится в ближайшую к точке вагонетку (Minecart.interact → startRiding)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level);
					var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
					var cart = level.getEntitiesOfClass(net.minecraft.world.entity.vehicle.minecart.AbstractMinecart.class, new net.minecraft.world.phys.AABB(c, c).inflate(1.5)).stream().min(java.util.Comparator.comparingDouble(m -> m.position().distanceToSqr(c))).orElse(null);
					if (cart != null) { pl.stopRiding(); pl.setLastClientInput(net.minecraft.world.entity.player.Input.EMPTY); pl.snapTo(cart.getX(), cart.getY(), cart.getZ(), x.get(5).getAsFloat(), 0); pl.setYHeadRot(x.get(5).getAsFloat()); pl.setPose(net.minecraft.world.entity.Pose.STANDING); ((mf.gamedump.mixin.RideAccess) pl).mfSetVehicle(cart); ((mf.gamedump.mixin.RideAccess) cart).mfAddPassenger(pl); } // FakePlayer.startRiding всегда false — сажаем как Entity.startRiding
					else System.out.println("MF-GameDump: ride — нет вагонетки у " + c);
					continue; }
				else if (kind.equals("input")) { // [тик, "input", вперёд, влево, поворот] — седок жмёт кнопки: вперёд 1 / назад −1, влево 1 / вправо −1 (ServerPlayer.lastClientInput)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); int f = x.get(2).getAsInt(), l = x.get(3).getAsInt(); float yaw = x.get(4).getAsFloat();
					pl.setYRot(yaw); pl.setYHeadRot(yaw); pl.setLastClientInput(new net.minecraft.world.entity.player.Input(f > 0, f < 0, l > 0, l < 0, false, false, false));
					continue; }
				else if (kind.equals("whip")) { // [тик, "whip"] — верхом с приманкой на удочке: рывок (FoodOnAStickItem.use)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); pl.getMainHandItem().use(level, pl, net.minecraft.world.InteractionHand.MAIN_HAND); continue; }
				else if (kind.equals("dismount")) { // [тик, "dismount"] — седок слезает
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); pl.setLastClientInput(net.minecraft.world.entity.player.Input.EMPTY); pl.stopRiding();
					continue; }
				else if (kind.equals("interact") || kind.equals("attack")) { // [тик, "interact", x, y, z, предмет, cx, cy, cz] — болванчик стоит ногами в x,y,z и жмёт предметом по ближайшей
					// вагонетке у точки cx,cy,cz (Player.interactOn); [тик, "attack", x, y, z, урон, cx, cy, cz] — бьёт её (hurtServer, урон игрока)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), 0, 0);
					var c = new net.minecraft.world.phys.Vec3(x.get(6).getAsDouble(), x.get(7).getAsDouble(), x.get(8).getAsDouble());
					var cart = level.getEntitiesOfClass(net.minecraft.world.entity.vehicle.minecart.AbstractMinecart.class, new net.minecraft.world.phys.AABB(c, c).inflate(1)).stream().min(java.util.Comparator.comparingDouble(m -> m.position().distanceToSqr(c))).orElse(null);
					if (cart != null) {
						spawns = preSpawns != null ? preSpawns : new JsonArray();
						if (kind.equals("interact")) { var stack = new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(5).getAsString())), 16);
							pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack); pl.interactOn(cart, net.minecraft.world.InteractionHand.MAIN_HAND, cart.position()); }
						else cart.hurtServer(level, level.damageSources().playerAttack(pl), x.get(5).getAsFloat());
						preSpawns = spawns; spawns = null;
					}
					continue; }
				else if (kind.equals("put")) { // [тик, "put", x, y, z, грань, предмет, поворот, наклон, [x, y, z нажатия в клетке]?, присел?] — игрок ставит предмет, нажав по грани блока (без окна самого блока)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); var face = net.minecraft.core.Direction.byName(x.get(5).getAsString()); float yaw = x.get(7).getAsFloat();
					pl.snapTo(pos.getX() + .5, pos.getY() + 30, pos.getZ() + .5, yaw, x.get(8).getAsFloat()); pl.setYHeadRot(yaw); pl.yHeadRotO = yaw;
					var at = net.minecraft.world.phys.Vec3.atCenterOf(pos).add(net.minecraft.world.phys.Vec3.atLowerCornerOf(face.getUnitVec3i()).scale(.5)); if (x.size() > 9 && x.get(9).isJsonArray()) { var h = x.get(9).getAsJsonArray(); at = new net.minecraft.world.phys.Vec3(pos.getX() + h.get(0).getAsDouble(), pos.getY() + h.get(1).getAsDouble(), pos.getZ() + h.get(2).getAsDouble()); }
					var stack = new net.minecraft.world.item.ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(6).getAsString()))); pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack); pl.setShiftKeyDown(x.size() > 10 && x.get(10).getAsBoolean());
					spawns = preSpawns != null ? preSpawns : new JsonArray();
					stack.useOn(new net.minecraft.world.item.context.UseOnContext(pl, net.minecraft.world.InteractionHand.MAIN_HAND, new net.minecraft.world.phys.BlockHitResult(at, face, pos, false)));
					pl.setShiftKeyDown(false); preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("omen")) { // [тик, "omen", сила] — у игрока (FakePlayer) дурной знак
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); pl.removeAllEffects(); pl.addEffect(new net.minecraft.world.effect.MobEffectInstance(net.minecraft.world.effect.MobEffects.BAD_OMEN, 120000, x.get(2).getAsInt())); continue; }
				else if (kind.equals("key")) { // [тик, "key", x, y, z, предмет] — игрок (FakePlayer), не сходя с места, жмёт предметом по хранилищу; keys — что осталось в руке
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); var hand = net.minecraft.world.InteractionHand.MAIN_HAND;
					var stack = new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(5).getAsString()))); pl.setItemInHand(hand, stack);
					spawns = preSpawns != null ? preSpawns : new JsonArray(); tapes = preTapes != null ? preTapes : new JsonArray();
					level.getBlockState(pos).useItemOn(stack, level, pl, hand, new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(pos), net.minecraft.core.Direction.UP, pos, false));
					JsonArray q = new JsonArray(); q.add(x.get(0)); q.add(pl.getMainHandItem().getCount()); keys.add(q); pl.setItemInHand(hand, net.minecraft.world.item.ItemStack.EMPTY);
					preSpawns = spawns; spawns = null; preTapes = tapes; tapes = null; continue; }
				else if (kind.equals("lectern")) { // [тик, "lectern", x, y, z, кнопка] — окно кафедры (LecternMenu.clickMenuButton): 1 — назад, 2 — вперёд, 3 — забрать книгу, 100 + n — страница n
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var be = (net.minecraft.world.level.block.entity.LecternBlockEntity) level.getBlockEntity(new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()));
					be.createMenu(1, pl.getInventory(), pl).clickMenuButton(pl, x.get(5).getAsInt()); pl.getInventory().clearContent(); continue; }
				else if (kind.equals("useon")) { // [тик, "useon", x, y, z, грань, предмет] — игрок (FakePlayer) жмёт предметом по грани блока (ServerPlayerGameMode.useItemOn: блок, потом предмет)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt());
					var face = net.minecraft.core.Direction.byName(x.get(5).getAsString());
					pl.snapTo(pos.getX() + .5, pos.getY() + 2, pos.getZ() + .5, 0, 90); pl.setDeltaMovement(net.minecraft.world.phys.Vec3.ZERO);
					var stack = new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(6).getAsString())));
					if (x.size() > 7) { JsonObject o = new JsonObject(); o.add("id", x.get(6)); o.addProperty("count", 1); o.add("components", x.get(7)); stack = net.minecraft.world.item.ItemStack.CODEC.parse(level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE), o).getOrThrow(); } // 8-е — свойства предмета (краска, узоры, зелье)
					pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack);
					spawns = preSpawns != null ? preSpawns : new JsonArray(); tapes = preTapes != null ? preTapes : new JsonArray(); // добыча с куста, слой компостера — лентой
					pl.gameMode.useItemOn(pl, level, stack, net.minecraft.world.InteractionHand.MAIN_HAND, new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(pos).add(net.minecraft.world.phys.Vec3.atLowerCornerOf(face.getUnitVec3i()).scale(.5)), face, pos, false));
					if (sc.has("hands")) { JsonArray h = new JsonArray(); h.add(x.get(0)); var left = pl.getItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND); if (!left.isEmpty()) h.add(net.minecraft.world.item.ItemStack.CODEC.encodeStart(level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE), left).getOrThrow()); hands.add(h); } // что осталось в руке
					preSpawns = spawns; spawns = null; preTapes = tapes; tapes = null; continue; }
				else if (kind.equals("wildhome")) { // [тик, "wildhome", x, y, z, уровень моря] — точка появления мира
					level.setRespawnData(net.minecraft.world.level.storage.LevelData.RespawnData.of(level.dimension(), new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()), 0, 0)); sea = x.get(5).getAsInt(); r.addProperty("seed", String.valueOf(level.getSeed())); continue; }
				else if (kind.equals("wild")) { // [тик, "wild", биом, группа, x, y, z, зерно, сколько раз] — NaturalSpawner от этой клетки; каждый раз — своё зерно, мобы сразу пропадают
					if (wilds == null) { wilds = new JsonArray(); wildAct = -1; } wildAct++; biomeAll(level, x.get(2).getAsString()); var cat = net.minecraft.world.entity.MobCategory.valueOf(x.get(3).getAsString().toUpperCase()); var at = new BlockPos(x.get(4).getAsInt(), x.get(5).getAsInt(), x.get(6).getAsInt());
					for (int i = 0; i < x.get(8).getAsInt(); i++) { wildTry = i; wildSeed = x.get(7).getAsLong() + i; level.getRandom().setSeed(wildSeed * 0x9E3779B97F4A7C15L); net.minecraft.world.level.NaturalSpawner.spawnCategoryForPosition(cat, level, at); wildGone(level); } continue; }
				else if (kind.equals("claim")) { // [тик, "claim", x, y, z] — все места деревни в 48 блоках заняты (как жителями)
					var pm = level.getPoiManager(); var at = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); while (pm.take(pt -> pt.is(net.minecraft.tags.PoiTypeTags.VILLAGE), (pt, pc) -> true, at, 48).isPresent()) { } continue; }
				else if (kind.equals("ring")) { // [тик, "ring", x, y, z] — позвонить в колокол
					var bp = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); ((net.minecraft.world.level.block.BellBlock) level.getBlockState(bp).getBlock()).attemptToRing(level, bp, null); continue; }
				else if (kind.equals("unclaim")) { // [тик, "unclaim", x, y, z] — все места снова свободны: деревни нет
					var pm = level.getPoiManager(); for (var cc : pm.findAll(q0 -> q0.is(net.minecraft.tags.PoiTypeTags.VILLAGE), c0 -> true, new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()), 48, net.minecraft.world.entity.ai.village.poi.PoiManager.Occupancy.IS_OCCUPIED).toList()) pm.release(cc); continue; }
				else if (kind.equals("raid")) { // [тик, "raid", x, y, z, знак, сложность, зерно, волн уже было, через сколько тиков убивать волну] — набег; были волны — новые разбойники сами не придут, пока живы вступившие
					raidWas = level.getDifficulty(); var hard = net.minecraft.world.Difficulty.byId(x.get(6).getAsInt()); server.setDifficulty(hard, true); raid = new net.minecraft.world.entity.raid.Raid(new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()), hard); raid.setRaidOmenLevel(x.get(5).getAsInt()); Class<?> rc = net.minecraft.world.entity.raid.Raid.class;
					((net.minecraft.util.RandomSource) field(rc, "random", raid)).setSeed(x.get(7).getAsLong()); if (x.get(8).getAsInt() > 0) { put(rc, "started", raid, true); put(rc, "groupsSpawned", raid, x.get(8).getAsInt()); put(rc, "raidCooldownTicks", raid, 0); } raidKill = x.get(9).getAsInt();
					raidLog = new JsonArray(); raidNew = new JsonArray(); raidBorn.clear(); @SuppressWarnings("unchecked") var rm = (Map<Integer, net.minecraft.world.entity.raid.Raid>) field(net.minecraft.world.entity.raid.Raids.class, "raidMap", level.getRaids()); rm.clear(); rm.put(777, raid); continue; }
				else if (kind.equals("join")) { // [тик, "join"] — все разбойники сцены вступают в набег
					var jl = new ArrayList<net.minecraft.world.entity.raid.Raider>(); for (Entity e : level.getAllEntities()) if (e instanceof net.minecraft.world.entity.raid.Raider rr && !rr.isRemoved()) jl.add(rr); jl.sort(java.util.Comparator.comparingInt(Entity::getId));
					for (var rr : jl) { raid.joinRaid(level, raid.getGroupsSpawned(), rr, null, true); if (rr.isPatrolLeader()) raid.setLeader(raid.getGroupsSpawned(), rr); } continue; }
				else if (kind.equals("special")) { // [тик, "special", phantom|patrol|cat|siege, биом, сложность, зерно, сколько раз, тиков без сна] — особые появления (SpecialMixin): отсчёт сразу вышел; осада — уже решена
					if (wilds == null) { wilds = new JsonArray(); wildAct = -1; } wildAct++; biomeAll(level, x.get(3).getAsString()); var before = level.getDifficulty(); server.setDifficulty(net.minecraft.world.Difficulty.byId(x.get(4).getAsInt()), true); String what = x.get(2).getAsString();
					for (var pl : level.players()) pl.getStats().setValue(pl, net.minecraft.stats.Stats.CUSTOM.get(net.minecraft.stats.Stats.TIME_SINCE_REST), x.size() > 7 ? x.get(7).getAsInt() : 0);
					for (int i = 0; i < x.get(6).getAsInt(); i++) { wildTry = i; wildSeed = x.get(5).getAsLong() + i; net.minecraft.world.level.CustomSpawner maker = what.equals("phantom") ? new net.minecraft.world.level.levelgen.PhantomSpawner() : what.equals("patrol") ? new net.minecraft.world.level.levelgen.PatrolSpawner() : what.equals("cat") ? new net.minecraft.world.entity.npc.CatSpawner() : new net.minecraft.world.entity.ai.village.VillageSiege();
						if (what.equals("siege")) for (Object v : Class.forName("net.minecraft.world.entity.ai.village.VillageSiege$State").getEnumConstants()) if (v.toString().equals("SIEGE_TONIGHT")) put(net.minecraft.world.entity.ai.village.VillageSiege.class, "siegeState", maker, v);
						level.getRandom().setSeed(wildSeed * 0x9E3779B97F4A7C15L); for (int go = what.equals("siege") ? 70 : 1; go > 0; go--) maker.tick(level, true); wildGone(level); }
					server.setDifficulty(before, true); continue; }
				else if (kind.equals("herd")) { // [тик, "herd", биом, чанк x, чанк z, зерно, сколько раз] — стада нового чанка (spawnMobsForChunkGeneration)
					if (wilds == null) { wilds = new JsonArray(); wildAct = -1; } wildAct++; biomeAll(level, x.get(2).getAsString()); boolean had = level.getGameRules().get(GameRules.SPAWN_MOBS); level.getGameRules().set(GameRules.SPAWN_MOBS, true, server); var cp = new net.minecraft.world.level.ChunkPos(x.get(3).getAsInt(), x.get(4).getAsInt());
					for (int i = 0; i < x.get(6).getAsInt(); i++) { wildTry = i; wildSeed = x.get(5).getAsLong() + i; level.getRandom().setSeed(wildSeed * 0x9E3779B97F4A7C15L); net.minecraft.world.level.NaturalSpawner.spawnMobsForChunkGeneration(level, cp.getWorldPosition().atY(level.getMaxY()), cp, new net.minecraft.world.level.levelgen.LegacyRandomSource(wildSeed * 0x9E3779B97F4A7C15L)); wildGone(level); } level.getGameRules().set(GameRules.SPAWN_MOBS, had, server); continue; }
				else if (kind.equals("outfit")) { // [тик, "outfit", вид, причина, сложность, тиков мира, тиков чанка, луна, зерно, сколько раз] — finalizeSpawn: броня, оружие, детёныш, кто на ком — rec.outfit: [номер действия, попытка, дерево]
					if (outfits == null) { outfits = new JsonArray(); outfitAct = -1; } outfitAct++; var type = BuiltInRegistries.ENTITY_TYPE.getValue(net.minecraft.resources.Identifier.parse(x.get(2).getAsString())); var why = net.minecraft.world.entity.EntitySpawnReason.valueOf(x.get(3).getAsString().toUpperCase());
					var hard = net.minecraft.world.Difficulty.byId(x.get(4).getAsInt()); var before = level.getDifficulty(); server.setDifficulty(hard, true); var local = new net.minecraft.world.DifficultyInstance(hard, x.get(5).getAsLong(), x.get(6).getAsLong(), x.get(7).getAsFloat());
					for (int i = 0; i < x.get(9).getAsInt(); i++) { long seed = (x.get(8).getAsLong() + i) * 0x9E3779B97F4A7C15L; var m = (net.minecraft.world.entity.Mob) type.create(level, why); m.snapTo(.5, 100, .5, 0, 0); ((net.minecraft.util.RandomSource) field(Entity.class, "random", m)).setSeed(seed ^ 77); level.getRandom().setSeed(seed);
						m.finalizeSpawn(level, local, why, null); JsonArray q = new JsonArray(); q.add(outfitAct); q.add(i); q.add(dressed(level, m.getRootVehicle())); outfits.add(q); for (Entity e : m.getRootVehicle().getSelfAndPassengers().toList()) e.discard(); m.discard(); }
					server.setDifficulty(before, true); continue; }
				else if (kind.equals("smash")) { // [тик, "smash", x, y, z, падал блоков, {чары булавы}] — игрок (FakePlayer) из этой точки бьёт булавой ближайшего моба (Player.attack, MaceItem)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var hand = net.minecraft.world.InteractionHand.MAIN_HAND; var MH = net.minecraft.world.entity.EquipmentSlot.MAINHAND; var wasAt = pl.position(); pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), 0, 0);
					var m = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, pl.getBoundingBox().inflate(16), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.distanceToSqr(pl))).orElse(null);
					var st = new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.MACE); var reg = level.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.ENCHANTMENT);
					for (var e : x.get(6).getAsJsonObject().entrySet()) st.enchant(reg.getOrThrow(net.minecraft.resources.ResourceKey.create(net.minecraft.core.registries.Registries.ENCHANTMENT, net.minecraft.resources.Identifier.withDefaultNamespace(e.getKey()))), e.getValue().getAsInt());
					pl.setItemInHand(hand, st); st.forEachModifier(MH, (attr, mod) -> { var at = pl.getAttribute(attr); if (at != null) at.addOrReplacePermanentModifier(mod); }); put(net.minecraft.world.entity.LivingEntity.class, "attackStrengthTicker", pl, 1000);
					pl.setOnGround(false); pl.setSprinting(false); pl.setDeltaMovement(0, -.5, 0); pl.fallDistance = x.get(5).getAsDouble(); spawns = preSpawns != null ? preSpawns : new JsonArray(); if (m != null) { pl.tickCount = (int) level.getGameTime(); pl.attack(m); } preSpawns = spawns; spawns = null;
					st.forEachModifier(MH, (attr, mod) -> { var at = pl.getAttribute(attr); if (at != null) at.removeModifier(mod.id()); }); pl.setItemInHand(hand, net.minecraft.world.item.ItemStack.EMPTY); pl.fallDistance = 0; pl.setDeltaMovement(net.minecraft.world.phys.Vec3.ZERO); pl.snapTo(wasAt.x, wasAt.y, wasAt.z, 0, 0); continue; }
				else if (kind.equals("forge")) { // [тик, "forge", x, y, z, ось] — новый портал Незера рядом с этой клеткой (PortalForcer.createPortal)
					level.getPortalForcer().createPortal(new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()), net.minecraft.core.Direction.Axis.byName(x.get(5).getAsString())); continue; }
				else if (kind.equals("bolt")) { // [тик, "bolt", x, y, z, зерно] — молния; своё случайное — от зерна. "blaze": true в сцене — огонь разводится и без игрока рядом
					level.getGameRules().set(GameRules.FIRE_SPREAD_RADIUS_AROUND_PLAYER, sc.has("blaze") ? -1 : 128, server);
					var bolt = net.minecraft.world.entity.EntityTypes.LIGHTNING_BOLT.create(level, net.minecraft.world.entity.EntitySpawnReason.EVENT); bolt.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), 0, 0); var br = (net.minecraft.util.RandomSource) field(Entity.class, "random", bolt); br.setSeed(x.get(5).getAsLong());
					put(net.minecraft.world.entity.LightningBolt.class, "seed", bolt, br.nextLong()); put(net.minecraft.world.entity.LightningBolt.class, "flashes", bolt, br.nextInt(3) + 1); level.addFreshEntity(bolt); continue; }
				else if (kind.equals("scrub")) { // [тик, "scrub", x, y, z, зерно] — молния чистит медь вокруг (clearCopperOnLightningStrike)
					var cl = net.minecraft.world.entity.LightningBolt.class.getDeclaredMethod("clearCopperOnLightningStrike", net.minecraft.world.level.Level.class, BlockPos.class); cl.setAccessible(true); level.getRandom().setSeed(x.get(5).getAsLong()); cl.invoke(null, level, new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt())); continue; }
				else if (kind.equals("slay")) { // [тик, "slay", вид] — первый моб этого вида умирает без убийцы (урон мимо брони)
					for (Entity e : level.getAllEntities()) if (e instanceof net.minecraft.world.entity.Mob m && BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()).toString().equals(x.get(2).getAsString())) { spawns = preSpawns != null ? preSpawns : new JsonArray(); m.hurtServer(level, level.damageSources().generic(), 1000); preSpawns = spawns; spawns = null; break; } continue; }
				else if (kind.equals("jockey")) { // [тик, "jockey", кто, на кого] — первый моб этого вида садится на первого того
					java.util.function.Function<String, net.minecraft.world.entity.Mob> of = q -> { for (Entity e : level.getAllEntities()) if (e != victim && e instanceof net.minecraft.world.entity.Mob m && !e.isPassenger() && !e.isVehicle() && BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()).toString().equals(q)) return m; throw new IllegalStateException(q); };
					var on = of.apply(x.get(3).getAsString()); if (on instanceof net.minecraft.world.entity.animal.chicken.Chicken c) c.setChickenJockey(true); of.apply(x.get(2).getAsString()).startRiding(on, true, false); continue; }
				else if (kind.equals("wear")) { // [тик, "wear", x, y, z, {слот: предмет или предмет@износ}, поднимает ли вещи] — надеть на ближайшего моба
					var at = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble()); var m = level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, new net.minecraft.world.phys.AABB(at, at).inflate(4), e -> e != victim).stream().min(java.util.Comparator.comparingDouble(e -> e.distanceToSqr(at))).orElseThrow();
					for (var en : x.get(5).getAsJsonObject().entrySet()) { String[] w = en.getValue().getAsString().split("@"); var it = new net.minecraft.world.item.ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(w[0]))); if (w.length > 1) it.setDamageValue(Integer.parseInt(w[1])); m.setItemSlot(net.minecraft.world.entity.EquipmentSlot.byName(en.getKey()), it); }
					if (x.size() > 6) m.setCanPickUpLoot(x.get(6).getAsBoolean()); if (m instanceof net.minecraft.world.entity.monster.skeleton.AbstractSkeleton sk) sk.reassessWeaponGoal(); continue; }
				else if (kind.equals("untame")) { // [тик, "untame"] — все мобы сцены теперь обычные: далеко от игрока пропадают (checkDespawn)
					for (Entity e : level.getAllEntities()) if (e instanceof net.minecraft.world.entity.Mob m) put(net.minecraft.world.entity.Mob.class, "persistenceRequired", m, false); continue; }
				else if (kind.equals("bed")) { // [тик, "bed", x, y, z, ноги x, y, z, поворот] — игрок (FakePlayer) жмёт пустой рукой по кровати
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); restT = t; if (rests == null) rests = new JsonArray(); if (pl.isSleeping()) pl.stopSleeping();
					pl.snapTo(x.get(5).getAsDouble(), x.get(6).getAsDouble(), x.get(7).getAsDouble(), x.get(8).getAsFloat(), 0); pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, net.minecraft.world.item.ItemStack.EMPTY);
					pl.gameMode.useItemOn(pl, level, net.minecraft.world.item.ItemStack.EMPTY, net.minecraft.world.InteractionHand.MAIN_HAND, new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(pos), net.minecraft.core.Direction.UP, pos, false));
					if (pl.isSleeping()) rest("lie", pl.getX(), pl.getY(), pl.getZ()); continue; }
				else if (kind.equals("rise")) { // [тик, "rise", поворот] — встал сам
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); restT = t; pl.setYRot(x.get(2).getAsFloat()); pl.stopSleeping(); rest("up", pl.getX(), pl.getY(), pl.getZ(), pl.getYRot()); continue; }
				else if (kind.equals("stand")) { // [тик, "stand", x, y, z, поворот, куда головой?] — где встать у изголовья кровати (или где она была) или у якоря
					var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); var st = level.getBlockState(pos); restT = t; if (rests == null) rests = new JsonArray(); var pt = net.minecraft.world.entity.EntityTypes.PLAYER;
					var at = st.is(Blocks.RESPAWN_ANCHOR) ? net.minecraft.world.level.block.RespawnAnchorBlock.findStandUpPosition(pt, level, pos) : net.minecraft.world.level.block.AbstractBedBlock.findStandUpPosition(pt, level, pos, x.size() > 6 ? net.minecraft.core.Direction.byName(x.get(6).getAsString()) : st.getValue(net.minecraft.world.level.block.BedBlock.FACING), x.get(5).getAsFloat());
					if (at.isPresent()) rest("stand", at.get().x, at.get().y, at.get().z); else rest("stand"); continue; }
				else if (kind.equals("beacon")) { // [тик, "beacon", x, y, z, первый, второй] ("" — нет) — в окне маяка положили слиток и выбрали эффекты
					var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); auraT = t; var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level);
					var menu = new net.minecraft.world.inventory.BeaconMenu(1, pl.getInventory(), (net.minecraft.world.inventory.ContainerData) field(net.minecraft.world.level.block.entity.BeaconBlockEntity.class, "dataAccess", level.getBlockEntity(pos)), net.minecraft.world.inventory.ContainerLevelAccess.create(level, pos));
					menu.getSlot(0).set(new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.IRON_INGOT)); var l = new java.util.ArrayList<java.util.Optional<net.minecraft.core.Holder<net.minecraft.world.effect.MobEffect>>>();
					for (int i = 5; i < 7; i++) { String e = x.get(i).getAsString(); if (e.isEmpty()) l.add(java.util.Optional.empty()); else l.add(java.util.Optional.of(net.minecraft.core.registries.BuiltInRegistries.MOB_EFFECT.get(net.minecraft.resources.Identifier.parse(e)).get())); }
					aura("set", menu.updateEffects(l.get(0), l.get(1))); continue; }
				else if (kind.equals("sign")) { // [тик, "sign", x, y, z, ноги x, y, z, предмет, [строки]] — игрок (FakePlayer) жмёт предметом (их три) по табличке; открылась правка — пишет строки. rec.signs: [тик, открылась ли, сколько осталось в руке]
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var pos = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); pl.snapTo(x.get(5).getAsDouble(), x.get(6).getAsDouble(), x.get(7).getAsDouble(), 0, 0);
					var stack = new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(8).getAsString())), 3); pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack);
					var se = (net.minecraft.world.level.block.entity.SignBlockEntity) level.getBlockEntity(pos); se.setAllowedPlayerEditor(null);
					pl.gameMode.useItemOn(pl, level, stack, net.minecraft.world.InteractionHand.MAIN_HAND, new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(pos), net.minecraft.core.Direction.UP, pos, false));
					boolean opened = se.getPlayerWhoMayEdit() != null;
					if (opened && x.size() > 9) { var l = new java.util.ArrayList<net.minecraft.server.network.FilteredText>(); for (JsonElement q : x.get(9).getAsJsonArray()) l.add(net.minecraft.server.network.FilteredText.passThrough(net.minecraft.ChatFormatting.stripFormatting(q.getAsString()))); se.updateSignText(pl, se.getSlotPlayerIsFacing(pl), l); }
					se.setAllowedPlayerEditor(null); JsonArray q = new JsonArray(); q.add(x.get(0).getAsInt()); q.add(opened); q.add(pl.getMainHandItem().getCount()); signs.add(q); continue; }
				else if (kind.equals("throw") || kind.equals("bow") || kind.equals("crossbow")) { // [тик, "crossbow", x, y, z, 0, yaw, pitch] — заряженный арбалет (CrossbowItem.use → performShooting) // [тик, "throw", x, y, z, предмет, yaw, pitch] — игрок (FakePlayer) стоит ногами в x,y,z, смотрит и бросает (Item.use);
					// [тик, "bow", x, y, z, тиков натяжения, yaw, pitch] — стреляет из лука (BowItem.releaseUsing), стрелы — в инвентаре
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level);
					pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(6).getAsFloat(), x.get(7).getAsFloat()); pl.setDeltaMovement(net.minecraft.world.phys.Vec3.ZERO); pl.setYHeadRot(x.get(6).getAsFloat()); pl.yHeadRotO = x.get(6).getAsFloat(); // голова — туда же, куда тело (арбалет смотрит по голове: LivingEntity.getViewYRot)
					spawns = preSpawns != null ? preSpawns : new JsonArray();
					if (kind.equals("throw")) {
						var stack = new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(5).getAsString().split("#")[0])), 16); // «splash_potion#harming» — какое зелье
						if (x.get(5).getAsString().contains("#")) stack.set(net.minecraft.core.component.DataComponents.POTION_CONTENTS, new net.minecraft.world.item.alchemy.PotionContents(BuiltInRegistries.POTION.get(net.minecraft.resources.Identifier.parse("minecraft:" + x.get(5).getAsString().split("#")[1])).orElseThrow()));
						pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack); stack.use(level, pl, net.minecraft.world.InteractionHand.MAIN_HAND);
						if (x.get(5).getAsString().contains("#")) for (var th : level.getEntitiesOfClass(net.minecraft.world.entity.projectile.throwableitemprojectile.AbstractThrownPotion.class, pl.getBoundingBox().inflate(4))) if (th.tickCount == 0) th.setOwner((Entity) null); // зелье — ничьё: болванчик ранит, а его в мире нет, и моб идёт мстить в никуда
					} else if (kind.equals("crossbow")) {
						var xb = new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.CROSSBOW);
						xb.set(net.minecraft.core.component.DataComponents.CHARGED_PROJECTILES, net.minecraft.world.item.component.ChargedProjectiles.ofNonEmpty(java.util.List.of(ammo(level, x, 1))));
						pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, xb); xb.use(level, pl, net.minecraft.world.InteractionHand.MAIN_HAND);
					} else {
						var bow = new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.BOW);
						pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, bow); pl.getInventory().setItem(9, ammo(level, x, 64));
						bow.releaseUsing(level, pl, bow.getUseDuration(pl) - x.get(5).getAsInt());
					}
					preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("trident") || kind.equals("rod")) { // [тик, "trident", x, y, z, тиков замаха, yaw, pitch] — бросок трезубца (TridentItem.releaseUsing); [тик, "rod", x, y, z, 0, yaw, pitch] — удочка: забросить, второй раз — подмотать (FishingRodItem.use)
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level);
					pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(6).getAsFloat(), x.get(7).getAsFloat()); pl.setDeltaMovement(net.minecraft.world.phys.Vec3.ZERO);
					spawns = preSpawns != null ? preSpawns : new JsonArray();
					var st = new net.minecraft.world.item.ItemStack(kind.equals("rod") ? net.minecraft.world.item.Items.FISHING_ROD : net.minecraft.world.item.Items.TRIDENT); pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, st);
					if (kind.equals("rod")) st.use(level, pl, net.minecraft.world.InteractionHand.MAIN_HAND); else st.releaseUsing(level, pl, st.getUseDuration(pl) - x.get(5).getAsInt());
					preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("hit") || kind.equals("stab")) { // [тик, "stab", x, y, z, копьё, yaw, pitch, тиков с нажатия (−1 — укол), vx, vy, vz] — KineticWeapon.damageEntities, PiercingWeapon.attack;
					// [тик, "hit", x, y, z, предмет, yaw, pitch, бежит (0/1), падал блоков] — Player.attack по ближайшей вагонетке, удар полностью готов
					var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var hand = net.minecraft.world.InteractionHand.MAIN_HAND; int used = x.get(8).getAsInt();
					pl.snapTo(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble(), x.get(6).getAsFloat(), x.get(7).getAsFloat()); pl.setYHeadRot(x.get(6).getAsFloat()); pl.yHeadRotO = x.get(6).getAsFloat();
					var st = new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(x.get(5).getAsString())));
					if (kind.equals("hit") || used < 0) pl.stopUsingItem();
					if (!net.minecraft.world.item.ItemStack.isSameItem(st, pl.getMainHandItem())) { pl.stopUsingItem(); pl.setItemInHand(hand, st); }
					st.forEachModifier(net.minecraft.world.entity.EquipmentSlot.MAINHAND, (attr, mod) -> { var at = pl.getAttribute(attr); if (at != null) at.addOrReplacePermanentModifier(mod); }); // болванчик не тикает — предмет сам к нему не «надевается»
					try { var f = net.minecraft.world.entity.LivingEntity.class.getDeclaredField("attackStrengthTicker"); f.setAccessible(true); f.setInt(pl, 1000); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
					spawns = preSpawns != null ? preSpawns : new JsonArray();
					if (kind.equals("hit")) { pl.setSprinting(used == 1); pl.fallDistance = x.get(9).getAsDouble();
						var cart = level.getEntitiesOfClass(net.minecraft.world.entity.vehicle.minecart.AbstractMinecart.class, pl.getBoundingBox().inflate(4)).stream().min(java.util.Comparator.comparingDouble(m -> m.distanceToSqr(pl))).orElse(null);
						if (cart != null) pl.attack(cart); pl.setSprinting(false); pl.fallDistance = 0; }
					else { pl.setKnownMovement(new net.minecraft.world.phys.Vec3(x.get(9).getAsDouble(), x.get(10).getAsDouble(), x.get(11).getAsDouble())); var held = pl.getMainHandItem();
						if (used < 0) held.get(net.minecraft.core.component.DataComponents.PIERCING_WEAPON).attack(pl, net.minecraft.world.entity.EquipmentSlot.MAINHAND);
						else { if (!pl.isUsingItem()) pl.startUsingItem(hand); held.get(net.minecraft.core.component.DataComponents.KINETIC_WEAPON).damageEntities(held, held.getUseDuration(pl) - used, pl, net.minecraft.world.entity.EquipmentSlot.MAINHAND); }
						pl.setKnownMovement(net.minecraft.world.phys.Vec3.ZERO); }
					st.forEachModifier(net.minecraft.world.entity.EquipmentSlot.MAINHAND, (attr, mod) -> { var at = pl.getAttribute(attr); if (at != null) at.removeModifier(mod.id()); });
					preSpawns = spawns; spawns = null; continue; }
				else if (kind.equals("prime")) { BlockPos q = new BlockPos(x.get(2).getAsInt(), x.get(3).getAsInt(), x.get(4).getAsInt()); // поджечь TNT (как огниво: TntBlock.prime, блок — в воздух)
					log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); booms = new JsonArray();
					if (net.minecraft.world.level.block.TntBlock.prime(level, q)) level.removeBlock(q, false);
					preSpawns = spawns; log = null; spawns = null; booms = null; continue; }
				else throw new IllegalArgumentException("действие " + kind);
				spawns = preSpawns != null ? preSpawns : new JsonArray(); // команда тоже может породить сущность (setblock рядом с TNT — поджог)
				tapes = preTapes != null ? preTapes : new JsonArray(); // и добычу (убрали опору — факел роняет себя): лента — в тот же тик
				cmd(server, cmd);
				preSpawns = spawns.isEmpty() ? null : spawns; spawns = null; preTapes = tapes.isEmpty() ? null : tapes; tapes = null;
			}
			level.resetEmptyTime(); // без игроков мир через 300 тиков перестаёт тикать сущности (падающий песок) и блок-сущности (поршни)
			log = new JsonArray(); spawns = preSpawns != null ? preSpawns : new JsonArray(); preSpawns = null; booms = new JsonArray(); rands = new JsonArray(); tapes = preTapes != null ? preTapes : new JsonArray(); preTapes = null;
			auraT = t; hurtTick = logs.size(); if (raid != null) raidCull(level, t);
			for (var hp : level.players()) hp.getWardenSpawnTracker().tick(); // болванчик сам не тикает (ServerPlayer.tick) — а между предупреждениями крикуна должно пройти время
			if (level != server.overworld()) { var od = server.getWorldData().overworldData(); od.setGameTime(od.getGameTime() + 1); } // часы мира двигает только обычный мир (ServerLevel.tickTime)
			try { level.tick(() -> true); } finally { logs.add(log); log = null; spawnTicks.add(spawns); spawns = null; boomTicks.add(booms); booms = null; randTicks.add(rands); rands = null; tapeTicks.add(tapes); tapes = null; }
			if (chart != null) charts.add(chart(level, t, area)); if (raid != null) raidTick(t);
			JsonArray es = new JsonArray(); // предметы и падающие блоки рядом со сценой — после тика
			for (Entity e : level.getEntities((Entity) null, AABB.of(wide).inflate(far), e -> e instanceof net.minecraft.world.entity.projectile.FireworkRocketEntity || e instanceof net.minecraft.world.entity.projectile.EyeOfEnder || e instanceof net.minecraft.world.entity.vehicle.boat.AbstractBoat || e instanceof net.minecraft.world.entity.decoration.Cushion || e instanceof net.minecraft.world.entity.decoration.ArmorStand || e instanceof net.minecraft.world.entity.boss.enderdragon.EndCrystal || e instanceof net.minecraft.world.entity.AreaEffectCloud || e instanceof net.minecraft.world.entity.projectile.hurtingprojectile.DragonFireball || e instanceof net.minecraft.world.entity.Mob && e != victim && !e.entityTags().contains("mfmob") || e instanceof net.minecraft.world.entity.item.ItemEntity || e instanceof net.minecraft.world.entity.item.FallingBlockEntity || e instanceof net.minecraft.world.entity.item.PrimedTnt || e instanceof net.minecraft.world.entity.vehicle.minecart.AbstractMinecart || e instanceof net.minecraft.world.entity.ExperienceOrb || e instanceof net.minecraft.world.entity.projectile.throwableitemprojectile.ThrownExperienceBottle || e instanceof net.minecraft.world.entity.projectile.throwableitemprojectile.Snowball || e instanceof net.minecraft.world.entity.projectile.throwableitemprojectile.AbstractThrownPotion || e instanceof net.minecraft.world.entity.projectile.EvokerFangs || e instanceof net.minecraft.world.entity.projectile.ShulkerBullet || e instanceof net.minecraft.world.entity.projectile.hurtingprojectile.windcharge.AbstractWindCharge || e instanceof net.minecraft.world.entity.projectile.hurtingprojectile.Fireball || e instanceof net.minecraft.world.entity.projectile.LlamaSpit || e instanceof net.minecraft.world.entity.projectile.hurtingprojectile.WitherSkull || e instanceof net.minecraft.world.entity.projectile.throwableitemprojectile.ThrownEgg || e instanceof net.minecraft.world.entity.projectile.throwableitemprojectile.ThrownEnderpearl || e instanceof net.minecraft.world.entity.projectile.arrow.Arrow || e instanceof net.minecraft.world.entity.projectile.arrow.SpectralArrow || e instanceof net.minecraft.world.entity.projectile.arrow.ThrownTrident || e instanceof net.minecraft.world.entity.projectile.FishingHook)) es.add(ent(e));
			entTicks.add(es); if (skies != null) { JsonArray q = new JsonArray(); q.add(t); q.add(level.isRaining()); q.add(level.isThundering()); q.add(level.getRainLevel(1)); q.add(level.getThunderLevel(1)); skies.add(q); }
			for (Entity f : folk) if (f instanceof net.minecraft.world.entity.npc.villager.Villager v && !v.isRemoved() && v.level() == level) { // мешок жителя: что поменялось — [тик, номер, [8 мест: «предмет:сколько» или «»]]
				JsonArray q = new JsonArray(); for (var s : v.getInventory().getItems()) q.add(s.isEmpty() ? "" : stack(s)); String key = q.toString(), was = bagWas.put(v.getId(), key); if (key.equals(was) || was == null && v.getInventory().isEmpty()) continue; JsonArray full = new JsonArray(); full.add(t); full.add(v.getId()); full.add(q); bags.add(full); }
			for (Entity f : folk) if (f instanceof net.minecraft.world.entity.npc.villager.AbstractVillager v && !v.isRemoved() && v.level() == level) { // торговля: что поменялось — [тик, номер, профессия, уровень, опыт, пополнений, торгует ли, что в руке, сделки: [цена A, сейчас, цена B, товар, сколько раз, из скольких, опыт, множитель, спрос]]
				var offers = (net.minecraft.world.item.trading.MerchantOffers) field(net.minecraft.world.entity.npc.villager.AbstractVillager.class, "offers", v); if (offers == null) continue;
				JsonArray q = new JsonArray(), l = new JsonArray(); q.add(v.getId()); var own = v instanceof net.minecraft.world.entity.npc.villager.Villager w0 ? w0 : null; q.add(own == null ? "wandering_trader" : own.getVillagerData().profession().unwrapKey().get().identifier().getPath()); q.add(own == null ? 1 : own.getVillagerData().level()); q.add(v.getVillagerXp());
				q.add(own == null ? 0 : (Integer) field(net.minecraft.world.entity.npc.villager.Villager.class, "numberOfRestocksToday", v)); q.add(v.isTrading()); q.add(stack(v.getMainHandItem()));
				for (var o : offers) { JsonArray w = new JsonArray(); w.add(stack(o.getBaseCostA())); w.add(o.getCostA().getCount()); w.add(stack(o.getCostB())); w.add(net.minecraft.world.item.ItemStack.CODEC.encodeStart(level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE), o.getResult()).getOrThrow());
					w.add(o.getUses()); w.add(o.getMaxUses()); w.add(o.getXp()); w.add(o.getPriceMultiplier()); w.add(o.getDemand()); l.add(w); }
				q.add(l); String key = q.toString(); if (key.equals(deals.put(v.getId(), key))) continue; JsonArray full = new JsonArray(); full.add(t); full.addAll(q); trades.add(full); }
			if (sc.has("seeds")) { JsonArray sd = new JsonArray(); // "seeds": true — для разбора: состояние случайного каждого моба после тика
				for (net.minecraft.world.entity.Mob m : level.getEntitiesOfClass(net.minecraft.world.entity.Mob.class, AABB.of(wide).inflate(far))) { JsonArray q = new JsonArray(); q.add(m.getId()); q.add(field(net.minecraft.world.level.levelgen.LegacyRandomSource.class, "seed", field(Entity.class, "random", m)).toString()); sd.add(q); }
				seedTicks.add(sd); }
			JsonArray ch = new JsonArray();
			for (BlockPos p : BlockPos.betweenClosed(a, b)) { String s = str(level.getBlockState(p)); if (!s.equals(now.get(p.asLong()))) { now.put(p.asLong(), s);
				JsonArray c = new JsonArray(); c.add(p.getX()); c.add(p.getY()); c.add(p.getZ()); c.add(s); ch.add(c); } }
			ticks.add(ch);
			JsonArray ich = new JsonArray(); // предметы в контейнерах: что поменялось за тик
			for (BlockPos p : BlockPos.betweenClosed(a, b)) { String s = items(level, p) + board(level, p) + lamp(level, p); if (!s.equals(inv.getOrDefault(p.asLong(), ""))) { inv.put(p.asLong(), s); ich.add(cell(p, s)); } }
			itemTicks.add(ich);
			// что везут движущиеся блоки (PistonMovingBlockEntity): [x,y,z, блок, куда едет, выдвижение, это рука поршня, прогресс]
			JsonArray mv = new JsonArray();
			for (BlockPos p : BlockPos.betweenClosed(a, b)) if (level.getBlockEntity(p) instanceof net.minecraft.world.level.block.piston.PistonMovingBlockEntity m) {
				JsonArray c = new JsonArray(); c.add(p.getX()); c.add(p.getY()); c.add(p.getZ()); c.add(str(m.getMovedState())); c.add(m.getMovementDirection().getName());
				c.add(m.isExtending()); c.add(m.isSourcePiston()); c.add(m.getProgress(0)); mv.add(c); }
			moving.add(mv);
		}
		if (sc.has("looks")) { JsonArray lk = new JsonArray(); for (var m : level.getEntitiesOfClass(net.minecraft.world.entity.animal.Animal.class, AABB.of(wide).inflate(4))) if (breed(m) != null) { JsonArray q = new JsonArray(); q.add(m.getId()); q.add(breed(m).getPath()); lk.add(q); } r.add("looks", lk); } // "looks": true — какого вида скот в конце
		r.add("moving", moving); if (sc.has("seeds")) r.add("seeds", seedTicks);
		r.add("spawns", spawnTicks); // spawns[i] — сущности, появившиеся за тик i+1 (с начальной скоростью)
		((java.util.List<?>) field(ServerLevel.class, "players", level)).clear();
		if (fc > 2) { for (Entity e : level.getEntities((Entity) null, AABB.of(wide).inflate(far + 64), e -> !(e instanceof Player))) e.discard(); for (int cx = -fc; cx <= fc; cx++) for (int cz = -fc; cz <= fc; cz++) if (Math.abs(cx) > 2 || Math.abs(cz) > 2) level.setChunkForced(cx, cz, false); }
		if (hurts != null && !hurts.isEmpty()) r.add("hurts", hurts); hurts = null; if (victim != null) { victim.discard(); victim = null; }
		if (fight != null) { r.addProperty("seed", String.valueOf(level.getSeed())); peace(level); }
		r.add("tapes", tapeTicks); // tapes[i] — ленты случайного за тик i+1 (костная мука…): [что, x, y, z, [[вид, число]…]]
		r.add("rands", randTicks); // rands[i] — застрявшие в блоке сущности за тик i+1: [номер, случайное число выталкивания]
		if (sc.has("hands")) r.add("hands", hands); // что осталось в руке после «useon»: [тик, предмет]
		r.add("booms", boomTicks); // booms[i] — взрывы за тик i+1: центр, радиус, сила лучей, порядок блоков (случайное — из игры)
		r.add("ents", entTicks); // ents[i] — предметы, падающие блоки, TNT и вагонетки после тика i+1
		r.add("items", itemTicks); // items[i] — что поменялось в контейнерах за тик i+1: [x,y,z, "слот:предмет:число;…"], "" — пусто
		r.add("log", logs); // журнал каждого тика: тики блоков, события поставлены и выполнены — по порядку
		r.add("ticks", ticks);
		if (skies != null) { r.add("skies", skies); skies = null; level.getGameRules().set(GameRules.ADVANCE_WEATHER, false, server); server.setWeatherParameters(0, 0, false, false); level.setRainLevel(0); level.setThunderLevel(0); }
		if (raid != null) { r.add("raids", raidLog); r.add("raiders", raidNew); for (var e : raiders()) e.discard(); raid.stop(); raid = null; raidKill = 0; server.setDifficulty(raidWas, true); }
		if (!auras.isEmpty()) r.add("auras", auras); auras = null;
		if (charts != null) { r.add("chart", charts); charts = null; chart = null; }
		if (!bags.isEmpty()) r.add("bags", bags);
		if (!signs.isEmpty()) r.add("signs", signs);
		if (!keys.isEmpty()) r.add("keys", keys); keys = new JsonArray();
		{ var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var om = pl.getEffect(net.minecraft.world.effect.MobEffects.TRIAL_OMEN); if (om != null) { JsonArray q = new JsonArray(); q.add(om.getDuration()); q.add(om.getAmplifier()); q.add(pl.hasEffect(net.minecraft.world.effect.MobEffects.BAD_OMEN)); r.add("omen", q); } pl.removeAllEffects(); }
		if (rests != null) r.add("rests", rests); rests = null; if (sc.has("world")) r.addProperty("world", String.valueOf(level.getSeed())); // число мира: от него отсчёт гейзера
		if (outfits != null) { r.add("outfit", outfits); outfits = null; }
		if (wilds != null) { r.add("wild", wilds); wilds = null; biomeAll(level, "plains"); } sea = null;
		if (!trades.isEmpty()) r.add("trades", trades); if (!trades.isEmpty() || sc.has("clock")) r.addProperty("clock", t0); // clock — время мира до первого тика (от него — новый день у торговца)
		// для проверки записи: шло ли время мира, тикал ли мир, сколько тиков осталось в очереди
		r.addProperty("time", level.getGameTime() - t0);
		r.addProperty("runs", level.tickRateManager().runsNormally());
		r.addProperty("pending", level.getBlockTicks().count() + level.getFluidTicks().count());
		return r;
	}
	static net.minecraft.world.item.ItemStack chart; static JsonArray charts; static byte[] chartWas; static String chartMarks;
	/** карта в руке за тик (MapItem.inventoryTick): [тик, середина x, z, точки, что поменялись: x, y, цвет…, метки, если поменялись: [вид, x, y, поворот, имя]] — точки только над рамкой сцены */
	private static JsonArray chart(ServerLevel level, int t, int[] area) {
		var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); chart.getItem().inventoryTick(chart, level, pl, net.minecraft.world.entity.EquipmentSlot.MAINHAND);
		var d = net.minecraft.world.item.MapItem.getSavedData(chart, level); JsonArray r = new JsonArray(), px = new JsonArray(), marks = new JsonArray(); int k = 1 << d.scale;
		for (int i = 0; i < 16384; i++) { byte c = d.colors[i]; if (c == chartWas[i]) continue; chartWas[i] = c; int x = d.centerX + ((i & 127) - 64) * k, z = d.centerZ + ((i >> 7) - 64) * k; // верхний ряд рамки зависит от того, что за рамкой
			if (x < area[0] || x + k - 1 > area[3] || z - k < area[2] || z + k - 1 > area[5]) continue; px.add(i & 127); px.add(i >> 7); px.add(c & 255); }
		for (var m : d.getDecorations()) { JsonArray q = new JsonArray(); q.add(m.type().unwrapKey().get().identifier().getPath()); q.add(m.x()); q.add(m.y()); q.add(m.rot()); q.add(m.name().map(n -> n.getString()).orElse("")); marks.add(q); }
		r.add(t); r.add(d.centerX); r.add(d.centerZ); r.add(px); if (!marks.toString().equals(chartMarks)) { chartMarks = marks.toString(); r.add(marks); } return r; }
	/** «нажать» как правая кнопка игрока: рычаг — LeverBlock.pull, кнопка — ButtonBlock.press, компаратор — сменить режим, нотный блок — следующая нота (остальное — позже) */
	private static void use(ServerLevel level, BlockPos pos) {
		BlockState st = level.getBlockState(pos);
		if (st.getBlock() instanceof net.minecraft.world.level.block.LeverBlock lever) lever.pull(st, level, pos, null);
		else if (st.getBlock() instanceof net.minecraft.world.level.block.ButtonBlock button) { if (!st.getValue(net.minecraft.world.level.block.ButtonBlock.POWERED)) button.press(st, level, pos, null); }
		else if (st.getBlock() instanceof net.minecraft.world.level.block.ComparatorBlock cmp) { // ComparatorBlock.useWithoutItem (без игрока и звука)
			BlockState ns = st.cycle(net.minecraft.world.level.block.ComparatorBlock.MODE); level.setBlock(pos, ns, 2);
			if (level.getBlockState(pos).is(cmp)) ((mf.gamedump.mixin.ComparatorAccess) cmp).mfRefresh(level, pos, ns); }
		else if (st.getBlock() instanceof net.minecraft.world.level.block.NoteBlock) level.setBlockAndUpdate(pos, st.cycle(net.minecraft.world.level.block.NoteBlock.NOTE)); // NoteBlock.useWithoutItem (без звука)
		else if (st.getBlock() == Blocks.REDSTONE_WIRE) st.useWithoutItem(level, net.fabricmc.fabric.api.entity.FakePlayer.get(level), // RedstoneWireBlock.useWithoutItem: крест ↔ точка
			new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(pos), net.minecraft.core.Direction.UP, pos, false));
		else if (st.getBlock() == Blocks.DAYLIGHT_DETECTOR || st.getBlock() instanceof net.minecraft.world.level.block.RedStoneOreBlock) { var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); // датчик света, руда
			var at = new net.minecraft.world.phys.BlockHitResult(net.minecraft.world.phys.Vec3.atCenterOf(pos), net.minecraft.core.Direction.UP, pos, false);
			if (st.getBlock() == Blocks.DAYLIGHT_DETECTOR) st.useWithoutItem(level, pl, at); else st.useItemOn(net.minecraft.world.item.ItemStack.EMPTY, level, pl, net.minecraft.world.InteractionHand.MAIN_HAND, at); }
		else throw new IllegalArgumentException("нажать: " + st);
	}
	/** «предмет:число», пусто — "" */
	private static String stack(net.minecraft.world.item.ItemStack st) { return st.isEmpty() ? "" : BuiltInRegistries.ITEM.getKey(st.getItem()).getPath() + ":" + st.getCount(); }
	/** ближайший к точке (x, y, z — со 2-го по 4-е) живой житель сцены */
	private static net.minecraft.world.entity.npc.villager.AbstractVillager trader(ServerLevel level, JsonArray x) { var c = new net.minecraft.world.phys.Vec3(x.get(2).getAsDouble(), x.get(3).getAsDouble(), x.get(4).getAsDouble());
		return level.getEntitiesOfClass(net.minecraft.world.entity.npc.villager.AbstractVillager.class, new AABB(c, c).inflate(16), e -> folk.contains(e)).stream().min(java.util.Comparator.comparingDouble(e -> e.position().distanceToSqr(c))).orElse(null); }
	private static void cmd(MinecraftServer server, String c) { var q = server.createCommandSourceStack().withSuppressedOutput(); server.getCommands().performPrefixedCommand(here == null ? q : q.withLevel(here), c); }
	/** где идёт сцена */ private static ServerLevel here;
	private static JsonArray cell(BlockPos p, String s) { JsonArray c = new JsonArray(); c.add(p.getX()); c.add(p.getY()); c.add(p.getZ()); c.add(s); return c; }
	/** содержимое контейнера в клетке: «слот:предмет:число» через «;», только непустые слоты; не контейнер — "" */
	private static String items(ServerLevel level, BlockPos p) {
		if (level.getBlockEntity(p) instanceof net.minecraft.world.level.block.entity.CampfireBlockEntity f) { StringBuilder b = new StringBuilder(); for (int i = 0; i < f.getItems().size(); i++) { var st = f.getItems().get(i); if (!st.isEmpty()) b.append(b.length() > 0 ? ";" : "").append(i).append(':').append(BuiltInRegistries.ITEM.getKey(st.getItem()).getPath()).append(':').append(st.getCount()); } return b.toString(); }
		if (!(level.getBlockEntity(p) instanceof net.minecraft.world.Container c)) return "";
		StringBuilder sb = new StringBuilder();
		for (int i = 0; i < c.getContainerSize(); i++) { net.minecraft.world.item.ItemStack st = c.getItem(i); if (st.isEmpty()) continue;
			if (sb.length() > 0) sb.append(';'); sb.append(i).append(':').append(net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(st.getItem()).getPath());
			var pc = st.get(net.minecraft.core.component.DataComponents.POTION_CONTENTS); if (pc != null && pc.potion().isPresent()) sb.append('#').append(pc.potion().get().unwrapKey().get().identifier().getPath()); // зелье: какое
			sb.append(':').append(st.getCount()); }
		return sb.toString();
	}
	/** маяк: «уровень|цвет:высота,…|первый|второй» */
	private static String lamp(ServerLevel level, BlockPos p) {
		if (level.getBlockEntity(p) instanceof net.minecraft.world.level.block.entity.ConduitBlockEntity q) { int n = ((java.util.List<?>) field(q.getClass(), "effectBlocks", q)).size(); return !q.isActive() ? "" : "active|" + n + '|' + q.isHunting() + '|' + (field(q.getClass(), "destroyTarget", q) != null); } // морской источник: «active|блоков рамки|охотится|цель есть»
		if (!(level.getBlockEntity(p) instanceof net.minecraft.world.level.block.entity.BeaconBlockEntity b)) return ""; Class<?> c = net.minecraft.world.level.block.entity.BeaconBlockEntity.class; StringBuilder sb = new StringBuilder().append(field(c, "levels", b)).append('|'); boolean more = false;
		for (Object o : (java.util.List<?>) field(c, "beamSections", b)) { var q = (net.minecraft.world.level.block.entity.BeaconBeamOwner.Section) o; if (more) sb.append(','); more = true; sb.append(q.getColor() & 0xffffff).append(':').append(q.getHeight()); }
		for (String f : new String[] { "primaryPower", "secondaryPower" }) { sb.append('|'); var h = (net.minecraft.core.Holder<?>) field(c, f, b); if (h != null) sb.append(h.unwrapKey().get().identifier().getPath()); } return sb.toString().equals("0|||") ? "" : sb.toString(); }
	private static String board(ServerLevel level, BlockPos p) {
		if (level.getBlockEntity(p) instanceof net.minecraft.world.level.block.entity.SignBlockEntity se) { // табличка: «back:строки|…,цвет,свечение;front:…;waxed», пустая сторона — ничего
			StringBuilder sb = new StringBuilder(); for (var slot : net.minecraft.world.level.block.entity.SignTextSlot.values()) { var tx = se.getText(slot); if (tx.equals(net.minecraft.world.level.block.entity.SignText.EMPTY)) continue; if (sb.length() > 0) sb.append(';'); sb.append(slot == net.minecraft.world.level.block.entity.SignTextSlot.FRONT ? "front:" : "back:");
				var ms = tx.getMessages(false); for (int i = 0; i < ms.size(); i++) sb.append(i > 0 ? "|" : "").append(ms.get(i).getString()); sb.append(',').append(tx.getColor().getName()).append(',').append(tx.hasGlowingText()); }
			if (se.isWaxed()) sb.append(sb.length() > 0 ? ";" : "").append("waxed"); return sb.toString(); }
		return "";
	}
	private static String blockArg(String s) { return s.isEmpty() ? "minecraft:air" : s; }
}
