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
import java.util.Optional;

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
		root.addProperty("items", all); root.add("stack", stack); root.add("cook", cook); root.add("fuel", fuel); root.add("remainder", rem); root.add("bottomTake", bottom);
		Files.createDirectories(out.getParent());
		Files.writeString(out, new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create().toJson(root));
	}
}
