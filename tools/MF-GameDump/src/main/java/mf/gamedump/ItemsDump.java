package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import mf.gamedump.mixin.FurnaceAccess;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.tags.ItemTags;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.ItemStackTemplate;
import net.minecraft.world.item.crafting.AbstractCookingRecipe;
import net.minecraft.world.item.crafting.Recipe;
import net.minecraft.world.item.crafting.RecipeHolder;
import net.minecraft.world.item.crafting.RecipeType;
import net.minecraft.world.item.crafting.SingleRecipeInput;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import com.mojang.serialization.JsonOps;
import net.minecraft.core.component.DataComponentPatch;
import net.minecraft.world.item.crafting.CraftingInput;
import net.minecraft.world.item.crafting.CraftingRecipe;
import net.minecraft.world.item.crafting.Ingredient;
import net.minecraft.world.item.crafting.ShapedRecipe;
import net.minecraft.world.item.crafting.ShapelessRecipe;

// Предметы игры (Э6): сколько в стопке; печи — рецепты (что во что, за сколько тиков) и топливо (сколько горит, ускорение),
// что остаётся от топлива (ведро от ведра лавы), что воронка может забрать снизу из слота топлива.
// items.json: { stack: { id: n≠64 }, cook: { печь: { id: [результат, число, тиков] } }, fuel: { печь: { id: [тиков, ускорение] } },
//               remainder: { id: id }, bottomTake: [id] }
public final class ItemsDump {
	static void dump(MinecraftServer server, Path out) throws Exception {
		JsonObject root = new JsonObject(), stack = new JsonObject(), cook = new JsonObject(), fuel = new JsonObject(), rem = new JsonObject();
		JsonArray bottom = new JsonArray();
		ServerLevel level = server.overworld();
		int all = 0;
		for (Item item : BuiltInRegistries.ITEM) { all++;
			String id = BuiltInRegistries.ITEM.getKey(item).getPath(); ItemStack st = new ItemStack(item);
			if (st.getMaxStackSize() != 64) stack.addProperty(id, st.getMaxStackSize());
			ItemStackTemplate r = item.getCraftingRemainder(); if (r != null) rem.addProperty(id, BuiltInRegistries.ITEM.getKey(r.item().value()).getPath());
			if (st.is(ItemTags.FURNACE_FUEL_BOTTOM_TAKEABLE)) bottom.add(id);
		}
		Object[][] kinds = { { "furnace", Blocks.FURNACE, RecipeType.SMELTING }, { "blast_furnace", Blocks.BLAST_FURNACE, RecipeType.BLASTING }, { "smoker", Blocks.SMOKER, RecipeType.SMOKING } };
		BlockPos pos = new BlockPos(0, 300, 0);
		for (Object[] k : kinds) {
			String name = (String) k[0]; Block block = (Block) k[1]; @SuppressWarnings("unchecked") RecipeType<AbstractCookingRecipe> type = (RecipeType<AbstractCookingRecipe>) k[2];
			JsonObject c = new JsonObject(), f = new JsonObject();
			level.setBlock(pos, block.defaultBlockState(), 2 | 16);
			FurnaceAccess be = (FurnaceAccess) level.getBlockEntity(pos);
			for (Item item : BuiltInRegistries.ITEM) {
				String id = BuiltInRegistries.ITEM.getKey(item).getPath(); ItemStack st = new ItemStack(item);
				SingleRecipeInput in = new SingleRecipeInput(st);
				Optional<RecipeHolder<AbstractCookingRecipe>> rec = server.getRecipeManager().getRecipeFor(type, in, level, (ResourceKey<Recipe<?>>) null);
				if (rec.isPresent()) { ItemStack res = rec.get().value().assemble(in); JsonArray a = new JsonArray();
					a.add(BuiltInRegistries.ITEM.getKey(res.getItem()).getPath()); a.add(res.getCount()); a.add(rec.get().value().cookingTime()); c.add(id, a); }
				if (st.has(DataComponents.COOKING_FUEL)) { JsonArray a = new JsonArray(); a.add(be.mfBurn(level, st)); a.add(be.mfSpeed(level, st)); f.add(id, a); }
			}
			cook.add(name, c); fuel.add(name, f);
		}
		level.setBlock(pos, Blocks.AIR.defaultBlockState(), 2 | 16);
		root.add("craft", craft(server)); root.add("cookBook", cookBook(server));
		gear(server, level, root);
		root.add("brew", brew(server, level, pos));
		JsonArray shelf = new JsonArray(); for (Item item : BuiltInRegistries.ITEM) if (new ItemStack(item).is(ItemTags.BOOKSHELF_BOOKS)) shelf.add(BuiltInRegistries.ITEM.getKey(item).getPath());
		root.add("bookshelfBooks", shelf);
		JsonObject songs = new JsonObject(); // пластинки: [сигнал компаратора, длина в тиках] (JukeboxSong.comparatorOutput, lengthInTicks)
		for (Item item : BuiltInRegistries.ITEM) net.minecraft.world.item.JukeboxSong.fromStack(new ItemStack(item)).ifPresent(h -> { JsonArray a = new JsonArray(); a.add(h.value().comparatorOutput()); a.add(h.value().lengthInTicks()); songs.add(BuiltInRegistries.ITEM.getKey(item).getPath(), a); });
		root.add("songs", songs);
		JsonObject compost = new JsonObject(); // компостер: предмет → сколько слоёв (число) или правило игры («compostable/low» — шанс в ContextIntProviders)
		for (Item item : BuiltInRegistries.ITEM) { var c = new ItemStack(item).get(DataComponents.COMPOSTABLE); if (c == null) continue; String id = BuiltInRegistries.ITEM.getKey(item).getPath();
			if (c.layers() instanceof net.minecraft.world.level.storage.loot.providers.number.ints.ResolvableInt.Constant k) compost.addProperty(id, k.value());
			else if (c.layers() instanceof net.minecraft.world.level.storage.loot.providers.number.ints.ResolvableInt.Reference r) compost.addProperty(id, r.key().identifier().getPath()); }
		root.add("compost", compost);
		// блоки для движения сущностей: [трение, замедление, прыгучесть, отскок] — где не как у обычного блока (0.6, 1, 1, 0);
		// теги: не дают отскока, не мешают воронке брать предметы сверху
		JsonObject phys = new JsonObject(); JsonArray noBounce = new JsonArray(), notBlocking = new JsonArray();
		for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) { String id = BuiltInRegistries.BLOCK.getKey(b).getPath();
			if (b.getFriction() != 0.6F || b.getSpeedFactor() != 1.0F || b.getJumpFactor() != 1.0F || b.getBounceRestitution() != 0.0F) { JsonArray a = new JsonArray(); a.add(b.getFriction()); a.add(b.getSpeedFactor()); a.add(b.getJumpFactor()); a.add(b.getBounceRestitution()); phys.add(id, a); }
			if (b.defaultBlockState().is(net.minecraft.tags.BlockTags.SUPPRESSES_BOUNCE)) noBounce.add(id);
			if (b.defaultBlockState().is(net.minecraft.tags.BlockTags.DOES_NOT_BLOCK_HOPPERS)) notBlocking.add(id); }
		root.add("blockPhys", phys); root.add("suppressesBounce", noBounce); root.add("notBlockingHoppers", notBlocking);
		// предметы на земле (Э7): какие не горят (огонь, лава — урон с тегом is_fire) и не взрываются; блоки, сквозь которые не течёт жидкость (тег blocks_fluid_flow — течение)
		JsonArray fireProof = new JsonArray(), blastProof = new JsonArray(), fluidBlocking = new JsonArray();
		for (Item item : BuiltInRegistries.ITEM) { ItemStack st = new ItemStack(item); String id = BuiltInRegistries.ITEM.getKey(item).getPath();
			if (!st.canBeHurtBy(level.damageSources().inFire())) fireProof.add(id);
			if (!st.canBeHurtBy(level.damageSources().explosion((net.minecraft.world.entity.Entity) null, (net.minecraft.world.entity.Entity) null))) blastProof.add(id); }
		for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) if (b.defaultBlockState().is(net.minecraft.tags.BlockTags.BLOCKS_FLUID_FLOW)) fluidBlocking.add(BuiltInRegistries.BLOCK.getKey(b).getPath());
		// взрывы: стойкость блоков (Block.getExplosionResistance; не 0) и жидкостей (вода, лава)
		JsonObject blast = new JsonObject();
		for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) if (b.getExplosionResistance() != 0.0F) blast.addProperty(BuiltInRegistries.BLOCK.getKey(b).getPath(), b.getExplosionResistance());
		blast.addProperty("#water", net.minecraft.world.level.material.Fluids.WATER.defaultFluidState().getExplosionResistance());
		blast.addProperty("#lava", net.minecraft.world.level.material.Fluids.LAVA.defaultFluidState().getExplosionResistance());
		root.add("blast", blast);
		// ломание (Э8): твёрдость блоков (getDestroySpeed; нет — 0, −1 — не ломается), каким нужен инструмент для добычи (requiresCorrectToolForDrops),
		// инструменты (компонент TOOL: скорость по умолчанию, правила по порядку: блоки «#тег» или список, скорость, годен для добычи), блоки тегов из правил,
		// и проверка: прогресс ломания за тик (BlockState.getDestroyProgress) болванчиком на земле с предметом в руке — для теста формулы
		JsonObject hard = new JsonObject(); JsonArray needsTool = new JsonArray();
		for (Block b : BuiltInRegistries.BLOCK) { String id = BuiltInRegistries.BLOCK.getKey(b).getPath(); float h = b.defaultBlockState().getDestroySpeed(level, BlockPos.ZERO);
			if (h != 0.0F) hard.addProperty(id, h); if (b.defaultBlockState().requiresCorrectToolForDrops()) needsTool.add(id); }
		JsonObject tools = new JsonObject(), toolTags = new JsonObject();
		for (Item item : BuiltInRegistries.ITEM) { var tool = new ItemStack(item).get(DataComponents.TOOL); if (tool == null) continue;
			JsonObject o = new JsonObject(); o.addProperty("def", tool.defaultMiningSpeed()); JsonArray rules = new JsonArray();
			for (var r : tool.rules()) { JsonArray ra = new JsonArray(); var key = r.blocks().unwrapKey();
				if (key.isPresent()) { String tn = key.get().location().getPath(); ra.add("#" + tn);
					if (!toolTags.has(tn)) { JsonArray l = new JsonArray(); for (var hb : r.blocks()) l.add(BuiltInRegistries.BLOCK.getKey(hb.value()).getPath()); toolTags.add(tn, l); } }
				else { JsonArray l = new JsonArray(); for (var hb : r.blocks()) l.add(BuiltInRegistries.BLOCK.getKey(hb.value()).getPath()); ra.add(l); }
				if (r.speed().isPresent()) ra.add(r.speed().get()); else ra.add((Number) null);
				if (r.correctForDrops().isPresent()) ra.add(r.correctForDrops().get()); else ra.add((Boolean) null);
				rules.add(ra); }
			o.add("rules", rules); tools.add(BuiltInRegistries.ITEM.getKey(item).getPath(), o); }
		JsonArray mineCheck = new JsonArray(); var fp = net.fabricmc.fabric.api.entity.FakePlayer.get(level); fp.setOnGround(true);
		String[] mItems = { "air", "wooden_pickaxe", "stone_pickaxe", "copper_pickaxe", "iron_pickaxe", "golden_pickaxe", "diamond_pickaxe", "netherite_pickaxe", "wooden_axe", "diamond_axe", "iron_shovel", "netherite_hoe", "shears", "iron_sword", "stick" };
		String[] mBlocks = { "stone", "cobblestone", "dirt", "grass_block", "sand", "gravel", "oak_log", "oak_planks", "oak_leaves", "glass", "obsidian", "iron_ore", "diamond_ore", "deepslate", "bedrock", "cobweb", "white_wool", "melon", "bamboo", "hay_block", "snow", "ice", "netherrack", "end_stone", "torch", "redstone_wire", "vine", "sculk", "chest", "anvil", "ancient_debris", "pumpkin" };
		for (String it : mItems) { fp.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, it.equals("air") ? ItemStack.EMPTY : new ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse("minecraft:" + it))));
			for (String bl : mBlocks) { var st = BuiltInRegistries.BLOCK.getValue(net.minecraft.resources.Identifier.parse("minecraft:" + bl)).defaultBlockState();
				JsonArray a = new JsonArray(); a.add(it); a.add(bl); a.add(st.getDestroyProgress(fp, level, BlockPos.ZERO)); mineCheck.add(a); } }
		fp.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, ItemStack.EMPTY);
		root.add("hardness", hard); root.add("needsTool", needsTool); root.add("tools", tools); root.add("toolTags", toolTags); root.add("mineCheck", mineCheck);
		// костная мука на мох (VegetationPatchFeature): какие блоки мох захватывает (тег moss_replaceable)
		JsonArray mossRep = new JsonArray();
		for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) if (b.defaultBlockState().is(net.minecraft.tags.BlockTags.MOSS_REPLACEABLE)) mossRep.add(BuiltInRegistries.BLOCK.getKey(b).getPath());
		root.add("mossReplaceable", mossRep);
		root.add("fireProof", fireProof); root.add("blastProof", blastProof); root.add("fluidBlocking", fluidBlocking);
		root.add("loot", loot(server));
		root.addProperty("items", all); root.add("stack", stack); root.add("cook", cook); root.add("fuel", fuel); root.add("remainder", rem); root.add("bottomTake", bottom);
		Files.createDirectories(out.getParent());
		Files.writeString(out, new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create().toJson(root));
	}

	// рецепты верстака (Э6: автокрафтер) в порядке игры (RecipeMap.byType — первым подходит первый):
	// ing — списки предметов (ингредиент = любой из списка), list — [«shaped», ш, в, [ингредиент|-1…], результат, число, компоненты?]
	// или [«shapeless», [ингредиент…], результат, число, компоненты?]; особые (фейерверки, покраска, копия книги…) — [«special», id]
	static JsonObject craft(MinecraftServer server) throws Exception {
		JsonObject out = new JsonObject(); JsonArray ings = new JsonArray(), list = new JsonArray(), book = new JsonArray();
		Map<String, Integer> seen = new HashMap<>();
		java.util.function.Function<Ingredient, Integer> ing = in -> { List<String> ids = new ArrayList<>();
			in.items().forEach(h -> ids.add(BuiltInRegistries.ITEM.getKey(h.value()).getPath())); ids.sort(null);
			String key = String.join(",", ids); return seen.computeIfAbsent(key, k -> { JsonArray a = new JsonArray(); ids.forEach(a::add); ings.add(a); return ings.size() - 1; }); };
		var ops = server.registryAccess().createSerializationContext(JsonOps.INSTANCE);
		java.lang.reflect.Field shapeless = ShapelessRecipe.class.getDeclaredField("ingredients"); shapeless.setAccessible(true);
		for (RecipeHolder<?> h : server.getRecipeManager().getRecipes()) {
			if (!(h.value() instanceof CraftingRecipe r)) continue; book.add(bookOf(r));
			JsonArray e = new JsonArray(); List<ItemStack> grid = new ArrayList<>(); int w, hgt;
			if (r instanceof ShapedRecipe sr) {
				e.add("shaped"); w = sr.getWidth(); hgt = sr.getHeight(); e.add(w); e.add(hgt); JsonArray cells = new JsonArray();
				for (Optional<Ingredient> o : sr.getIngredients()) { cells.add(o.map(ing).orElse(-1)); grid.add(o.map(i -> new ItemStack(i.items().findFirst().get())).orElse(ItemStack.EMPTY)); }
				e.add(cells);
			} else if (r instanceof ShapelessRecipe sl) {
				e.add("shapeless"); @SuppressWarnings("unchecked") List<Ingredient> li = (List<Ingredient>) shapeless.get(sl); JsonArray cells = new JsonArray();
				for (Ingredient i : li) { cells.add(ing.apply(i)); grid.add(new ItemStack(i.items().findFirst().get())); }
				e.add(cells); w = grid.size(); hgt = 1;
				if (w > 3) { w = 3; hgt = (grid.size() + 2) / 3; while (grid.size() < w * hgt) grid.add(ItemStack.EMPTY); }
			} else { e.add("special"); e.add(h.id().identifier().getPath()); list.add(e); continue; }
			ItemStack res = r.assemble(CraftingInput.of(w, hgt, grid));
			e.add(BuiltInRegistries.ITEM.getKey(res.getItem()).getPath()); e.add(res.getCount());
			DataComponentPatch p = res.getComponentsPatch(); if (!p.isEmpty()) e.add(DataComponentPatch.CODEC.encodeStart(ops, p).getOrThrow());
			list.add(e);
		}
		out.add("ing", ings); out.add("list", list); out.add("book", book); return out;
	}
	// вещи с прочностью и броня (5в, шаг 4). gear: предмет → { d — прочность, t — износ за сломанный блок, s — куда надевается, a — вид на игроке,
	// ar, to — броня и твёрдость, h — изнашивается от ударов, w — надевается из руки, f — урон огнём не портит }
	// damageTags: урон мимо брони и огненный; armorCheck: [урон, броня, твёрдость, сколько пройдёт]; repairCheck: [предмет, износ 1, износ 2, износ починенного]
	static void gear(MinecraftServer server, ServerLevel level, JsonObject root) {
		JsonObject gear = new JsonObject();
		for (Item item : BuiltInRegistries.ITEM) {
			ItemStack st = new ItemStack(item); JsonObject o = new JsonObject(); var eq = st.get(DataComponents.EQUIPPABLE); var tool = st.get(DataComponents.TOOL);
			if (st.isDamageableItem()) { o.addProperty("d", st.getMaxDamage()); if (tool != null && tool.damagePerBlock() > 0) o.addProperty("t", tool.damagePerBlock()); if (!st.canBeHurtBy(level.damageSources().inFire())) o.addProperty("f", 1); }
			if (eq != null) { o.addProperty("s", eq.slot().getName()); eq.assetId().ifPresent(k -> o.addProperty("a", k.identifier().getPath())); if (eq.damageOnHurt()) o.addProperty("h", 1); if (eq.swappable()) o.addProperty("w", 1);
				double[] v = new double[2];
				st.forEachModifier(eq.slot(), (attr, mod) -> { if (attr.is(net.minecraft.world.entity.ai.attributes.Attributes.ARMOR)) v[0] += mod.amount(); if (attr.is(net.minecraft.world.entity.ai.attributes.Attributes.ARMOR_TOUGHNESS)) v[1] += mod.amount(); });
				if (v[0] != 0) o.addProperty("ar", v[0]); if (v[1] != 0) o.addProperty("to", v[1]); }
			if (o.size() > 0) gear.add(BuiltInRegistries.ITEM.getKey(item).getPath(), o);
		}
		root.add("gear", gear);
		JsonObject tags = new JsonObject(); JsonArray byp = new JsonArray(), fire = new JsonArray();
		server.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.DAMAGE_TYPE).listElements().forEach(h -> { String id = h.key().identifier().getPath();
			if (h.is(net.minecraft.tags.DamageTypeTags.BYPASSES_ARMOR)) byp.add(id); if (h.is(net.minecraft.tags.DamageTypeTags.IS_FIRE)) fire.add(id); });
		tags.add("bypassesArmor", byp); tags.add("isFire", fire); root.add("damageTags", tags);
		JsonArray ac = new JsonArray(); var src = level.damageSources().inFire();
		for (float dmg : new float[] { 0.5F, 1, 2, 4, 7, 10, 25, 60 }) for (float ar : new float[] { 1, 3, 7, 15, 20, 24 }) for (float to : new float[] { 0, 2, 8, 12 }) {
			JsonArray a = new JsonArray(); a.add(dmg); a.add(ar); a.add(to); a.add(net.minecraft.world.damagesource.CombatRules.getDamageAfterAbsorb(null, dmg, src, ar, to)); ac.add(a); }
		root.add("armorCheck", ac);
		JsonArray rc = new JsonArray();
		for (Item item : new Item[] { net.minecraft.world.item.Items.IRON_PICKAXE, net.minecraft.world.item.Items.WOODEN_SWORD, net.minecraft.world.item.Items.DIAMOND_CHESTPLATE, net.minecraft.world.item.Items.SHEARS })
			for (int[] d : new int[][] { { 0, 0 }, { 10, 20 }, { 200, 240 }, { 58, 57 }, { 1, 230 } }) {
				ItemStack x = new ItemStack(item), y = new ItemStack(item); if (d[0] >= x.getMaxDamage() || d[1] >= x.getMaxDamage()) continue; x.setDamageValue(d[0]); y.setDamageValue(d[1]);
				ItemStack r = net.minecraft.world.item.crafting.RepairItemRecipe.INSTANCE.assemble(CraftingInput.of(2, 1, List.of(x, y)));
				JsonArray a = new JsonArray(); a.add(BuiltInRegistries.ITEM.getKey(item).getPath()); a.add(d[0]); a.add(d[1]); a.add(r.getDamageValue()); rc.add(a); }
		root.add("repairCheck", rc);
	}
	// книга рецептов: вкладка и группа («» — без группы); craft.book — рядом с craft.list
	static JsonArray bookOf(Recipe<?> r) { JsonArray a = new JsonArray(); a.add(BuiltInRegistries.RECIPE_BOOK_CATEGORY.getKey(r.recipeBookCategory()).getPath()); a.add(r.group()); return a; }
	// рецепты печей по одному в порядке игры: печь → [[[предметы…], результат, вкладка, группа]…]
	static JsonObject cookBook(MinecraftServer server) {
		JsonObject out = new JsonObject(); Object[][] kinds = { { "furnace", RecipeType.SMELTING }, { "blast_furnace", RecipeType.BLASTING }, { "smoker", RecipeType.SMOKING } };
		for (Object[] k : kinds) { JsonArray list = new JsonArray();
			for (RecipeHolder<?> h : server.getRecipeManager().getRecipes()) {
				if (!(h.value() instanceof AbstractCookingRecipe r) || r.getType() != k[1]) continue;
				List<String> ids = new ArrayList<>(); r.placementInfo().ingredients().get(0).items().forEach(i -> ids.add(BuiltInRegistries.ITEM.getKey(i.value()).getPath())); ids.sort(null);
				JsonArray e = new JsonArray(), in = new JsonArray(); ids.forEach(in::add); e.add(in);
				e.add(BuiltInRegistries.ITEM.getKey(r.assemble(new SingleRecipeInput(new ItemStack(r.placementInfo().ingredients().get(0).items().findFirst().get()))).getItem()).getPath());
				e.addAll(bookOf(r)); list.add(e);
			}
			out.add((String) k[0], list); }
		return out;
	}

	// варочная стойка: что кладётся вниз (зелья, бутылки), что сверху (ингредиенты), топливо (варок, ускорение) и рецепты:
	// list — [зелье-вход, ингредиент, зелье-выход], зелье — «предмет» или «предмет|зелье» (potion_contents), по порядку игры (первый подходящий)
	static JsonObject brew(MinecraftServer server, ServerLevel level, BlockPos pos) {
		JsonObject out = new JsonObject(); JsonArray inputs = new JsonArray(), reagents = new JsonArray(), list = new JsonArray(); JsonObject fuel = new JsonObject();
		var rm = server.getRecipeManager(); var inSet = rm.propertySet(net.minecraft.world.item.crafting.RecipePropertySet.BREWING_INPUTS); var reSet = rm.propertySet(net.minecraft.world.item.crafting.RecipePropertySet.BREWING_REAGENTS);
		List<Item> ins = new ArrayList<>(), res = new ArrayList<>();
		level.setBlock(pos, Blocks.BREWING_STAND.defaultBlockState(), 2 | 16); mf.gamedump.mixin.BrewAccess be = (mf.gamedump.mixin.BrewAccess) level.getBlockEntity(pos);
		for (Item item : BuiltInRegistries.ITEM) { ItemStack st = new ItemStack(item); String id = BuiltInRegistries.ITEM.getKey(item).getPath();
			if (inSet.test(st) || st.is(ItemTags.BREWING_POTION_INPUTS)) { inputs.add(id); ins.add(item); }
			if (reSet.test(st)) { reagents.add(id); res.add(item); }
			var bf = st.get(DataComponents.BREWING_FUEL); if (bf != null) { JsonArray a = new JsonArray(); a.add(be.mfUses(level, bf)); a.add(be.mfSpeed(level, bf)); fuel.add(id, a); } }
		level.setBlock(pos, Blocks.AIR.defaultBlockState(), 2 | 16);
		java.util.function.Function<ItemStack, String> key = st -> { String k = BuiltInRegistries.ITEM.getKey(st.getItem()).getPath(); var pc = st.get(DataComponents.POTION_CONTENTS);
			return pc != null && pc.potion().isPresent() ? k + "|" + pc.potion().get().unwrapKey().get().identifier().getPath() : k; };
		for (Item in : ins) { List<ItemStack> variants = new ArrayList<>(); variants.add(new ItemStack(in));
			BuiltInRegistries.POTION.listElements().forEach(p -> variants.add(net.minecraft.world.item.alchemy.PotionContents.createItemStack(in, p)));
			for (ItemStack st : variants) for (Item r : res) { var input = new net.minecraft.world.item.crafting.BrewingInput(st, new ItemStack(r));
				var rec = rm.getRecipeFor(RecipeType.BREWING, input, level, (ResourceKey<Recipe<?>>) null); if (rec.isEmpty()) continue;
				JsonArray a = new JsonArray(); a.add(key.apply(st)); a.add(BuiltInRegistries.ITEM.getKey(r).getPath()); a.add(key.apply(rec.get().value().assemble(input))); list.add(a); } }
		out.add("inputs", inputs); out.add("reagents", reagents); out.add("fuel", fuel); out.add("list", list); return out;
	}

	/** Таблицы добычи блоков (Э7): { блок: таблица как в игре (LootTable.DIRECT_CODEC) } — без таблицы блок ничего не роняет. */
	static JsonObject loot(MinecraftServer server) {
		JsonObject o = new JsonObject();
		var ops = server.registryAccess().createSerializationContext(JsonOps.INSTANCE);
		for (Block b : BuiltInRegistries.BLOCK) b.getLootTable().ifPresent(k -> {
			var t = server.reloadableRegistries().getLootTable(k);
			if (t == net.minecraft.world.level.storage.loot.LootTable.EMPTY) return;
			net.minecraft.world.level.storage.loot.LootTable.DIRECT_CODEC.encodeStart(ops, t).result().ifPresent(j -> o.add(BuiltInRegistries.BLOCK.getKey(b).getPath(), j));
		});
		return o;
	}
}
