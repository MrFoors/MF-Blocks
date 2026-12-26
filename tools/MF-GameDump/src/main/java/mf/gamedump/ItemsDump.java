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
import it.unimi.dsi.fastutil.ints.IntList;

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
					a.add(BuiltInRegistries.ITEM.getKey(res.getItem()).getPath()); a.add(res.getCount()); a.add(rec.get().value().cookingTime()); a.add(rec.get().value().experience()); c.add(id, a); }
				if (st.has(DataComponents.COOKING_FUEL)) { JsonArray a = new JsonArray(); a.add(be.mfBurn(level, st)); a.add(be.mfSpeed(level, st)); f.add(id, a); }
			}
			cook.add(name, c); fuel.add(name, f);
		}
		{ JsonObject c = new JsonObject(); // костёр: предмет → [что выйдет, сколько, тиков]
			for (Item item : BuiltInRegistries.ITEM) { SingleRecipeInput in = new SingleRecipeInput(new ItemStack(item)); server.getRecipeManager().getRecipeFor(RecipeType.CAMPFIRE_COOKING, in, level, (ResourceKey<Recipe<?>>) null).ifPresent(h -> { ItemStack r = h.value().assemble(in); JsonArray a = new JsonArray(); a.add(BuiltInRegistries.ITEM.getKey(r.getItem()).getPath()); a.add(r.getCount()); a.add(h.value().cookingTime()); c.add(BuiltInRegistries.ITEM.getKey(item).getPath(), a); }); }
			cook.add("campfire", c); }
		level.setBlock(pos, Blocks.AIR.defaultBlockState(), 2 | 16);
		root.add("craft", craft(server)); root.add("cookBook", cookBook(server));
		food(server, level, root); gear(server, level, root); effects(level, root); special(server, level, root);
		root.add("brew", brew(server, level, pos));
		JsonObject cubes = new JsonObject(); // серный куб: каким становится от проглоченного блока (SulfurCubeArchetypes): прибавки к свойствам, плавает ли, взрыв [сила, фитиль], жжётся ли, толчок от удара [вбок, вверх], звуки, блоки
		server.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.SULFUR_CUBE_ARCHETYPE).listElements().forEach(h -> { var q = h.value(); JsonObject o = new JsonObject();
			for (var m : q.attributeModifiers()) o.addProperty(m.attribute().unwrapKey().get().identifier().getPath(), m.modifier().amount());
			o.addProperty("floats", q.buoyant()); q.explosion().ifPresent(x -> { JsonArray b = new JsonArray(); b.add(x.power()); b.add(x.fuse()); o.add("boom", b); }); o.addProperty("hot", q.contactDamage().isPresent());
			JsonArray k = new JsonArray(); k.add(q.knockbackModifiers().horizontalPower()); k.add(q.knockbackModifiers().verticalPower()); o.add("kick", k);
			var v = q.soundSettings(); JsonArray n = new JsonArray(); n.add(v.hitSound().value().location().getPath()); n.add(v.pushSound().value().location().getPath()); n.add(v.pushSoundImpulseThreshold()); n.add(v.pushSoundCooldown()); o.add("sound", n);
			JsonArray l = new JsonArray(); q.items().forEach(i -> l.add(BuiltInRegistries.ITEM.getKey(i.value()).getPath())); o.add("items", l); cubes.add(h.key().identifier().getPath(), o); });
		root.add("cubes", cubes);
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
		JsonObject cut = new JsonObject(); // камнерез: предмет → что из него пилится, по порядку списка в окне (StonecutterMenu.setupRecipeList)
		for (Item item : BuiltInRegistries.ITEM) { ItemStack st = new ItemStack(item); if (st.isEmpty()) continue; JsonArray l = new JsonArray();
			for (var e : server.getRecipeManager().stonecutterRecipes().selectByInput(st).entries()) e.recipe().recipe().ifPresent(h -> { ItemStack r = h.value().assemble(new SingleRecipeInput(st)); JsonArray a = new JsonArray(); a.add(BuiltInRegistries.ITEM.getKey(r.getItem()).getPath()); a.add(r.getCount()); l.add(a); });
			if (!l.isEmpty()) cut.add(BuiltInRegistries.ITEM.getKey(item).getPath(), l); }
		root.add("cut", cut);
		// кузнечный стол: up — незерит [шаблоны, {что: во что}, чем]; trim — отделка [{шаблон: узор}, броня, {чем: материал}]; что вышло — от самой игры (SmithingRecipe.assemble)
		JsonObject smith = new JsonObject(); JsonArray ups = new JsonArray(); JsonObject pats = new JsonObject(), mats = new JsonObject(); JsonArray wear = new JsonArray();
		for (RecipeHolder<?> h : server.getRecipeManager().getRecipes()) { if (!(h.value() instanceof net.minecraft.world.item.crafting.SmithingRecipe r)) continue;
			var ts = r.templateIngredient().map(i -> i.items().map(q -> q.value()).toList()).orElse(java.util.List.of()); var bs = r.baseIngredient().items().map(q -> q.value()).toList(); var as = r.additionIngredient().map(i -> i.items().map(q -> q.value()).toList()).orElse(java.util.List.of());
			java.util.function.BiFunction<Item, Item, ItemStack> make = (b, m) -> r.assemble(new net.minecraft.world.item.crafting.SmithingRecipeInput(ts.isEmpty() ? ItemStack.EMPTY : new ItemStack(ts.get(0)), new ItemStack(b), as.isEmpty() ? ItemStack.EMPTY : new ItemStack(m)));
			var trim = make.apply(bs.get(0), as.isEmpty() ? null : as.get(0)).get(net.minecraft.core.component.DataComponents.TRIM);
			if (trim == null) { JsonArray u = new JsonArray(), t = new JsonArray(), w = new JsonArray(); JsonObject o = new JsonObject(); for (Item i : ts) t.add(BuiltInRegistries.ITEM.getKey(i).getPath()); for (Item i : as) w.add(BuiltInRegistries.ITEM.getKey(i).getPath());
				for (Item b : bs) o.addProperty(BuiltInRegistries.ITEM.getKey(b).getPath(), BuiltInRegistries.ITEM.getKey(make.apply(b, as.isEmpty() ? null : as.get(0)).getItem()).getPath()); u.add(t); u.add(o); u.add(w); ups.add(u); continue; }
			for (Item i : ts) pats.addProperty(BuiltInRegistries.ITEM.getKey(i).getPath(), trim.pattern().unwrapKey().orElseThrow().identifier().getPath());
			if (wear.isEmpty()) for (Item b : bs) wear.add(BuiltInRegistries.ITEM.getKey(b).getPath());
			for (Item i : as) { var t = make.apply(bs.get(0), i).get(net.minecraft.core.component.DataComponents.TRIM); if (t != null) mats.addProperty(BuiltInRegistries.ITEM.getKey(i).getPath(), t.material().unwrapKey().orElseThrow().identifier().getPath()); } }
		smith.add("up", ups); smith.add("pattern", pats); smith.add("wear", wear); smith.add("material", mats); root.add("smith", smith);
		// появление мобов: группа каждого вида (MobCategory) и блоки, на которых появиться можно не по общему правилу «верх сплошной, светит меньше 14» (isValidSpawn): [вид, {блок: можно ли}]
		JsonObject kin = new JsonObject(); for (var ty : BuiltInRegistries.ENTITY_TYPE) if (ty.getCategory() != net.minecraft.world.entity.MobCategory.MISC) kin.addProperty(BuiltInRegistries.ENTITY_TYPE.getKey(ty).getPath(), ty.getCategory().getSerializedName()); root.add("kin", kin);
		JsonObject soil = new JsonObject(); for (var ty : new net.minecraft.world.entity.EntityType<?>[] { net.minecraft.world.entity.EntityTypes.ZOMBIE, net.minecraft.world.entity.EntityTypes.OCELOT, net.minecraft.world.entity.EntityTypes.POLAR_BEAR, net.minecraft.world.entity.EntityTypes.BLAZE }) { JsonObject o = new JsonObject();
			for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) { boolean any = false, val = false; for (var st : b.getStateDefinition().getPossibleStates()) { boolean usual = st.isFaceSturdy(net.minecraft.world.level.EmptyBlockGetter.INSTANCE, BlockPos.ZERO, net.minecraft.core.Direction.UP) && st.getLightEmission() < 14, is = st.isValidSpawn(net.minecraft.world.level.EmptyBlockGetter.INSTANCE, BlockPos.ZERO, ty); if (is != usual) { any = true; val = is; } }
				if (any) o.addProperty(BuiltInRegistries.BLOCK.getKey(b).getPath(), val); } soil.add(BuiltInRegistries.ENTITY_TYPE.getKey(ty).getPath(), o); } root.add("soil", soil);
		root.add("loot", loot(server));
		root.add("trades", trades(server));
		root.addProperty("items", all); root.add("stack", stack); root.add("cook", cook); root.add("fuel", fuel); root.add("remainder", rem); root.add("bottomTake", bottom);
		Files.createDirectories(out.getParent());
		Files.writeString(out, new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create().toJson(root));
	}

	// рецепты верстака (Э6: автокрафтер) в порядке игры (RecipeMap.byType — первым подходит первый):
	// ing — списки предметов (ингредиент = любой из списка), list — [«shaped», ш, в, [ингредиент|-1…], результат, число, компоненты?]
	// или [«shapeless», [ингредиент…], результат, число, компоненты?]; особые (фейерверки, покраска, копия книги…) —
	// [«special», id, вид, { поля рецепта: ингредиент — номер, результат — [предмет, число], число от и до — [а, б] }]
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
			} else { e.add("special"); e.add(h.id().identifier().getPath()); e.add(BuiltInRegistries.RECIPE_SERIALIZER.getKey(r.getSerializer()).getPath()); e.add(fields(r, ing)); list.add(e); continue; }
			ItemStack res = r.assemble(CraftingInput.of(w, hgt, grid));
			e.add(BuiltInRegistries.ITEM.getKey(res.getItem()).getPath()); e.add(res.getCount());
			DataComponentPatch p = res.getComponentsPatch(); if (!p.isEmpty()) e.add(DataComponentPatch.CODEC.encodeStart(ops, p).getOrThrow());
			list.add(e);
		}
		out.add("ing", ings); out.add("list", list); out.add("book", book); return out;
	}
	/** поля особого рецепта, какими их объявил класс */
	static JsonObject fields(CraftingRecipe r, java.util.function.Function<Ingredient, Integer> ing) throws Exception {
		JsonObject o = new JsonObject();
		for (java.lang.reflect.Field f : r.getClass().getDeclaredFields()) {
			if (java.lang.reflect.Modifier.isStatic(f.getModifiers())) continue; f.setAccessible(true); Object v = f.get(r); String n = f.getName();
			if (v instanceof Ingredient i) o.addProperty(n, ing.apply(i));
			else if (v instanceof net.minecraft.world.item.ItemStackTemplate t) { JsonArray a = new JsonArray(); a.add(BuiltInRegistries.ITEM.getKey(t.item().value()).getPath()); a.add(t.count()); o.add(n, a); }
			else if (v instanceof net.minecraft.world.item.crafting.TransmuteResult t) { JsonArray a = new JsonArray(); a.add(t.item().map(h -> BuiltInRegistries.ITEM.getKey(h.value()).getPath()).orElse("")); a.add(t.count()); o.add(n, a); }
			else if (v instanceof net.minecraft.advancements.predicates.MinMaxBounds.Ints b) { JsonArray a = new JsonArray(); a.add(b.min().orElse(0)); a.add(b.max().orElse(99)); o.add(n, a); }
			else if (v instanceof Map<?, ?> m) { JsonObject x = new JsonObject(); for (var en : m.entrySet()) if (en.getValue() instanceof Ingredient i) x.addProperty(((net.minecraft.util.StringRepresentable) en.getKey()).getSerializedName(), ing.apply(i)); o.add(n, x); }
			else if (v instanceof Boolean b) o.addProperty(n, b);
		}
		return o;
	}
	// краски: dyes — предмет → [цвет ткани и кожи, цвет фейерверка]; craftCheck — сетки 3×3 и что вышло в игре: [[клетка|null ×9], результат|null, [остаток|null ×9]]
	static void special(MinecraftServer server, ServerLevel level, JsonObject root) {
		var ops = server.registryAccess().createSerializationContext(JsonOps.INSTANCE); JsonObject dyes = new JsonObject(); List<ItemStack> dye = new ArrayList<>();
		for (Item item : BuiltInRegistries.ITEM) { ItemStack s = new ItemStack(item); var c = s.get(DataComponents.DYE); if (c == null) continue; dye.add(s);
			JsonArray a = new JsonArray(); a.add(c.getTextureDiffuseColor() & 0xFFFFFF); a.add(c.getFireworkColor()); dyes.add(BuiltInRegistries.ITEM.getKey(item).getPath(), a); }
		root.add("dyes", dyes);
		var R = new java.util.Random(26); JsonArray out = new JsonArray();
		java.util.function.Function<String, ItemStack> it = id -> new ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.withDefaultNamespace(id)));
		java.util.function.Supplier<ItemStack> anyDye = () -> dye.get(R.nextInt(dye.size())).copy();
		java.util.function.BiConsumer<List<ItemStack>, Boolean> run = (l, mix) -> {
			List<ItemStack> g = new ArrayList<>(l); if (g.size() > 9) return; while (g.size() < 9) g.add(ItemStack.EMPTY); if (mix) java.util.Collections.shuffle(g, R);
			var pos = CraftingInput.ofPositioned(3, 3, g); var in = pos.input(); var rec = server.getRecipeManager().getRecipeFor(RecipeType.CRAFTING, in, level);
			java.util.function.Function<ItemStack, com.google.gson.JsonElement> js = s -> s.isEmpty() ? com.google.gson.JsonNull.INSTANCE : ItemStack.CODEC.encodeStart(ops, s).getOrThrow();
			JsonArray c = new JsonArray(), a = new JsonArray(), rest = new JsonArray(); g.forEach(s -> a.add(js.apply(s))); c.add(a);
			ItemStack res = rec.map(h -> h.value().assemble(in)).orElse(ItemStack.EMPTY); c.add(js.apply(res)); ItemStack[] left = new ItemStack[9]; java.util.Arrays.fill(left, ItemStack.EMPTY);
			if (!res.isEmpty()) { var rem = rec.get().value().getRemainingItems(in); for (int y = 0; y < in.height(); y++) for (int x = 0; x < in.width(); x++) left[pos.left() + x + (pos.top() + y) * 3] = rem.get(x + y * in.width()); }
			for (ItemStack s : left) rest.add(js.apply(s)); c.add(rest); out.add(c); };
		// кожа, конская и волчья броня: цвет смешивается, износ остаётся; две вещи — нельзя
		for (String id : new String[] { "leather_boots", "leather_helmet", "leather_chestplate", "leather_leggings", "leather_horse_armor", "wolf_armor" }) for (int i = 0; i < 8; i++) {
			ItemStack t = it.apply(id); if (i % 2 == 1) t.set(DataComponents.DYED_COLOR, new net.minecraft.world.item.component.DyedItemColor(R.nextInt(1 << 24))); if (i % 3 == 1 && t.isDamageableItem()) t.setDamageValue(7);
			List<ItemStack> l = new ArrayList<>(List.of(t)); for (int n = R.nextInt(7) + 1; n > 0; n--) l.add(anyDye.get()); if (i == 6) l.add(it.apply(id)); run.accept(l, true); }
		// фейерверки
		String[] extra = { "fire_charge", "feather", "gold_nugget", "creeper_head", "skeleton_skull", "glowstone_dust", "diamond", "gunpowder", "paper", "stone" };
		java.util.function.Supplier<ItemStack> star = () -> { ItemStack s = it.apply("firework_star"); if (R.nextInt(5) == 0) return s; var sh = net.minecraft.world.item.component.FireworkExplosion.Shape.values();
			s.set(DataComponents.FIREWORK_EXPLOSION, new net.minecraft.world.item.component.FireworkExplosion(sh[R.nextInt(sh.length)], IntList.of(R.nextInt(1 << 24)), R.nextBoolean() ? IntList.of() : IntList.of(5, 6), R.nextBoolean(), R.nextBoolean())); return s; };
		for (int i = 0; i < 80; i++) { List<ItemStack> l = new ArrayList<>(List.of(it.apply("gunpowder"))); for (int n = R.nextInt(4); n > 0; n--) l.add(anyDye.get()); for (int n = R.nextInt(3); n > 0; n--) l.add(it.apply(extra[R.nextInt(i < 60 ? 7 : extra.length)])); run.accept(l, true); }
		for (int i = 0; i < 20; i++) { List<ItemStack> l = new ArrayList<>(List.of(star.get())); for (int n = R.nextInt(4) + (i > 1 ? 1 : 0); n > 0; n--) l.add(anyDye.get()); if (i == 19) l.add(star.get()); run.accept(l, true); }
		for (int i = 0; i < 40; i++) { List<ItemStack> l = new ArrayList<>(List.of(it.apply("paper"))); for (int n = R.nextInt(5); n > 0; n--) l.add(it.apply("gunpowder")); for (int n = R.nextInt(4); n > 0; n--) l.add(star.get()); run.accept(l, true); }
		// флаги и щит
		var pats = server.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.BANNER_PATTERN).listElements().toList(); var colors = net.minecraft.world.item.DyeColor.values();
		java.util.function.BiFunction<ItemStack, Integer, ItemStack> pat = (s, n) -> { if (n == 0) return s; var b = new net.minecraft.world.level.block.entity.BannerPatternLayers.Builder(); for (int k = 0; k < n; k++) b.add(pats.get(R.nextInt(pats.size())), colors[R.nextInt(16)]); s.set(DataComponents.BANNER_PATTERNS, b.build()); return s; };
		for (String c : new String[] { "white", "red", "light_blue" }) for (int[] n : new int[][] { { 1, 0 }, { 6, 0 }, { 7, 0 }, { 0, 0 }, { 2, 3 } }) run.accept(List.of(pat.apply(it.apply(c + "_banner"), n[0]), pat.apply(it.apply(c + "_banner"), n[1])), true);
		run.accept(List.of(pat.apply(it.apply("white_banner"), 2), it.apply("red_banner")), true);
		for (int i = 0; i < 8; i++) { ItemStack s = it.apply("shield"); if (i % 2 == 1) s.setDamageValue(30); if (i == 6) pat.apply(s, 1); run.accept(List.of(s, pat.apply(it.apply(colors[R.nextInt(16)].getSerializedName() + "_banner"), i % 4)), true); }
		// шалкер и мешок: содержимое остаётся; в тот же цвет — нельзя
		for (int i = 0; i < 24; i++) { String kind = i % 3 == 2 ? "bundle" : "shulker_box"; ItemStack s = it.apply(i % 4 == 0 ? kind : colors[R.nextInt(16)].getSerializedName() + "_" + kind);
			if (i % 2 == 1 && i % 3 != 2) s.set(DataComponents.CONTAINER, net.minecraft.world.item.component.ItemContainerContents.fromItems(List.of(it.apply("stone"), ItemStack.EMPTY, it.apply("diamond_sword"))));
			run.accept(List.of(s, anyDye.get()), true); if (i == 1) run.accept(List.of(s, anyDye.get(), anyDye.get()), true); }
		run.accept(List.of(it.apply("red_shulker_box"), it.apply("red_dye")), true);
		// книги, карты, горшок, стрелы с зельем
		for (int gen = 0; gen < 3; gen++) for (int n = 0; n < 9; n += gen == 0 ? 1 : 4) { ItemStack b = it.apply("written_book");
			b.set(DataComponents.WRITTEN_BOOK_CONTENT, new net.minecraft.world.item.component.WrittenBookContent(net.minecraft.server.network.Filterable.passThrough("MF"), "MFoors", gen, List.of(net.minecraft.server.network.Filterable.passThrough(net.minecraft.network.chat.Component.literal("a"))), true));
			List<ItemStack> l = new ArrayList<>(List.of(b)); for (int k = 0; k < n; k++) l.add(it.apply("writable_book")); run.accept(l, true); }
		for (int n = 0; n < 9; n++) { ItemStack m = it.apply("filled_map"); m.set(DataComponents.MAP_ID, new net.minecraft.world.level.saveddata.maps.MapId(5)); List<ItemStack> l = new ArrayList<>(List.of(m)); for (int k = 0; k < n; k++) l.add(it.apply("map")); run.accept(l, true); }
		String[] sherd = { "brick", "angler_pottery_sherd", "heart_pottery_sherd", "skull_pottery_sherd", "stone" };
		for (int i = 0; i < 10; i++) { List<ItemStack> l = new ArrayList<>(); for (int k = 0; k < 9; k++) l.add(k % 2 == 1 ? it.apply(sherd[R.nextInt(i < 8 ? 4 : 5)]) : ItemStack.EMPTY); run.accept(l, false); }
		var pot = BuiltInRegistries.POTION.listElements().toList();
		for (int i = 0; i < 6; i++) { List<ItemStack> l = new ArrayList<>(); for (int k = 0; k < 9; k++) l.add(k != 4 ? it.apply("arrow") : net.minecraft.world.item.alchemy.PotionContents.createItemStack(i == 5 ? net.minecraft.world.item.Items.POTION : net.minecraft.world.item.Items.LINGERING_POTION, pot.get(R.nextInt(pot.size())))); run.accept(l, false); }
		root.add("craftCheck", out); benches(server, level, root, it, js0(ops));
	}
	static java.util.function.Function<ItemStack, com.google.gson.JsonElement> js0(com.mojang.serialization.DynamicOps<com.google.gson.JsonElement> ops) { return s -> s.isEmpty() ? com.google.gson.JsonNull.INSTANCE : ItemStack.CODEC.encodeStart(ops, s).getOrThrow(); }
	// окна точила и ткацкого станка. loom: free — узоры без предмета, items — предмет → его узоры (по порядку); grindCheck: [вещь|null, вещь|null, результат|null, опыт до деления]; loomCheck: [флаг, краска, предмет узора|null, какой узор нажали, результат|null, какой выбран потом]
	static void benches(MinecraftServer server, ServerLevel level, JsonObject root, java.util.function.Function<String, ItemStack> it, java.util.function.Function<ItemStack, com.google.gson.JsonElement> js) {
		var reg = server.registryAccess(); var pats = reg.lookupOrThrow(net.minecraft.core.registries.Registries.BANNER_PATTERN); var ench = reg.lookupOrThrow(net.minecraft.core.registries.Registries.ENCHANTMENT); var R = new java.util.Random(27); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level);
		java.util.function.Function<Iterable<net.minecraft.core.Holder<net.minecraft.world.level.block.entity.BannerPattern>>, JsonArray> ids = l -> { JsonArray a = new JsonArray(); for (var h : l) a.add(h.unwrapKey().get().identifier().getPath()); return a; };
		JsonObject loom = new JsonObject(), items = new JsonObject(); List<String> pi = new ArrayList<>(); loom.add("free", ids.apply(pats.getOrThrow(net.minecraft.tags.BannerPatternTags.NO_ITEM_REQUIRED)));
		for (Item item : BuiltInRegistries.ITEM) { ItemStack s = new ItemStack(item); var h = s.get(DataComponents.PROVIDES_BANNER_PATTERNS); if (h == null || !s.is(ItemTags.LOOM_PATTERNS)) continue; String id = BuiltInRegistries.ITEM.getKey(item).getPath(); items.add(id, ids.apply(h)); pi.add(id); }
		loom.add("items", items); root.add("loom", loom);
		var access = net.minecraft.world.inventory.ContainerLevelAccess.NULL; var colors = net.minecraft.world.item.DyeColor.values(); JsonArray lc = new JsonArray(), gc = new JsonArray();
		for (int i = 0; i < 60; i++) { var m = new net.minecraft.world.inventory.LoomMenu(0, pl.getInventory(), access); ItemStack b = it.apply(colors[R.nextInt(16)].getSerializedName() + "_banner"), d = it.apply(colors[R.nextInt(16)].getSerializedName() + "_dye"), p = i % 3 == 2 ? it.apply(pi.get(R.nextInt(pi.size()))) : ItemStack.EMPTY; b.setCount(1 + R.nextInt(3));
			int n = i % 8; if (n > 0) { var all = pats.listElements().toList(); var bl = new net.minecraft.world.level.block.entity.BannerPatternLayers.Builder(); for (int k = 0; k < n; k++) bl.add(all.get(R.nextInt(all.size())), colors[R.nextInt(16)]); b.set(DataComponents.BANNER_PATTERNS, bl.build()); }
			JsonArray r = new JsonArray(); r.add(js.apply(b)); r.add(js.apply(d)); r.add(js.apply(p)); int pick = R.nextInt(34); r.add(pick); m.getSlot(0).set(b.copy()); m.getSlot(1).set(d.copy()); m.clickMenuButton(pl, pick); if (!p.isEmpty()) m.getSlot(2).set(p.copy()); r.add(js.apply(m.getSlot(3).getItem())); r.add(m.getSelectedBannerPatternIndex()); lc.add(r); }
		root.add("loomCheck", lc);
		var all = ench.listElements().toList(); String[] what = { "iron_sword", "iron_pickaxe", "diamond_chestplate", "bow", "enchanted_book", "book", "stick", "elytra" };
		for (int i = 0; i < 160; i++) { ItemStack[] two = new ItemStack[2]; String id = what[R.nextInt(what.length)]; for (int k = 0; k < 2; k++) { if (R.nextInt(5) == 0) { two[k] = ItemStack.EMPTY; continue; }
				ItemStack s = two[k] = it.apply(k == 1 && R.nextInt(6) == 0 ? what[R.nextInt(what.length)] : id); if (s.isDamageableItem()) s.setDamageValue(R.nextInt(s.getMaxDamage())); int n = R.nextInt(4); if (s.is(net.minecraft.world.item.Items.STICK) && n == 0) s.set(DataComponents.REPAIR_COST, 3);
				for (; n > 0; n--) { var h = R.nextInt(3) == 0 ? ench.getOrThrow(R.nextBoolean() ? net.minecraft.world.item.enchantment.Enchantments.VANISHING_CURSE : net.minecraft.world.item.enchantment.Enchantments.BINDING_CURSE) : all.get(R.nextInt(all.size())); s.enchant(h, 1 + R.nextInt(h.value().getMaxLevel())); }
				if (R.nextInt(4) == 0) s.set(DataComponents.REPAIR_COST, 7); if (R.nextInt(6) == 0) s.set(DataComponents.CUSTOM_NAME, net.minecraft.network.chat.Component.literal("MF")); }
			if (i % 10 == 9 && !two[0].isEmpty()) two[1] = two[0].copy(); // одинаковые
			var m = new net.minecraft.world.inventory.GrindstoneMenu(0, pl.getInventory(), access); m.getSlot(0).set(two[0].copy()); m.getSlot(1).set(two[1].copy()); int xp = 0; for (ItemStack s : two) for (var e : net.minecraft.world.item.enchantment.EnchantmentHelper.getEnchantmentsForCrafting(s).entrySet()) if (!e.getKey().is(net.minecraft.tags.EnchantmentTags.CURSE)) xp += e.getKey().value().getMinCost(e.getIntValue());
			JsonArray r = new JsonArray(); r.add(js.apply(two[0])); r.add(js.apply(two[1])); r.add(js.apply(m.getSlot(2).getItem())); r.add(xp); gc.add(r); }
		root.add("grindCheck", gc); anvil(level, root, it, js);
	}
	// окно наковальни. anvil: cost — чара → цена за уровень (getAnvilCost), on — чара → на что ложится (supportedItems), mend — вещь → чем чинится (REPAIRABLE);
	// anvilCheck: [вещь|null, добавка|null, имя|null, творческий, уровней у игрока, результат|null, цена, можно ли взять, что осталось от добавки, уровней потом]
	static void anvil(ServerLevel level, JsonObject root, java.util.function.Function<String, ItemStack> it, java.util.function.Function<ItemStack, com.google.gson.JsonElement> js) {
		var ench = level.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.ENCHANTMENT); JsonObject out = new JsonObject(), cost = new JsonObject(), on = new JsonObject(), mend = new JsonObject(); java.util.function.Function<Item, String> id = i -> BuiltInRegistries.ITEM.getKey(i).getPath();
		ench.listElements().forEach(h -> { String k = h.key().identifier().getPath(); cost.addProperty(k, h.value().getAnvilCost()); JsonArray l = new JsonArray(); for (Item i : BuiltInRegistries.ITEM) if (h.value().canEnchant(new ItemStack(i))) l.add(id.apply(i)); on.add(k, l); });
		for (Item i : BuiltInRegistries.ITEM) { var r = new ItemStack(i).get(DataComponents.REPAIRABLE); if (r == null) continue; JsonArray l = new JsonArray(); for (var h : r.items()) l.add(id.apply(h.value())); mend.add(id.apply(i), l); }
		out.add("cost", cost); out.add("on", on); out.add("mend", mend); root.add("anvil", out);
		var R = new java.util.Random(28); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); boolean was = pl.getAbilities().instabuild; int lvl = pl.experienceLevel; var all = ench.listElements().toList(); JsonArray ac = new JsonArray();
		String[] what = { "iron_sword", "diamond_pickaxe", "leather_boots", "netherite_chestplate", "bow", "enchanted_book", "stick", "elytra", "trident", "shield", "mace", "stone", "turtle_helmet", "book" }, names = { "MF", "", "  ", "Iron Sword", "Stick", "\u00a7cMF", "Пик" };
		for (int i = 0; i < 400; i++) { ItemStack[] two = new ItemStack[2]; String a = what[R.nextInt(what.length)]; for (int k = 0; k < 2; k++) { if (R.nextInt(k == 0 ? 25 : 6) == 0) { two[k] = ItemStack.EMPTY; continue; }
				ItemStack s = it.apply(a); if (k == 1) { var r = two[0].get(DataComponents.REPAIRABLE); int w = R.nextInt(10); if (w < 3 && r != null && r.items().size() > 0) s = new ItemStack(r.items().get(R.nextInt(r.items().size())), 1 + R.nextInt(6)); else if (w < 7) s = it.apply("enchanted_book"); else if (w == 7) s = it.apply(what[R.nextInt(what.length)]); }
				two[k] = s; if (s.isDamageableItem()) s.setDamageValue(R.nextInt(4) == 0 ? 0 : R.nextInt(s.getMaxDamage())); if (s.getMaxStackSize() > 1 && s.getCount() == 1 && R.nextInt(3) == 0) s.setCount(1 + R.nextInt(5)); boolean book = s.is(net.minecraft.world.item.Items.ENCHANTED_BOOK); final ItemStack t = two[0];
				for (int n = book ? 1 + R.nextInt(3) : R.nextInt(3); n > 0 && (book || k == 0 || s.isDamageableItem()); n--) { var fit = all.stream().filter(h -> t.isEmpty() || h.value().canEnchant(t)).toList(); var h = fit.isEmpty() || R.nextInt(4) == 0 ? all.get(R.nextInt(all.size())) : fit.get(R.nextInt(fit.size())); s.enchant(h, 1 + R.nextInt(h.value().getMaxLevel())); }
				if (R.nextInt(3) == 0) s.set(DataComponents.REPAIR_COST, (1 << R.nextInt(7)) - 1); if (R.nextInt(6) == 0) s.set(DataComponents.CUSTOM_NAME, net.minecraft.network.chat.Component.literal("MF")); }
			String name = R.nextInt(2) == 0 ? null : names[R.nextInt(names.length)]; boolean free = i % 5 == 0; pl.getAbilities().instabuild = free; pl.experienceLevel = R.nextInt(45);
			var m = new net.minecraft.world.inventory.AnvilMenu(0, pl.getInventory(), net.minecraft.world.inventory.ContainerLevelAccess.NULL); JsonArray r = new JsonArray(); r.add(js.apply(two[0])); r.add(js.apply(two[1])); if (name == null) r.add(com.google.gson.JsonNull.INSTANCE); else r.add(name); r.add(free); r.add(pl.experienceLevel);
			m.getSlot(0).set(two[0].copy()); m.getSlot(1).set(two[1].copy()); if (name != null) m.setItemName(name); ItemStack res = m.getSlot(2).getItem().copy(); boolean may = !res.isEmpty() && m.getSlot(2).mayPickup(pl); r.add(js.apply(res)); r.add(m.getCost()); r.add(may); if (may) m.getSlot(2).onTake(pl, res); r.add(js.apply(m.getSlot(1).getItem())); r.add(pl.experienceLevel); ac.add(r); }
		pl.getAbilities().instabuild = was; pl.experienceLevel = lvl; root.add("anvilCheck", ac); table(level, root, it, js);
	}
	// стол зачарования. table: able — вещь → зачаровываемость (ENCHANTABLE), on — чара → на что ложится за столом (isPrimaryItem), list — чары стола по порядку, pass — через какие блоки полка достаёт;
	// tableCheck: [вещь, полки [[dx,dy,dz]…], что стоит между [[dx,dy,dz,блок]…], зерно, творческий, уровней, лазурита, цены ×3, подсказки ×3 [чара, уровень]|null, какую нажали, вышло ли, вещь потом, лазурита потом, уровней потом]
	static void table(ServerLevel level, JsonObject root, java.util.function.Function<String, ItemStack> it, java.util.function.Function<ItemStack, com.google.gson.JsonElement> js) {
		var ench = level.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.ENCHANTMENT); JsonObject out = new JsonObject(), able = new JsonObject(), on = new JsonObject(); JsonArray list = new JsonArray(), pass = new JsonArray(), tc = new JsonArray(); List<String> what = new ArrayList<>();
		for (Item i : BuiltInRegistries.ITEM) { var e = new ItemStack(i).get(DataComponents.ENCHANTABLE); if (e != null) { String id = BuiltInRegistries.ITEM.getKey(i).getPath(); able.addProperty(id, e.value()); what.add(id); } }
		for (var h : ench.getOrThrow(net.minecraft.tags.EnchantmentTags.IN_ENCHANTING_TABLE)) { String k = h.unwrapKey().get().identifier().getPath(); list.add(k); JsonArray l = new JsonArray(); for (String id : what) if (h.value().isPrimaryItem(it.apply(id))) l.add(id); on.add(k, l); }
		for (var h : BuiltInRegistries.BLOCK.getOrThrow(net.minecraft.tags.BlockTags.ENCHANTMENT_POWER_TRANSMITTER)) pass.add(h.unwrapKey().get().identifier().getPath());
		out.add("able", able); out.add("on", on); out.add("list", list); out.add("pass", pass); root.add("table", out);
		var R = new java.util.Random(29); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); boolean was = pl.getAbilities().instabuild; int lvl = pl.experienceLevel; var holders = ench.asHolderIdMap(); var at = new net.minecraft.core.BlockPos(8, 250, 8); level.getChunk(at); var air = net.minecraft.world.level.block.Blocks.AIR.defaultBlockState(); int quiet = 2 | 16;
		var offs = net.minecraft.world.level.block.EnchantingTableBlock.BOOKSHELF_OFFSETS; String[] mid = { "stone", "torch", "snow", "short_grass", "water", "white_carpet" }; var access = net.minecraft.world.inventory.ContainerLevelAccess.create(level, at); java.lang.reflect.Field seed;
		try { seed = net.minecraft.world.entity.player.Player.class.getDeclaredField("enchantmentSeed"); seed.setAccessible(true); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
		level.setBlock(at, net.minecraft.world.level.block.Blocks.ENCHANTING_TABLE.defaultBlockState(), quiet);
		for (int i = 0; i < 400; i++) { ItemStack s = it.apply(i % 5 == 0 ? "book" : what.get(R.nextInt(what.size()))); if (i % 40 == 7) s = it.apply("stick"); if (i % 40 == 9) s.enchant(ench.getOrThrow(net.minecraft.world.item.enchantment.Enchantments.UNBREAKING), 1); if (i % 7 == 3 && s.isDamageableItem()) s.setDamageValue(3);
			JsonArray shelves = new JsonArray(), between = new JsonArray(); List<net.minecraft.core.BlockPos> put = new ArrayList<>(); int n = i % 3 == 0 ? 32 : R.nextInt(22);
			var free = new ArrayList<>(offs); java.util.Collections.shuffle(free, R); for (int k = 0; k < Math.min(n, free.size()); k++) { var o = free.get(k); var p = at.offset(o); level.setBlock(p, net.minecraft.world.level.block.Blocks.BOOKSHELF.defaultBlockState(), quiet); put.add(p); JsonArray a = new JsonArray(); a.add(o.getX()); a.add(o.getY()); a.add(o.getZ()); shelves.add(a); }
			for (int k = R.nextInt(6); k > 0; k--) { int x = R.nextInt(3) - 1, y = R.nextInt(2), z = R.nextInt(3) - 1; if (x == 0 && z == 0) continue; var p = at.offset(x, y, z); if (put.contains(p)) continue; String b = mid[R.nextInt(mid.length)]; level.setBlock(p, BuiltInRegistries.BLOCK.getValue(net.minecraft.resources.Identifier.withDefaultNamespace(b)).defaultBlockState(), quiet); put.add(p); JsonArray a = new JsonArray(); a.add(x); a.add(y); a.add(z); a.add(b); between.add(a); }
			int zerno = R.nextInt(), lapis = R.nextInt(5), pick = R.nextInt(3); boolean free0 = i % 6 == 0; pl.getAbilities().instabuild = free0; pl.experienceLevel = R.nextInt(40); try { seed.setInt(pl, zerno); } catch (IllegalAccessException e) { throw new RuntimeException(e); }
			var m = new net.minecraft.world.inventory.EnchantmentMenu(0, pl.getInventory(), access); JsonArray r = new JsonArray(); r.add(js.apply(s)); r.add(shelves); r.add(between); r.add(zerno); r.add(free0); r.add(pl.experienceLevel); r.add(lapis);
			if (lapis > 0) m.getSlot(1).set(new ItemStack(net.minecraft.world.item.Items.LAPIS_LAZULI, lapis)); m.getSlot(0).set(s.copy()); JsonArray costs = new JsonArray(), clues = new JsonArray();
			for (int k = 0; k < 3; k++) { costs.add(m.costs[k]); if (m.enchantClue[k] < 0) clues.add(com.google.gson.JsonNull.INSTANCE); else { JsonArray c = new JsonArray(); c.add(holders.byId(m.enchantClue[k]).unwrapKey().get().identifier().getPath()); c.add(m.levelClue[k]); clues.add(c); } }
			r.add(costs); r.add(clues); r.add(pick); r.add(m.clickMenuButton(pl, pick)); r.add(js.apply(m.getSlot(0).getItem())); r.add(m.getSlot(1).getItem().getCount()); r.add(pl.experienceLevel); tc.add(r); for (var p : put) level.setBlock(p, air, quiet); }
		level.setBlock(at, air, quiet); pl.getAbilities().instabuild = was; pl.experienceLevel = lvl; root.add("tableCheck", tc); charms(level, root, it);
	}
	// чары в деле. charms: smite, bane — каких мобов сильнее бьют Небесная кара и Бич членистоногих; iceMelts — над чем сломанный лёд становится водой; damage — вид урона → теги, важные броне и чарам;
	// wearCheck: [вещь, уровень Прочности, износ, зерно, сколько осталось износа]; wardCheck: [чары надетого ×4 (ботинки…шлем)|null, вид урона, урон, очков защиты, сколько прошло];
	// strikeCheck: [чары оружия, моб, урон, урон с чарами]; effCheck: [предмет, уровень Эффективности, блок, прогресс за тик]; digCheck: [блок, предмет, чары, зерно, [[что, сколько]…]]
	static void charms(ServerLevel level, JsonObject root, java.util.function.Function<String, ItemStack> it) {
		var ench = level.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.ENCHANTMENT); var R = new java.util.Random(30); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var MH = net.minecraft.world.entity.EquipmentSlot.MAINHAND;
		java.util.function.BiConsumer<ItemStack, JsonObject> put = (s, o) -> { for (var e : o.entrySet()) s.enchant(ench.getOrThrow(net.minecraft.resources.ResourceKey.create(net.minecraft.core.registries.Registries.ENCHANTMENT, net.minecraft.resources.Identifier.withDefaultNamespace(e.getKey()))), e.getValue().getAsInt()); };
		java.util.function.BiFunction<String, Integer, JsonObject> one = (k, v) -> { JsonObject o = new JsonObject(); if (v > 0) o.addProperty(k, v); return o; };
		JsonObject out = new JsonObject(), dmg = new JsonObject(); JsonArray smite = new JsonArray(), bane = new JsonArray(), ice = new JsonArray();
		for (var t : BuiltInRegistries.ENTITY_TYPE) { String id = BuiltInRegistries.ENTITY_TYPE.getKey(t).getPath(); var h = BuiltInRegistries.ENTITY_TYPE.wrapAsHolder(t); if (h.is(net.minecraft.tags.EntityTypeTags.SENSITIVE_TO_SMITE)) smite.add(id); if (h.is(net.minecraft.tags.EntityTypeTags.SENSITIVE_TO_BANE_OF_ARTHROPODS)) bane.add(id); }
		for (Block b : BuiltInRegistries.BLOCK) if (b.defaultBlockState().is(net.minecraft.tags.BlockTags.ICE_MELTS_WHEN_DESTROYED_ABOVE)) ice.add(BuiltInRegistries.BLOCK.getKey(b).getPath());
		var tags = new java.util.LinkedHashMap<String, net.minecraft.tags.TagKey<net.minecraft.world.damagesource.DamageType>>(); tags.put("fire", net.minecraft.tags.DamageTypeTags.IS_FIRE); tags.put("fall", net.minecraft.tags.DamageTypeTags.IS_FALL); tags.put("blast", net.minecraft.tags.DamageTypeTags.IS_EXPLOSION); tags.put("shot", net.minecraft.tags.DamageTypeTags.IS_PROJECTILE);
		tags.put("sure", net.minecraft.tags.DamageTypeTags.BYPASSES_INVULNERABILITY); tags.put("noCharm", net.minecraft.tags.DamageTypeTags.BYPASSES_ENCHANTMENTS); tags.put("noEffect", net.minecraft.tags.DamageTypeTags.BYPASSES_EFFECTS);
		var kinds = level.registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.DAMAGE_TYPE).listElements().toList();
		for (var h : kinds) { JsonArray l = new JsonArray(); for (var t : tags.entrySet()) if (h.is(t.getValue())) l.add(t.getKey()); if (l.size() > 0) dmg.add(h.key().identifier().getPath(), l); }
		out.add("smite", smite); out.add("bane", bane); out.add("iceMelts", ice); out.add("damage", dmg); root.add("charms", out);
		JsonArray wc = new JsonArray(); String[] worn = { "iron_pickaxe", "bow", "shield", "elytra", "leather_boots", "diamond_chestplate", "turtle_helmet", "shears" };
		for (int i = 0; i < 240; i++) { String id = worn[i % worn.length]; int lv = R.nextInt(4), n = new int[] { 1, 1, 2, 3, 7, 40 }[R.nextInt(6)], seed = R.nextInt(1000000); ItemStack s = it.apply(id); put.accept(s, one.apply("unbreaking", lv)); level.getRandom().setSeed(seed);
			JsonArray a = new JsonArray(); a.add(id); a.add(lv); a.add(n); a.add(seed); a.add(net.minecraft.world.item.enchantment.EnchantmentHelper.processDurabilityChange(level, s, n)); wc.add(a); }
		root.add("wearCheck", wc);
		JsonArray pc = new JsonArray(); String[] wear = { "iron_boots", "iron_leggings", "iron_chestplate", "iron_helmet" }, guard = { "protection", "fire_protection", "blast_protection", "projectile_protection" }; net.minecraft.world.entity.EquipmentSlot[] slots = { net.minecraft.world.entity.EquipmentSlot.FEET, net.minecraft.world.entity.EquipmentSlot.LEGS, net.minecraft.world.entity.EquipmentSlot.CHEST, net.minecraft.world.entity.EquipmentSlot.HEAD };
		for (int i = 0; i < 300; i++) { JsonArray a = new JsonArray(), set = new JsonArray(); for (int k = 0; k < 4; k++) { if (R.nextInt(5) == 0) { pl.setItemSlot(slots[k], ItemStack.EMPTY); set.add(com.google.gson.JsonNull.INSTANCE); continue; } JsonObject o = one.apply(guard[R.nextInt(4)], R.nextInt(5)); if (k == 0 && R.nextInt(2) == 0) o.addProperty("feather_falling", 1 + R.nextInt(4)); ItemStack s = it.apply(wear[k]); put.accept(s, o); pl.setItemSlot(slots[k], s); set.add(o); }
			var h = kinds.get(i % kinds.size()); var src = new net.minecraft.world.damagesource.DamageSource(h); float d = new float[] { .5F, 1, 3, 6.5F, 12, 40 }[R.nextInt(6)], pts = net.minecraft.world.item.enchantment.EnchantmentHelper.getDamageProtection(level, pl, src);
			a.add(set); a.add(h.key().identifier().getPath()); a.add(d); a.add(pts); a.add(net.minecraft.world.damagesource.CombatRules.getDamageAfterMagicAbsorb(d, pts)); pc.add(a); }
		for (var s : slots) pl.setItemSlot(s, ItemStack.EMPTY); root.add("wardCheck", pc);
		JsonArray sc = new JsonArray(); String[] blade = { "sharpness", "smite", "bane_of_arthropods" };
		for (var t : BuiltInRegistries.ENTITY_TYPE) { var e = t.create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND); if (!(e instanceof net.minecraft.world.entity.Mob)) continue; for (String b : blade) { JsonObject o = one.apply(b, 1 + R.nextInt(5)); ItemStack s = it.apply("diamond_sword"); put.accept(s, o); float d = 1 + R.nextInt(9);
				JsonArray a = new JsonArray(); a.add(o); a.add(BuiltInRegistries.ENTITY_TYPE.getKey(t).getPath()); a.add(d); a.add(net.minecraft.world.item.enchantment.EnchantmentHelper.modifyDamage(level, s, e, level.damageSources().playerAttack(pl), d)); sc.add(a); } e.discard(); }
		root.add("strikeCheck", sc);
		JsonArray ec = new JsonArray(); String[] tool = { "diamond_pickaxe", "wooden_pickaxe", "iron_shovel", "netherite_axe", "shears", "stick" }, on = { "stone", "dirt", "obsidian", "oak_log", "white_wool", "glass", "iron_ore", "cobweb" }; pl.setOnGround(true);
		for (String id : tool) for (int lv = 0; lv <= 5; lv++) { ItemStack s = it.apply(id); put.accept(s, one.apply("efficiency", lv)); pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, s); var at = new ArrayList<Runnable>();
			net.minecraft.world.item.enchantment.EnchantmentHelper.forEachModifier(s, MH, (attr, mod) -> { var a = pl.getAttribute(attr); a.addTransientModifier(mod); at.add(() -> a.removeModifier(mod.id())); });
			for (String bl : on) { JsonArray a = new JsonArray(); a.add(id); a.add(lv); a.add(bl); a.add(BuiltInRegistries.BLOCK.getValue(net.minecraft.resources.Identifier.withDefaultNamespace(bl)).defaultBlockState().getDestroyProgress(pl, level, BlockPos.ZERO)); ec.add(a); } at.forEach(Runnable::run); }
		pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, ItemStack.EMPTY); root.add("effCheck", ec);
		JsonArray dc = new JsonArray(); var ops = level.registryAccess().createSerializationContext(JsonOps.INSTANCE); var where = new BlockPos(8, 250, 8); level.getChunk(where);
		for (Block b : BuiltInRegistries.BLOCK) { var key = b.getLootTable(); if (key.isEmpty()) continue; var table = level.getServer().reloadableRegistries().getLootTable(key.get()); String js = net.minecraft.world.level.storage.loot.LootTable.DIRECT_CODEC.encodeStart(ops, table).getOrThrow().toString(); if (!js.contains("silk_touch") && !js.contains("fortune")) continue;
			var states = b.getStateDefinition().getPossibleStates(); for (int i = 0; i < 6; i++) { JsonObject o = i == 0 ? one.apply("silk_touch", 1) : one.apply("fortune", i % 4); String id = i == 5 ? "shears" : i == 4 ? "diamond_axe" : "diamond_pickaxe"; ItemStack s = it.apply(id); put.accept(s, o); var st = i == 0 ? b.defaultBlockState() : states.get(i % 2 == 0 ? states.size() - 1 : R.nextInt(states.size())); long seed = 1 + R.nextInt(1000000);
				var params = new net.minecraft.world.level.storage.loot.LootParams.Builder(level).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.ORIGIN, net.minecraft.world.phys.Vec3.atCenterOf(where)).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.BLOCK_STATE, st).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.TOOL, s).withOptionalParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.THIS_ENTITY, pl).create(net.minecraft.world.level.storage.loot.parameters.LootContextParamSets.BLOCK);
				JsonArray got = new JsonArray(); for (ItemStack g : table.getRandomItems(params, seed)) { JsonArray n = new JsonArray(); n.add(BuiltInRegistries.ITEM.getKey(g.getItem()).getPath()); n.add(g.getCount()); got.add(n); }
				JsonArray a = new JsonArray(); a.add(net.minecraft.commands.arguments.blocks.BlockStateParser.serialize(st)); a.add(id); a.add(o); a.add(seed); a.add(got); dc.add(a); } }
		root.add("digCheck", dc); weapons(level, root, it, put); CharmsDump.run(level, root, it, put); level.getRandom().setSeed(System.nanoTime());
	}
	private static Object call(Class<?> c, String name, Object on, Class<?>[] types, Object... args) { try { var m = c.getDeclaredMethod(name, types); m.setAccessible(true); return m.invoke(on, args); } catch (ReflectiveOperationException e) { throw new RuntimeException(e); } }
	// чары оружия. entityLoot: моб → таблица добычи, если в ней есть «Добыча»; mobLoot: [моб, уровень Добычи, {вещь: [всего за 400 раз, больше всего за раз, сколько раз была]}];
	// swingCheck: [предмет, чары, бегом ли, поворот, урона, vx, vy, vz, тиков горит] — удар по корове (здоровья 100, стоит в двух блоках); sweepCheck: [уровень Разящего клинка, доля];
	// shotCheck: [чары лука, скорость ×3, урона, vx, vy, vz, горит корова, горит стрела]; mendCheck: [[вещь, износ, Починка ли]|null ×6 (рука, вторая рука, ботинки…шлем), опыта, зерно, износ потом ×6, опыта осталось];
	// thornCheck: [уровень, зерно мира, зерно коровы, урона корове, износ нагрудника]
	static void weapons(ServerLevel level, JsonObject root, java.util.function.Function<String, ItemStack> it, java.util.function.BiConsumer<ItemStack, JsonObject> put) {
		var R = new java.util.Random(31); var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var ops = level.registryAccess().createSerializationContext(JsonOps.INSTANCE); var MH = net.minecraft.world.entity.EquipmentSlot.MAINHAND; var hand = net.minecraft.world.InteractionHand.MAIN_HAND;
		JsonObject loot = new JsonObject(); JsonArray ml = new JsonArray();
		for (var t : BuiltInRegistries.ENTITY_TYPE) { var e = t.create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND); if (!(e instanceof net.minecraft.world.entity.Mob mob) || mob.getLootTable().isEmpty()) continue; String id = BuiltInRegistries.ENTITY_TYPE.getKey(t).getPath(); mob.setPos(8.5, 250, 10.5);
			var table = level.getServer().reloadableRegistries().getLootTable(mob.getLootTable().get()); var js = net.minecraft.world.level.storage.loot.LootTable.DIRECT_CODEC.encodeStart(ops, table).getOrThrow(); if (js.toString().contains("looting")) loot.add(id, js);
			for (int lv = 0; lv <= 3; lv += 3) { ItemStack s = it.apply("diamond_sword"); JsonObject o = new JsonObject(); if (lv > 0) o.addProperty("looting", lv); put.accept(s, o); pl.setItemInHand(hand, s); var by = level.damageSources().playerAttack(pl); var sum = new java.util.TreeMap<String, int[]>();
				for (int i = 1; i <= 400; i++) { var params = new net.minecraft.world.level.storage.loot.LootParams.Builder(level).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.THIS_ENTITY, mob).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.ORIGIN, mob.position()).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.DAMAGE_SOURCE, by).withOptionalParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.ATTACKING_ENTITY, pl).withOptionalParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.DIRECT_ATTACKING_ENTITY, pl).withParameter(net.minecraft.world.level.storage.loot.parameters.LootContextParams.LAST_DAMAGE_PLAYER, pl).create(net.minecraft.world.level.storage.loot.parameters.LootContextParamSets.ENTITY);
					var one = new java.util.HashMap<String, Integer>(); for (ItemStack g : table.getRandomItems(params, (long) i * 7919)) if (!g.isEmpty()) one.merge(BuiltInRegistries.ITEM.getKey(g.getItem()).getPath(), g.getCount(), Integer::sum);
					one.forEach((k, v) -> { int[] q = sum.computeIfAbsent(k, z -> new int[3]); q[0] += v; q[1] = Math.max(q[1], v); q[2]++; }); }
				JsonObject got = new JsonObject(); sum.forEach((k, q) -> { JsonArray a = new JsonArray(); for (int v : q) a.add(v); got.add(k, a); }); JsonArray a = new JsonArray(); a.add(id); a.add(lv); a.add(got); ml.add(a); } e.discard(); }
		root.add("entityLoot", loot); root.add("mobLoot", ml);
		java.util.function.Supplier<net.minecraft.world.entity.animal.cow.Cow> cow = () -> { var c = net.minecraft.world.entity.EntityTypes.COW.create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND); c.getAttribute(net.minecraft.world.entity.ai.attributes.Attributes.MAX_HEALTH).setBaseValue(100); c.setHealth(100); c.setPos(8.5, 250, 10.5); c.setOnGround(true); c.setDeltaMovement(net.minecraft.world.phys.Vec3.ZERO); return c; };
		java.util.function.BiConsumer<JsonArray, net.minecraft.world.entity.LivingEntity> state = (a, c) -> { var v = c.getDeltaMovement(); a.add(100 - c.getHealth()); a.add(v.x); a.add(v.y); a.add(v.z); a.add(c.getRemainingFireTicks()); };
		JsonArray sc = new JsonArray(), wc = new JsonArray(); String[] arms = { "iron_sword", "diamond_sword", "iron_axe", "mace" }, ch = { "sharpness", "knockback", "fire_aspect", "sweeping_edge" }; int[] top = { 5, 2, 2, 3 }; pl.setPos(8.5, 250, 8.5); boolean was = pl.getAbilities().instabuild; pl.getAbilities().instabuild = false;
		for (int i = 0; i < 120; i++) { String id = arms[R.nextInt(arms.length)]; JsonObject o = new JsonObject(); for (int k = 0; k < 4; k++) if ((k < 3 || id.endsWith("sword")) && R.nextInt(2) == 0) o.addProperty(ch[k], 1 + R.nextInt(top[k])); ItemStack s = it.apply(id); put.accept(s, o); pl.setItemInHand(hand, s); var undo = new ArrayList<Runnable>();
			s.forEachModifier(MH, (attr, mod) -> { var a = pl.getAttribute(attr); if (a == null || a.hasModifier(mod.id())) return; a.addTransientModifier(mod); undo.add(() -> a.removeModifier(mod.id())); });
			boolean run = R.nextInt(3) == 0; float yaw = R.nextInt(360) - 180; pl.setYRot(yaw); pl.setOnGround(true); pl.fallDistance = 0; pl.setSprinting(run); pl.setDeltaMovement(net.minecraft.world.phys.Vec3.ZERO); try { java.lang.reflect.Field f = null; for (Class<?> c = pl.getClass(); f == null; c = c.getSuperclass()) try { f = c.getDeclaredField("attackStrengthTicker"); } catch (NoSuchFieldException e) { } f.setAccessible(true); f.setInt(pl, 1000); } catch (IllegalAccessException e) { throw new RuntimeException(e); }
			var c = cow.get(); double ratio = pl.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.SWEEPING_DAMAGE_RATIO); pl.attack(c); JsonArray a = new JsonArray(); a.add(id); a.add(o); a.add(run); a.add(yaw); state.accept(a, c); sc.add(a); if (o.has("sweeping_edge")) { JsonArray w = new JsonArray(); w.add(o.get("sweeping_edge").getAsInt()); w.add(ratio); wc.add(w); } undo.forEach(Runnable::run); c.discard(); }
		pl.setSprinting(false); pl.setItemInHand(hand, ItemStack.EMPTY); root.add("swingCheck", sc); root.add("sweepCheck", wc);
		JsonArray ac = new JsonArray(); String[] bc = { "power", "punch", "flame" }; int[] bt = { 5, 2, 1 };
		for (int i = 0; i < 80; i++) { JsonObject o = new JsonObject(); for (int k = 0; k < 3; k++) if (R.nextInt(2) == 0) o.addProperty(bc[k], 1 + R.nextInt(bt[k])); ItemStack bow = it.apply("bow"); put.accept(bow, o); var arrow = new net.minecraft.world.entity.projectile.arrow.Arrow(level, pl, it.apply("arrow"), bow); double[] v = { R.nextDouble() * 4 - 2, R.nextDouble() - .5, R.nextDouble() * 4 - 2 }; arrow.setPos(8.5, 250.7, 10); arrow.setDeltaMovement(v[0], v[1], v[2]);
			net.minecraft.world.item.enchantment.EnchantmentHelper.onProjectileSpawned(level, bow, arrow, z -> { }); int lit = arrow.getRemainingFireTicks(); var c = cow.get(); call(net.minecraft.world.entity.projectile.arrow.AbstractArrow.class, "onHitEntity", arrow, new Class<?>[] { net.minecraft.world.phys.EntityHitResult.class }, new net.minecraft.world.phys.EntityHitResult(c));
			JsonArray a = new JsonArray(), va = new JsonArray(); for (double q : v) va.add(q); a.add(o); a.add(va); state.accept(a, c); a.add(lit); ac.add(a); c.discard(); arrow.discard(); }
		root.add("shotCheck", ac);
		JsonArray mc = new JsonArray(); String[] wear = { "iron_sword", "shield", "iron_boots", "iron_leggings", "iron_chestplate", "iron_helmet" }; var slots = java.util.Arrays.copyOf(net.minecraft.world.entity.EquipmentSlot.values(), 6);
		for (int i = 0; i < 120; i++) { JsonArray a = new JsonArray(), set = new JsonArray(), then = new JsonArray(); for (int k = 0; k < 6; k++) { if (R.nextInt(3) == 0) { pl.setItemSlot(slots[k], ItemStack.EMPTY); set.add(com.google.gson.JsonNull.INSTANCE); continue; } ItemStack s = it.apply(wear[k]); int d = R.nextInt(4) == 0 ? 0 : 1 + R.nextInt(40); boolean m = R.nextInt(3) > 0; if (m) { JsonObject o = new JsonObject(); o.addProperty("mending", 1); put.accept(s, o); } s.setDamageValue(d); pl.setItemSlot(slots[k], s); JsonArray q = new JsonArray(); q.add(wear[k]); q.add(d); q.add(m); set.add(q); }
			int n = 1 + R.nextInt(60), seed = R.nextInt(1000000); pl.getRandom().setSeed(seed); var orb = new net.minecraft.world.entity.ExperienceOrb(level, 8.5, 250, 8.5, n); pl.getRandom().setSeed(seed); int left = (Integer) call(net.minecraft.world.entity.ExperienceOrb.class, "repairPlayerItems", orb, new Class<?>[] { net.minecraft.server.level.ServerPlayer.class, int.class }, pl, n);
			for (var sl : slots) then.add(pl.getItemBySlot(sl).getDamageValue()); a.add(set); a.add(n); a.add(seed); a.add(then); a.add(left); mc.add(a); }
		for (var sl : slots) pl.setItemSlot(sl, ItemStack.EMPTY); root.add("mendCheck", mc);
		JsonArray tc = new JsonArray();
		for (int i = 0; i < 90; i++) { int lv = 1 + i % 3, s1 = R.nextInt(1000000), s2 = R.nextInt(1000000); ItemStack s = it.apply("iron_chestplate"); JsonObject o = new JsonObject(); o.addProperty("thorns", lv); put.accept(s, o); pl.setItemSlot(net.minecraft.world.entity.EquipmentSlot.CHEST, s); var c = cow.get(); level.getRandom().setSeed(s1); c.getRandom().setSeed(s2);
			net.minecraft.world.item.enchantment.EnchantmentHelper.doPostAttackEffects(level, pl, level.damageSources().mobAttack(c)); JsonArray a = new JsonArray(); a.add(lv); a.add(s1); a.add(s2); a.add(100 - c.getHealth()); a.add(s.getDamageValue()); tc.add(a); c.discard(); }
		pl.setItemSlot(net.minecraft.world.entity.EquipmentSlot.CHEST, ItemStack.EMPTY); pl.getAbilities().instabuild = was; root.add("thornCheck", tc);
	}
	// вещи с прочностью и броня (5в, шаг 4). gear: предмет → { d — прочность, t — износ за сломанный блок, s — куда надевается, a — вид на игроке,
	// ar, to — броня и твёрдость, h — изнашивается от ударов, w — надевается из руки, f — урон огнём не портит,
	// dm, sp — прибавка к урону и скорости удара, wt — износ за удар, nc — в творческом не ломает блоки }
	// damageTags: урон мимо брони и огненный; armorCheck: [урон, броня, твёрдость, сколько пройдёт]; repairCheck: [предмет, износ 1, износ 2, износ починенного]
	// еда и опыт (5г). food: предмет → [сытость, насыщение, можно ли сытому, тиков, пить ли, что остаётся]; oreXp: блок → [от, до];
	// foodCheck: [сытость, насыщение, истощение, прибавка за тик, сложность] → каждые 20 тиков [сытость, насыщение, истощение] (FoodData.tick, 600 тиков); xpCheck: [сколько дали, уровень, доля] подряд
	static void food(MinecraftServer server, ServerLevel level, JsonObject root) {
		JsonObject food = new JsonObject();
		for (Item item : BuiltInRegistries.ITEM) { ItemStack st = new ItemStack(item); var f = st.get(DataComponents.FOOD); var c = st.get(DataComponents.CONSUMABLE); if (f == null || c == null) continue;
			JsonArray a = new JsonArray(); a.add(f.nutrition()); a.add(f.saturation()); a.add(f.canAlwaysEat() ? 1 : 0); a.add(c.consumeTicks()); a.add(c.animation() == net.minecraft.world.item.ItemUseAnimation.DRINK ? 1 : 0);
			var r = st.get(DataComponents.USE_REMAINDER); if (r != null) a.add(BuiltInRegistries.ITEM.getKey(r.convertInto().create().getItem()).getPath()); food.add(BuiltInRegistries.ITEM.getKey(item).getPath(), a); }
		root.add("food", food);
		JsonObject ore = new JsonObject();
		for (Block b : BuiltInRegistries.BLOCK) if (b instanceof net.minecraft.world.level.block.DropExperienceBlock) { var x = (net.minecraft.util.valueproviders.IntProvider) ScenesDump.field(net.minecraft.world.level.block.DropExperienceBlock.class, "xpRange", b);
			var rnd = net.minecraft.util.RandomSource.create(1); int lo = Integer.MAX_VALUE, hi = 0; for (int i = 0; i < 2000; i++) { int v = x.sample(rnd); lo = Math.min(lo, v); hi = Math.max(hi, v); } if (hi > 0) { JsonArray a = new JsonArray(); a.add(lo); a.add(hi); ore.add(BuiltInRegistries.BLOCK.getKey(b).getPath(), a); } }
		root.add("oreXp", ore);
		var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); JsonArray fc = new JsonArray(); var was = level.getDifficulty();
		for (var diff : new net.minecraft.world.Difficulty[] { net.minecraft.world.Difficulty.PEACEFUL, net.minecraft.world.Difficulty.NORMAL }) { server.setDifficulty(diff, true);
			for (float[] s : new float[][] { { 20, 5, 0, .1F }, { 20, 20, 0, 0 }, { 19, 2, 3.9F, .05F }, { 18, 0, 0, .2F }, { 7, 1, 0, .3F }, { 1, 0, 3.5F, .1F } }) {
				var f = new net.minecraft.world.food.FoodData(); f.setFoodLevel((int) s[0]); f.setSaturation(s[1]); f.addExhaustion(s[2]); JsonArray run = new JsonArray(), head = new JsonArray(); for (float v : s) head.add(v); head.add(diff == net.minecraft.world.Difficulty.PEACEFUL ? 0 : 2); run.add(head);
				for (int t = 1; t <= 600; t++) { pl.setHealth(10); f.addExhaustion(s[3]); f.tick(pl); if (t % 20 == 0) { JsonArray a = new JsonArray(); a.add(f.getFoodLevel()); a.add(f.getSaturationLevel()); a.add((Float) ScenesDump.field(net.minecraft.world.food.FoodData.class, "exhaustionLevel", f)); a.add(pl.getHealth()); run.add(a); } }
				fc.add(run); } }
		pl.setHealth(20); server.setDifficulty(was, true); root.add("foodCheck", fc);
		JsonArray xc = new JsonArray(); pl.experienceLevel = 0; pl.experienceProgress = 0; pl.totalExperience = 0;
		for (int n : new int[] { 1, 3, 3, 7, 17, 37, 73, 149, 307, 5, 617, 1237, 2477, 11 }) { pl.giveExperiencePoints(n); JsonArray a = new JsonArray(); a.add(n); a.add(pl.experienceLevel); a.add(pl.experienceProgress); xc.add(a); }
		pl.experienceLevel = 0; pl.experienceProgress = 0; root.add("xpCheck", xc);
	}
	// эффекты: good — полезные; attrs: [[эффект, усилитель]…], скорость, скорость удара, урон, безопасная высота, прыжок, прогресс ломания (алмазная кирка × камень), сколько пройдёт от урона 7.3;
	// stack: добавки [тик, тиков, усилитель] одного эффекта → [осталось, усилитель] каждый тик; beats: эффект → [усилитель, на каких тиках из 1…100 действует]; heal: [усилитель, здоровье каждые 10 тиков]
	static void effects(ServerLevel level, JsonObject root) {
		var pl = net.fabricmc.fabric.api.entity.FakePlayer.get(level); var L = net.minecraft.world.entity.LivingEntity.class; JsonObject out = new JsonObject(); pl.setOnGround(true);
		java.util.function.Function<String, net.minecraft.core.Holder<net.minecraft.world.effect.MobEffect>> fx = id -> BuiltInRegistries.MOB_EFFECT.get(net.minecraft.resources.Identifier.parse("minecraft:" + id)).orElseThrow();
		JsonArray good = new JsonArray(); BuiltInRegistries.MOB_EFFECT.listElements().forEach(h -> { if (h.value().isBeneficial()) good.add(h.key().identifier().getPath()); }); out.add("good", good);
		try {
			var jump = L.getDeclaredMethod("getJumpPower"); jump.setAccessible(true); var soak = L.getDeclaredMethod("getDamageAfterMagicAbsorb", net.minecraft.world.damagesource.DamageSource.class, float.class); soak.setAccessible(true); var tick = L.getDeclaredMethod("tickEffects"); tick.setAccessible(true);
			JsonArray attrs = new JsonArray(); List<Object[][]> sets = new ArrayList<>(); sets.add(new Object[][] {});
			for (String id : new String[] { "speed", "slowness", "haste", "mining_fatigue", "strength", "weakness", "jump_boost", "resistance" }) for (int a : new int[] { 0, 1, 2, 4 }) sets.add(new Object[][] { { id, a } });
			sets.add(new Object[][] { { "speed", 1 }, { "slowness", 0 } }); sets.add(new Object[][] { { "haste", 1 }, { "mining_fatigue", 2 } }); sets.add(new Object[][] { { "strength", 0 }, { "weakness", 1 } }); sets.add(new Object[][] { { "strength", 1 }, { "weakness", 0 } });
			for (Object[][] set : sets) { pl.removeAllEffects(); JsonArray names = new JsonArray(); for (Object[] e : set) { pl.addEffect(new net.minecraft.world.effect.MobEffectInstance(fx.apply((String) e[0]), 100, (int) e[1])); JsonArray n = new JsonArray(); n.add((String) e[0]); n.add((int) e[1]); names.add(n); }
				pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, new ItemStack(net.minecraft.world.item.Items.DIAMOND_PICKAXE)); float dig = net.minecraft.world.level.block.Blocks.STONE.defaultBlockState().getDestroyProgress(pl, level, BlockPos.ZERO); pl.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, ItemStack.EMPTY);
				JsonArray a = new JsonArray(); a.add(names); for (var at : List.of(net.minecraft.world.entity.ai.attributes.Attributes.MOVEMENT_SPEED, net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_SPEED, net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_DAMAGE, net.minecraft.world.entity.ai.attributes.Attributes.SAFE_FALL_DISTANCE)) a.add(pl.getAttributeValue(at));
				a.add((Float) jump.invoke(pl)); a.add(dig); a.add((Float) soak.invoke(pl, level.damageSources().generic(), 7.3F)); attrs.add(a); }
			out.add("attrs", attrs);
			JsonArray stack = new JsonArray();
			for (int[][] adds : new int[][][] { { { 0, 30, 0 }, { 5, 10, 0 }, { 10, 40, 0 } }, { { 0, 60, 0 }, { 5, 10, 1 } }, { { 0, 20, 1 }, { 3, 50, 0 }, { 6, 30, 0 }, { 8, 70, 0 } }, { { 0, 80, 0 }, { 5, 40, 1 }, { 10, 15, 2 }, { 12, 90, 0 } }, { { 0, 10, 0 }, { 2, 30, 3 } } }) {
				pl.removeAllEffects(); JsonArray log = new JsonArray(), in = new JsonArray(); var h = fx.apply("speed");
				for (int t = 0; t < 110; t++) { for (int[] d : adds) if (d[0] == t) { pl.addEffect(new net.minecraft.world.effect.MobEffectInstance(h, d[1], d[2])); JsonArray n = new JsonArray(); for (int v : d) n.add(v); in.add(n); }
					tick.invoke(pl); var e = pl.getEffect(h); JsonArray n = new JsonArray(); if (e != null) { n.add(e.getDuration()); n.add(e.getAmplifier()); } log.add(n); }
				JsonArray one = new JsonArray(); one.add(in); one.add(log); stack.add(one); }
			out.add("stack", stack);
			JsonObject beats = new JsonObject(); for (String id : new String[] { "poison", "wither", "regeneration" }) { JsonArray l = new JsonArray(); for (int a : new int[] { 0, 1, 2, 5 }) { JsonArray n = new JsonArray(), on = new JsonArray(); for (int t = 1; t <= 100; t++) if (fx.apply(id).value().shouldApplyEffectTickThisTick(t, a)) on.add(t); n.add(a); n.add(on); l.add(n); } beats.add(id, l); } out.add("beats", beats);
			JsonArray heal = new JsonArray(); for (int a : new int[] { 0, 1, 3 }) { pl.removeAllEffects(); pl.setHealth(4); pl.addEffect(new net.minecraft.world.effect.MobEffectInstance(fx.apply("regeneration"), 200, a)); JsonArray n = new JsonArray(); n.add(a); for (int t = 1; t <= 200; t++) { tick.invoke(pl); if (t % 10 == 0) n.add(pl.getHealth()); } heal.add(n); } out.add("heal", heal);
			// gold: свинья со здоровьем 10: [тик, что, сколько…] — удар или эффект; дальше каждый тик [здоровье, поглощение, есть ли эффект, предел здоровья]
			var pigType = (net.minecraft.world.entity.EntityType<?>) BuiltInRegistries.ENTITY_TYPE.getValue(net.minecraft.resources.Identifier.parse("minecraft:pig")); var ouch = L.getDeclaredMethod("actuallyHurt", ServerLevel.class, net.minecraft.world.damagesource.DamageSource.class, float.class); ouch.setAccessible(true); JsonArray gold = new JsonArray();
			for (Object[][] acts : new Object[][][] { { { 0, "absorption", 40, 0 }, { 5, "hurt", 1.5F }, { 10, "hurt", 3F } }, { { 0, "absorption", 20, 3 }, { 5, "hurt", 5F } }, { { 0, "absorption", 40, 0 }, { 4, "absorption", 10, 1 }, { 6, "hurt", 1F } }, { { 0, "absorption", 30, 1 }, { 3, "hurt", 6F }, { 5, "absorption", 40, 1 } }, { { 0, "health_boost", 20, 1 }, { 1, "regeneration", 30, 5 } }, { { 0, "health_boost", 30, 0 }, { 2, "resistance", 20, 1 }, { 3, "absorption", 30, 0 }, { 6, "hurt", 8F } } }) {
				var pig = (net.minecraft.world.entity.LivingEntity) pigType.create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND); pig.setPos(0.5, 200, 0.5); pig.setHealth(8); JsonArray in = new JsonArray(), log = new JsonArray();
				for (int t = 0; t < 45; t++) { for (Object[] a : acts) if ((int) a[0] == t) { JsonArray n = new JsonArray(); for (Object v : a) if (v instanceof String s) n.add(s); else n.add((Number) v); in.add(n); if (a[1].equals("hurt")) ouch.invoke(pig, level, level.damageSources().generic(), (float) a[2]); else pig.addEffect(new net.minecraft.world.effect.MobEffectInstance(fx.apply((String) a[1]), (int) a[2], (int) a[3])); }
					tick.invoke(pig); JsonArray n = new JsonArray(); n.add(pig.getHealth()); n.add(pig.getAbsorptionAmount()); n.add(pig.hasEffect(fx.apply("absorption")) ? 1 : 0); n.add(pig.getMaxHealth()); log.add(n); }
				JsonArray one = new JsonArray(); one.add(in); one.add(log); gold.add(one); } out.add("gold", gold);
			// drift: скорость по вертикали в пустом воздухе за 40 тиков, начиная с 0.3: левитация и медленное падение
			JsonArray drift = new JsonArray(); for (Object[] e : new Object[][] { { "speed", 0 }, { "levitation", 0 }, { "levitation", 2 }, { "slow_falling", 0 } }) { var pig = (net.minecraft.world.entity.LivingEntity) pigType.create(level, net.minecraft.world.entity.EntitySpawnReason.COMMAND); pig.setPos(0.5, 250, 0.5); pig.setDeltaMovement(0, .3, 0); pig.addEffect(new net.minecraft.world.effect.MobEffectInstance(fx.apply((String) e[0]), 1000, (int) e[1]));
				JsonArray n = new JsonArray(); n.add((String) e[0]); n.add((int) e[1]); for (int t = 0; t < 40; t++) { pig.travel(net.minecraft.world.phys.Vec3.ZERO); n.add(pig.getDeltaMovement().y); } drift.add(n); } out.add("drift", drift);
		} catch (ReflectiveOperationException e) { throw new RuntimeException(e); }
		pl.removeAllEffects(); pl.setHealth(20); root.add("effectCheck", out);
		// eats: предмет → [[вероятность, [эффект, тиков, усилитель]…]…]; potions: зелье → [имя, [эффект, тиков, усилитель]…]; effectColors: эффект → цвет; totem — что даёт тотем
		java.util.function.Function<net.minecraft.world.effect.MobEffectInstance, JsonArray> one = e -> { JsonArray n = new JsonArray(); n.add(e.getEffect().unwrapKey().orElseThrow().identifier().getPath()); n.add(e.getDuration()); n.add(e.getAmplifier()); return n; };
		java.util.function.Function<List<? extends net.minecraft.world.item.consume_effects.ConsumeEffect>, JsonArray> give = l -> { JsonArray r = new JsonArray(); for (var c : l) if (c instanceof net.minecraft.world.item.consume_effects.ApplyStatusEffectsConsumeEffect ap) { JsonArray n = new JsonArray(); n.add(ap.probability()); for (var e : ap.effects()) n.add(one.apply(e)); r.add(n); } return r; };
		JsonObject eats = new JsonObject(); for (Item item : BuiltInRegistries.ITEM) { var c = new ItemStack(item).get(DataComponents.CONSUMABLE); if (c == null) continue; JsonArray r = give.apply(c.onConsumeEffects()); if (r.size() > 0) eats.add(BuiltInRegistries.ITEM.getKey(item).getPath(), r); } root.add("eats", eats);
		JsonObject potions = new JsonObject(); BuiltInRegistries.POTION.listElements().forEach(h -> { JsonArray n = new JsonArray(); n.add(h.value().name()); for (var e : h.value().getEffects()) n.add(one.apply(e)); potions.add(h.key().identifier().getPath(), n); }); root.add("potions", potions);
		JsonObject colors = new JsonObject(); BuiltInRegistries.MOB_EFFECT.listElements().forEach(h -> colors.addProperty(h.key().identifier().getPath(), h.value().getColor())); root.add("effectColors", colors);
		root.add("totem", give.apply(new ItemStack(net.minecraft.world.item.Items.TOTEM_OF_UNDYING).get(DataComponents.DEATH_PROTECTION).deathEffects()));
	}
	static void gear(MinecraftServer server, ServerLevel level, JsonObject root) {
		JsonObject gear = new JsonObject();
		for (Item item : BuiltInRegistries.ITEM) {
			ItemStack st = new ItemStack(item); JsonObject o = new JsonObject(); var eq = st.get(DataComponents.EQUIPPABLE); var tool = st.get(DataComponents.TOOL);
			if (st.isDamageableItem()) { o.addProperty("d", st.getMaxDamage()); if (tool != null && tool.damagePerBlock() > 0) o.addProperty("t", tool.damagePerBlock()); if (!st.canBeHurtBy(level.damageSources().inFire())) o.addProperty("f", 1); }
			if (eq != null) { o.addProperty("s", eq.slot().getName()); eq.assetId().ifPresent(k -> o.addProperty("a", k.identifier().getPath())); if (eq.damageOnHurt()) o.addProperty("h", 1); if (eq.swappable()) o.addProperty("w", 1);
				double[] v = new double[2];
				st.forEachModifier(eq.slot(), (attr, mod) -> { if (attr.is(net.minecraft.world.entity.ai.attributes.Attributes.ARMOR)) v[0] += mod.amount(); if (attr.is(net.minecraft.world.entity.ai.attributes.Attributes.ARMOR_TOUGHNESS)) v[1] += mod.amount(); });
				if (v[0] != 0) o.addProperty("ar", v[0]); if (v[1] != 0) o.addProperty("to", v[1]); }
			double[] hit = new double[2]; st.forEachModifier(net.minecraft.world.entity.EquipmentSlot.MAINHAND, (attr, mod) -> { if (attr.is(net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_DAMAGE)) hit[0] += mod.amount(); if (attr.is(net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_SPEED)) hit[1] += mod.amount(); });
			if (hit[0] != 0) o.addProperty("dm", hit[0]); if (hit[1] != 0) o.addProperty("sp", hit[1]); if (tool != null && !tool.canDestroyBlocksInCreative()) o.addProperty("nc", 1);
			var weapon = st.get(DataComponents.WEAPON); if (weapon != null) o.addProperty("wt", weapon.itemDamagePerAttack());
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
	// торговля жителей. sets: «профессия/уровень» → { amount — сколько сделок, dup — можно ли повторять, list — сделки по порядку }; list: сделка → как в данных игры (VillagerTrade.CODEC);
	// enchants: чара → { w — вес, max — уровней, lo, hi — цена [от, за уровень], items — на что ложится (из товаров), not — с чем не бывает }; enchantable: товар → зачаровываемость; tags: списки по порядку
	static JsonObject trades(MinecraftServer server) {
		JsonObject out = new JsonObject(), sets = new JsonObject(), list = new JsonObject(), enchants = new JsonObject(), able = new JsonObject(), tags = new JsonObject();
		var reg = server.registryAccess(); var ops = reg.createSerializationContext(JsonOps.INSTANCE); java.util.Set<String> goods = new java.util.TreeSet<>();
		var keys = new java.util.LinkedHashMap<String, ResourceKey<net.minecraft.world.item.trading.TradeSet>>(); for (var job : BuiltInRegistries.VILLAGER_PROFESSION) for (int lvl = 1; lvl <= 5; lvl++) if (job.getTrades(lvl) != null) keys.put(BuiltInRegistries.VILLAGER_PROFESSION.getKey(job).getPath() + "/" + lvl, job.getTrades(lvl));
		for (var key : List.of(net.minecraft.world.item.trading.TradeSets.WANDERING_TRADER_BUYING,net.minecraft.world.item.trading.TradeSets.WANDERING_TRADER_UNCOMMON,net.minecraft.world.item.trading.TradeSets.WANDERING_TRADER_COMMON)) keys.put(key.identifier().getPath(), key); // странствующий торговец
		for (var en : keys.entrySet()) { var key = en.getValue();
			var set = reg.lookupOrThrow(net.minecraft.core.registries.Registries.TRADE_SET).getOptional(key).orElse(null); if (set == null) continue; JsonObject o = new JsonObject(); JsonArray l = new JsonArray();
			o.add("amount", net.minecraft.world.level.storage.loot.providers.number.ints.ContextIntProviders.CODEC.encodeStart(ops, set.amount()).getOrThrow()); o.addProperty("dup", set.allowDuplicates());
			for (var h : set.trades()) { String id = h.unwrapKey().get().identifier().getPath(); l.add(id); if (list.has(id)) continue; JsonObject j = net.minecraft.world.item.trading.VillagerTrade.CODEC.encodeStart(ops, h.value()).getOrThrow().getAsJsonObject(); list.add(id, j);
				var g = j.get("gives"); goods.add((g.isJsonObject() ? g.getAsJsonObject().get("id") : g).getAsString()); }
			o.add("list", l); sets.add(en.getKey(), o); }
		for (String m : "leather copper golden chainmail iron diamond".split(" ")) for (String s : "helmet chestplate leggings boots".split(" ")) goods.add("minecraft:" + m + "_" + s); goods.addAll(List.of("minecraft:iron_sword", "minecraft:iron_spear", "minecraft:iron_shovel", "minecraft:golden_sword", "minecraft:golden_spear", "minecraft:golden_axe", "minecraft:stone_sword", "minecraft:bow", "minecraft:crossbow")); // с чем появляются мобы
		List<ItemStack> stacks = new ArrayList<>(); for (String id : goods) { ItemStack s = new ItemStack(BuiltInRegistries.ITEM.getValue(net.minecraft.resources.Identifier.parse(id))); stacks.add(s); var e = s.get(DataComponents.ENCHANTABLE); if (e != null) able.addProperty(BuiltInRegistries.ITEM.getKey(s.getItem()).getPath(), e.value()); }
		var ench = reg.lookupOrThrow(net.minecraft.core.registries.Registries.ENCHANTMENT);
		ench.listElements().forEach(h -> { var e = h.value(); JsonObject o = new JsonObject(); o.addProperty("w", e.getWeight()); o.addProperty("max", e.getMaxLevel());
			JsonArray lo = new JsonArray(), hi = new JsonArray(), items = new JsonArray(), not = new JsonArray(); lo.add(e.getMinCost(1)); lo.add(e.getMinCost(2) - e.getMinCost(1)); hi.add(e.getMaxCost(1)); hi.add(e.getMaxCost(2) - e.getMaxCost(1)); o.add("lo", lo); o.add("hi", hi);
			for (ItemStack s : stacks) if (able.has(BuiltInRegistries.ITEM.getKey(s.getItem()).getPath()) && e.isPrimaryItem(s)) items.add(BuiltInRegistries.ITEM.getKey(s.getItem()).getPath()); o.add("items", items);
			for (var x : e.exclusiveSet()) not.add(x.unwrapKey().get().identifier().getPath()); o.add("not", not); enchants.add(h.key().identifier().getPath(), o); });
		for (var t : List.of(net.minecraft.tags.EnchantmentTags.TRADEABLE, net.minecraft.tags.EnchantmentTags.ON_TRADED_EQUIPMENT, net.minecraft.tags.EnchantmentTags.DOUBLE_TRADE_PRICE, net.minecraft.tags.EnchantmentTags.ON_MOB_SPAWN_EQUIPMENT, net.minecraft.tags.EnchantmentTags.CURSE)) { JsonArray l = new JsonArray(); for (var h : ench.getOrThrow(t)) l.add(h.unwrapKey().get().identifier().getPath()); tags.add("enchantment/" + t.location().getPath(), l); }
		{ JsonArray l = new JsonArray(); for (var h : BuiltInRegistries.POTION.getOrThrow(net.minecraft.tags.PotionTags.TRADEABLE)) l.add(h.unwrapKey().get().identifier().getPath()); tags.add("potion/tradeable", l); }
		out.add("sets", sets); out.add("list", list); out.add("enchants", enchants); out.add("enchantable", able); out.add("tags", tags); return out;
	}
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
