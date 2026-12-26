package mf.gamedump;

import com.google.gson.JsonArray;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.function.BiConsumer;
import java.util.function.Function;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntitySpawnReason;
import net.minecraft.world.entity.EntityTypes;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.entity.projectile.arrow.AbstractArrow;
import net.minecraft.world.entity.projectile.arrow.Arrow;
import net.minecraft.world.entity.projectile.arrow.ThrownTrident;
import net.minecraft.world.item.CrossbowItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.EnchantmentHelper;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.Vec3;

/** чары трезубца, арбалета, булавы, воды и шага — как считает игра (в items.json).
 * impaleCheck: [моб, уровень, урон, с чарами]; spinCheck: [уровень Тягуна, поворот, наклон, vx, vy, vz]; loyalCheck: [уровень Верности, место, скорость, [x, y, z] по тикам] — хозяин ногами в 8.5, 250, 8.5;
 * chargeCheck: [уровень Быстрой перезарядки, тиков]; multiCheck: [поворот, наклон, [скорости трёх стрел]]; pierceCheck: [уровень Пронзающей стрелы, скольких из восьми ранила];
 * smashCheck: [чары, падал, бежит, урон корове, vy игрока потом, падал потом]; breachCheck: [уровень Пробития, надето ×4, урон, сколько прошло];
 * attrCheck: [чара, уровень, атрибут, значение]; airCheck: [уровень Подводного дыхания, зерно, воздух через 200 тиков]; frostCheck: [уровень, x, z, [клетки льда]] — вода на y 239, ноги на 240;
 * lungeCheck: [уровень Выпада, поворот, наклон, сытость, в воде ли, vx, vy, vz, истощение, износ]; lureCheck: [уровень Приманки, зерно, на каком тике клюнуло, сколько тиков держится];
 * luckCheck: [уровень Морской удачи, открытая ли вода, {вещь: сколько из 3000}, {чара+уровень на луке, удочке и книге: сколько}] */
final class CharmsDump {
	private static java.lang.reflect.Field find(Class<?> c, String n) { for (; c != null; c = c.getSuperclass()) try { var f = c.getDeclaredField(n); f.setAccessible(true); return f; } catch (NoSuchFieldException e) { } throw new IllegalStateException(n); }
	private static Object call(Class<?> c, String n, Object on, Class<?>[] t, Object... a) throws ReflectiveOperationException { var m = c.getDeclaredMethod(n, t); m.setAccessible(true); return m.invoke(on, a); }
	private static JsonArray arr(Object... l) { JsonArray a = new JsonArray(); for (Object o : l) if (o instanceof Number n) a.add(n); else if (o instanceof String s) a.add(s); else if (o instanceof Boolean b) a.add(b); else if (o == null) a.add(JsonNull.INSTANCE); else a.add((com.google.gson.JsonElement) o); return a; }
	private static JsonArray vec(Vec3 v) { return arr(v.x, v.y, v.z); }
	private static Runnable wear(LivingEntity e, ItemStack s, EquipmentSlot slot) { var undo = new ArrayList<Runnable>(); s.forEachModifier(slot, (attr, mod) -> { var a = e.getAttribute(attr); if (a == null || a.hasModifier(mod.id())) return; a.addTransientModifier(mod); undo.add(() -> a.removeModifier(mod.id())); }); return () -> undo.forEach(Runnable::run); }

	static void run(ServerLevel level, JsonObject root, Function<String, ItemStack> it, BiConsumer<ItemStack, JsonObject> put) {
		try { go(level, root, (id, o) -> { ItemStack s = it.apply(id); put.accept(s, o); return s; }); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
	}
	private static JsonObject one(String k, int v) { JsonObject o = new JsonObject(); if (v > 0) o.addProperty(k, v); return o; }
	private static void go(ServerLevel level, JsonObject root, java.util.function.BiFunction<String, JsonObject, ItemStack> make) throws ReflectiveOperationException {
		var R = new java.util.Random(32); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var hand = InteractionHand.MAIN_HAND; var MH = EquipmentSlot.MAINHAND; boolean was = pl.getAbilities().instabuild; pl.getAbilities().instabuild = false; pl.setPos(8.5, 250, 8.5);
		JsonArray out = new JsonArray(), names = new JsonArray();
		for (var t : BuiltInRegistries.ENTITY_TYPE) { var e = t.create(level, EntitySpawnReason.COMMAND); if (!(e instanceof Mob)) continue; int lv = 1 + R.nextInt(5); float d = 1 + R.nextInt(9); String id = BuiltInRegistries.ENTITY_TYPE.getKey(t).getPath();
			float got = EnchantmentHelper.modifyDamage(level, make.apply("trident", one("impaling", lv)), e, level.damageSources().playerAttack(pl), d); out.add(arr(id, lv, d, got)); if (got != d) names.add(id); e.discard(); }
		root.add("impaleCheck", out); root.getAsJsonObject("charms").add("impale", names);

		out = new JsonArray(); var wet = find(Entity.class, "wasTouchingWater");
		for (int i = 0; i < 40; i++) { int lv = 1 + i % 3; float yaw = R.nextInt(360) - 180, pitch = R.nextInt(180) - 90; ItemStack s = make.apply("trident", one("riptide", lv)); pl.setItemInHand(hand, s); pl.setYRot(yaw); pl.setXRot(pitch); pl.setOnGround(false); pl.setDeltaMovement(Vec3.ZERO); wet.setBoolean(pl, true);
			s.getItem().releaseUsing(s, level, pl, s.getUseDuration(pl) - 10); out.add(arr(lv, yaw, pitch, pl.getDeltaMovement().x, pl.getDeltaMovement().y, pl.getDeltaMovement().z)); wet.setBoolean(pl, false); find(LivingEntity.class, "autoSpinAttackTicks").setInt(pl, 0); find(LivingEntity.class, "autoSpinAttackItemStack").set(pl, null); call(LivingEntity.class, "setLivingEntityFlag", pl, new Class<?>[] { int.class, boolean.class }, 4, false); /* больше не крутится: иначе бьёт трезубцем */ }
		root.add("spinCheck", out); pl.setPos(8.5, 250, 8.5); pl.setDeltaMovement(Vec3.ZERO); pl.setXRot(0);

		out = new JsonArray(); var dealt = find(ThrownTrident.class, "dealtDamage");
		for (int i = 0; i < 12; i++) { int lv = 1 + i % 3; var tr = new ThrownTrident(level, pl, make.apply("trident", one("loyalty", lv))); tr.setPos(8.5 + R.nextInt(30) - 15, 250 + R.nextInt(16) - 4, 8.5 + R.nextInt(30) - 15); tr.setDeltaMovement(R.nextDouble() - .5, R.nextDouble() - .5, R.nextDouble() - .5); dealt.setBoolean(tr, true);
			JsonArray p = vec(tr.position()), v = vec(tr.getDeltaMovement()), way = new JsonArray(); for (int k = 0; k < 40; k++) { tr.tick(); way.add(vec(tr.position())); } out.add(arr(lv, p, v, way)); tr.discard(); }
		root.add("loyalCheck", out);

		out = new JsonArray(); for (int lv = 0; lv <= 3; lv++) out.add(arr(lv, CrossbowItem.getChargeDuration(make.apply("crossbow", one("quick_charge", lv)), pl))); root.add("chargeCheck", out);
		out = new JsonArray(); int many = EnchantmentHelper.processProjectileCount(level, make.apply("crossbow", one("multishot", 1)), pl, 1);
		for (int i = 0; i < 40; i++) { float yaw = R.nextInt(360) - 180, pitch = R.nextInt(181) - 90; pl.setYRot(yaw); pl.setYHeadRot(yaw); pl.yHeadRotO = yaw; pl.setXRot(pitch); pl.xRotO = pitch; ItemStack xb = make.apply("crossbow", one("multishot", 1)); float max = EnchantmentHelper.processProjectileSpread(level, xb, pl, 0F), step = 2F * max / (many - 1), off = (many - 1) % 2 * step / 2F, dir = 1; JsonArray vs = new JsonArray();
			for (int k = 0; k < many; k++) { float angle = off + dir * ((k + 1) / 2) * step; dir = -dir; var ar = new Arrow(level, pl, make.apply("arrow", new JsonObject()), xb);
				call(CrossbowItem.class, "shootProjectile", xb.getItem(), new Class<?>[] { LivingEntity.class, net.minecraft.world.entity.projectile.Projectile.class, int.class, float.class, float.class, float.class, LivingEntity.class }, pl, ar, k, 3.15F, 0F, angle, null); vs.add(vec(ar.getDeltaMovement())); ar.discard(); }
			out.add(arr(yaw, pitch, vs)); }
		root.add("multiCheck", out); pl.setXRot(0); pl.xRotO = 0;
		out = new JsonArray(); for (int lv = 0; lv <= 4; lv++) { var ar = new Arrow(level, pl, make.apply("arrow", new JsonObject()), make.apply("crossbow", one("piercing", lv))); ar.setPos(8.5, 250.7, 9); ar.setDeltaMovement(0, 0, 3.15); int hurt = 0;
			for (int k = 0; k < 8 && !ar.isRemoved(); k++) { var c = cow(level); call(AbstractArrow.class, "onHitEntity", ar, new Class<?>[] { EntityHitResult.class }, new EntityHitResult(c)); if (c.getHealth() < 100) hurt++; c.discard(); } out.add(arr(lv, hurt)); ar.discard(); }
		root.add("pierceCheck", out);

		out = new JsonArray(); var ready = find(LivingEntity.class, "attackStrengthTicker");
		for (int i = 0; i < 60; i++) { JsonObject o = one("density", R.nextInt(6)); ItemStack s = make.apply("mace", o); pl.setItemInHand(hand, s); var undo = wear(pl, s, MH); double fall = R.nextInt(48) / 4.0; boolean run = R.nextInt(4) == 0; pl.setYRot(0); pl.setOnGround(false); pl.fallDistance = fall; pl.setSprinting(run); pl.setDeltaMovement(0, -.5, 0); ready.setInt(pl, 1000);
			var c = cow(level); pl.attack(c); out.add(arr(o, fall, run, 100 - c.getHealth(), pl.getDeltaMovement().y, pl.fallDistance)); undo.run(); c.discard(); }
		root.add("smashCheck", out); pl.setSprinting(false); pl.fallDistance = 0; pl.setDeltaMovement(Vec3.ZERO); pl.setOnGround(true);
		out = new JsonArray(); String[][] suits = { { "iron_boots", "iron_leggings", "iron_chestplate", "iron_helmet" }, { "netherite_boots", "netherite_leggings", "netherite_chestplate", "netherite_helmet" }, { null, "leather_leggings", "diamond_chestplate", null } }; EquipmentSlot[] slots = { EquipmentSlot.FEET, EquipmentSlot.LEGS, EquipmentSlot.CHEST, EquipmentSlot.HEAD };
		for (int i = 0; i < 60; i++) { int lv = i % 5; String[] suit = suits[R.nextInt(3)]; float dmg = 1 + R.nextInt(30); var z = EntityTypes.HUSK.create(level, EntitySpawnReason.COMMAND); z.getAttribute(Attributes.MAX_HEALTH).setBaseValue(100); z.setHealth(100); z.setPos(8.5, 250, 10.5); z.getAttribute(Attributes.ARMOR).removeModifiers(); JsonArray set = new JsonArray(); var base = z.getAttributeValue(Attributes.ARMOR);
			for (int k = 0; k < 4; k++) { set.add(suit[k] == null ? JsonNull.INSTANCE : new com.google.gson.JsonPrimitive(suit[k])); if (suit[k] != null) { ItemStack s = make.apply(suit[k], new JsonObject()); z.setItemSlot(slots[k], s); wear(z, s, slots[k]); } }
			pl.setItemInHand(hand, make.apply("mace", one("breach", lv))); float h = z.getHealth(); z.hurtServer(level, level.damageSources().playerAttack(pl), dmg); out.add(arr(lv, set, dmg, h - z.getHealth(), base)); z.discard(); }
		root.add("breachCheck", out); pl.setItemInHand(hand, ItemStack.EMPTY);

		out = new JsonArray(); Object[][] sea = { { "depth_strider", "iron_boots", EquipmentSlot.FEET, Attributes.WATER_MOVEMENT_EFFICIENCY, 3 }, { "swift_sneak", "iron_leggings", EquipmentSlot.LEGS, Attributes.SNEAKING_SPEED, 3 }, { "respiration", "iron_helmet", EquipmentSlot.HEAD, Attributes.OXYGEN_BONUS, 3 }, { "aqua_affinity", "iron_helmet", EquipmentSlot.HEAD, Attributes.SUBMERGED_MINING_SPEED, 1 } };
		for (Object[] q : sea) for (int lv = 0; lv <= (Integer) q[4]; lv++) { @SuppressWarnings("unchecked") var at = (net.minecraft.core.Holder<net.minecraft.world.entity.ai.attributes.Attribute>) q[3]; var undo = wear(pl, make.apply((String) q[1], one((String) q[0], lv)), (EquipmentSlot) q[2]); out.add(arr(q[0], lv, at.unwrapKey().get().identifier().getPath(), pl.getAttributeValue(at))); undo.run(); }
		var where = new BlockPos(8, 240, 8); level.getChunk(where); // Скорость души: на почве душ, на земле
		for (int lv = 0; lv <= 3; lv++) { ItemStack s = make.apply("iron_boots", one("soul_speed", lv)); level.setBlock(where.below(), Blocks.SOUL_SOIL.defaultBlockState(), 18); pl.setPos(8.5, 240, 8.5); pl.setOnGround(true); pl.setItemSlot(EquipmentSlot.FEET, s); EnchantmentHelper.runLocationChangedEffects(level, s, pl, EquipmentSlot.FEET);
			for (var at : java.util.List.of(Attributes.MOVEMENT_SPEED, Attributes.MOVEMENT_EFFICIENCY)) out.add(arr("soul_speed", lv, at.unwrapKey().get().identifier().getPath(), pl.getAttributeValue(at))); EnchantmentHelper.stopLocationBasedEffects(s, pl, EquipmentSlot.FEET); }
		pl.setItemSlot(EquipmentSlot.FEET, ItemStack.EMPTY); level.setBlock(where.below(), Blocks.AIR.defaultBlockState(), 18); root.add("attrCheck", out);
		out = new JsonArray(); for (int i = 0; i < 24; i++) { int lv = i % 4, seed = R.nextInt(1000000), air = 300; var undo = wear(pl, make.apply("iron_helmet", one("respiration", lv)), EquipmentSlot.HEAD); pl.getRandom().setSeed(seed); for (int k = 0; k < 200; k++) air = (Integer) call(LivingEntity.class, "decreaseAirSupply", pl, new Class<?>[] { int.class }, air); undo.run(); out.add(arr(lv, seed, air)); }
		root.add("airCheck", out);

		out = new JsonArray(); String[] odd = { "water[level=0]", "water[level=3]", "stone", "air", "seagrass" };
		for (int i = 0; i < 16; i++) { int lv = 1 + i % 2; double x = 8 + R.nextInt(8) / 8.0, z = 8 + R.nextInt(8) / 8.0; JsonArray pool = new JsonArray(), ice = new JsonArray();
			for (int a = 1; a <= 15; a++) for (int b = 1; b <= 15; b++) { int n = R.nextInt(5) == 0 ? R.nextInt(5) : 0; boolean lid = R.nextInt(12) == 0; var p = new BlockPos(a, 239, b); level.setBlock(p, switch (n) { case 1 -> Blocks.WATER.defaultBlockState().setValue(net.minecraft.world.level.block.LiquidBlock.LEVEL, 3); case 2 -> Blocks.STONE.defaultBlockState(); case 3 -> Blocks.AIR.defaultBlockState(); case 4 -> Blocks.SEAGRASS.defaultBlockState(); default -> Blocks.WATER.defaultBlockState(); }, 18); level.setBlock(p.below(), Blocks.STONE.defaultBlockState(), 18); level.setBlock(p.above(), lid ? Blocks.GLASS.defaultBlockState() : Blocks.AIR.defaultBlockState(), 18); if (n > 0 || lid) pool.add(arr(a, b, odd[n], lid)); }
			ItemStack s = make.apply("iron_boots", one("frost_walker", lv)); pl.setPos(x, 240, z); pl.setOnGround(true); pl.setItemSlot(EquipmentSlot.FEET, s); EnchantmentHelper.runLocationChangedEffects(level, s, pl, EquipmentSlot.FEET); EnchantmentHelper.stopLocationBasedEffects(s, pl, EquipmentSlot.FEET);
			for (int a = 1; a <= 15; a++) for (int b = 1; b <= 15; b++) if (level.getBlockState(new BlockPos(a, 239, b)).is(Blocks.FROSTED_ICE)) ice.add(arr(a, b)); out.add(arr(lv, x, z, pool, ice)); }
		for (int a = 1; a <= 15; a++) for (int b = 1; b <= 15; b++) for (int y = 240; y >= 238; y--) level.setBlock(new BlockPos(a, y, b), Blocks.AIR.defaultBlockState(), 18);
		pl.setItemSlot(EquipmentSlot.FEET, ItemStack.EMPTY); root.add("frostCheck", out);
		out = new JsonArray(); pl.setPos(8.5, 250, 8.5); var weary = find(net.minecraft.world.food.FoodData.class, "exhaustionLevel");
		for (int i = 0; i < 48; i++) { int lv = 1 + i % 3, food = i % 8 == 7 ? 6 : 7 + R.nextInt(14); boolean swim = i % 12 == 5; float yaw = R.nextInt(360) - 180, pitch = R.nextInt(181) - 90; ItemStack s = make.apply("iron_spear", one("lunge", lv)); pl.setItemInHand(hand, s); pl.setYRot(yaw); pl.setXRot(pitch); pl.setDeltaMovement(Vec3.ZERO); pl.getFoodData().setFoodLevel(food); weary.setFloat(pl.getFoodData(), 0); wet.setBoolean(pl, swim);
			EnchantmentHelper.doPostPiercingAttackEffects(level, pl); var v = pl.getDeltaMovement(); out.add(arr(lv, yaw, pitch, food, swim, v.x, v.y, v.z, weary.getFloat(pl.getFoodData()), s.getDamageValue())); }
		wet.setBoolean(pl, false); weary.setFloat(pl.getFoodData(), 0); pl.getFoodData().setFoodLevel(20); pl.setDeltaMovement(Vec3.ZERO); pl.setItemInHand(hand, ItemStack.EMPTY); root.add("lungeCheck", out);
		out = new JsonArray(); var hooks = net.minecraft.world.entity.projectile.FishingHook.class; var nib = find(hooks, "nibble"); var rnd = find(Entity.class, "random");
		for (int i = 0; i < 32; i++) { int lv = i % 4, seed = R.nextInt(1000000), t = 0; ItemStack rod = make.apply("fishing_rod", one("lure", lv)); var h = new net.minecraft.world.entity.projectile.FishingHook(pl, level, 0, (int) (EnchantmentHelper.getFishingTimeReduction(level, rod, pl) * 20)); h.setPos(8.5, 250, 8.5); ((net.minecraft.util.RandomSource) rnd.get(h)).setSeed(seed);
			while (t < 3000 && nib.getInt(h) <= 0) { call(hooks, "catchingFish", h, new Class<?>[] { BlockPos.class }, h.blockPosition()); t++; } out.add(arr(lv, seed, t, nib.getInt(h))); h.discard(); }
		root.add("lureCheck", out);
		out = new JsonArray(); var open = find(hooks, "openWater"); var table = level.getServer().reloadableRegistries().getLootTable(net.minecraft.world.level.storage.loot.BuiltInLootTables.FISHING);
		for (int i = 0; i < 8; i++) { int lv = i % 4; ItemStack rod = make.apply("fishing_rod", one("luck_of_the_sea", lv)); int luck = EnchantmentHelper.getFishingLuckBonus(level, rod, pl); var h = new net.minecraft.world.entity.projectile.FishingHook(pl, level, luck, 0); h.setPos(8.5, 250, 8.5); open.setBoolean(h, i > 3); JsonObject got = new JsonObject(), ench = new JsonObject();
			var ps = new net.minecraft.world.level.storage.loot.LootParams.Builder(level).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.ORIGIN, h.position()).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.TOOL, rod).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.THIS_ENTITY, h).withLuck(luck).create(net.minecraft.world.level.storage.loot.parameters.LootContextParamSets.FISHING);
			for (int k = 0; k < 3000; k++) for (ItemStack s : table.getRandomItems(ps, 1000L * i + k + 1)) { String id = BuiltInRegistries.ITEM.getKey(s.getItem()).getPath(); got.addProperty(id, (got.has(id) ? got.get(id).getAsInt() : 0) + 1);
				for (var e : EnchantmentHelper.getEnchantmentsForCrafting(s).entrySet()) { String q = id + ' ' + e.getKey().unwrapKey().get().identifier().getPath() + ' ' + e.getIntValue(); ench.addProperty(q, (ench.has(q) ? ench.get(q).getAsInt() : 0) + 1); } }
			out.add(arr(lv, i > 3, got, ench)); h.discard(); }
		root.add("luckCheck", out); pl.getAbilities().instabuild = was;
	}
	private static net.minecraft.world.entity.animal.cow.Cow cow(ServerLevel level) { var c = EntityTypes.COW.create(level, EntitySpawnReason.COMMAND); c.getAttribute(Attributes.MAX_HEALTH).setBaseValue(100); c.setHealth(100); c.setPos(8.5, 250, 10.5); c.setOnGround(true); c.setDeltaMovement(Vec3.ZERO); return c; }
}
