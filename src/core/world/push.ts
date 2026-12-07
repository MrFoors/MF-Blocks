// Как блоки ведут себя под поршнем — из кода игры 26.3 (Blocks: pushReaction, strength(-1), классы с BlockEntity).
// Собрано скриптом по Blocks.java; цветные и медные наборы (ColorCollection, WeatheringCopperCollection) — правилами по имени ниже.
const set = (s: string) => new Set(s.split(/\s+/));
/** PushReaction.POPPED — ломается, когда толкают (растения, факелы, вода, кнопки…) */
const POPPED = set(`acacia_button acacia_door acacia_leaves acacia_pressure_plate acacia_sapling allium amethyst_cluster attached_melon_stem attached_pumpkin_stem azalea
azalea_leaves azure_bluet bamboo bamboo_button bamboo_door bamboo_pressure_plate bamboo_sapling beetroots bell big_dripleaf big_dripleaf_stem
birch_button birch_door birch_leaves birch_pressure_plate birch_sapling blue_orchid brain_coral brain_coral_fan brain_coral_wall_fan brown_mushroom
bubble_column bubble_coral bubble_coral_fan bubble_coral_wall_fan budding_amethyst bush cactus cactus_flower cake candle candle_cake carrots
carved_pumpkin cave_vines cave_vines_plant cherry_button cherry_door cherry_leaves cherry_pressure_plate cherry_sapling chorus_flower chorus_plant
closed_eyeblossom cobweb cocoa comparator copper_torch copper_wall_torch cornflower creeper_head creeper_wall_head crimson_button crimson_door
crimson_fungus crimson_pressure_plate crimson_roots dandelion dark_oak_button dark_oak_door dark_oak_leaves dark_oak_pressure_plate dark_oak_sapling
dead_bush decorated_pot dragon_egg dragon_head dragon_wall_head fern fire fire_coral fire_coral_fan fire_coral_wall_fan firefly_bush flower_pot
flowering_azalea flowering_azalea_leaves frogspawn glow_lichen golden_dandelion hanging_roots heavy_weighted_pressure_plate horn_coral horn_coral_fan
horn_coral_wall_fan iron_door jack_o_lantern jungle_button jungle_door jungle_leaves jungle_pressure_plate jungle_sapling kelp kelp_plant ladder
lantern large_amethyst_bud large_fern lava leaf_litter lever light_weighted_pressure_plate lilac lily_of_the_valley lily_pad mangrove_button
mangrove_door mangrove_leaves mangrove_pressure_plate mangrove_propagule medium_amethyst_bud melon melon_stem moss_block moss_carpet nether_sprouts
nether_wart oak_button oak_door oak_leaves oak_pressure_plate oak_sapling open_eyeblossom orange_poplar_leaves orange_tulip oxeye_daisy
pale_hanging_moss pale_moss_block pale_moss_carpet pale_oak_button pale_oak_door pale_oak_leaves pale_oak_pressure_plate pale_oak_sapling peony
piglin_head piglin_wall_head pink_petals pink_tulip pitcher_crop pitcher_plant player_head player_wall_head pointed_dripstone
polished_blackstone_button polished_blackstone_pressure_plate poplar_button poplar_door poplar_pressure_plate poplar_sapling poppy potatoes
potted_acacia_sapling potted_allium potted_azalea_bush potted_azure_bluet potted_bamboo potted_birch_sapling potted_blue_orchid potted_brown_mushroom
potted_cactus potted_cherry_sapling potted_closed_eyeblossom potted_cornflower potted_crimson_fungus potted_crimson_roots potted_dandelion
potted_dark_oak_sapling potted_dead_bush potted_fern potted_flowering_azalea_bush potted_golden_dandelion potted_jungle_sapling
potted_lily_of_the_valley potted_mangrove_propagule potted_oak_sapling potted_open_eyeblossom potted_orange_tulip potted_oxeye_daisy
potted_pale_oak_sapling potted_pink_tulip potted_poplar_sapling potted_poppy potted_red_mushroom potted_red_tulip potted_spruce_sapling
potted_torchflower potted_warped_fungus potted_warped_roots potted_white_tulip potted_wither_rose pumpkin pumpkin_stem red_mushroom red_poplar_leaves
red_shrub red_tulip redstone_torch redstone_wall_torch redstone_wire repeater resin_clump rose_bush scaffolding sculk_vein sea_pickle seagrass
shelf_mushroom short_dry_grass short_grass shulker_box skeleton_skull skeleton_wall_skull small_amethyst_bud small_dripleaf snow soul_fire
soul_lantern soul_torch soul_wall_torch spore_blossom spruce_button spruce_door spruce_leaves spruce_pressure_plate spruce_sapling stone_button
stone_pressure_plate straw_bed structure_void sugar_cane sulfur_spike sunflower suspicious_gravel suspicious_sand sweet_berry_bush tall_dry_grass
tall_grass tall_seagrass torch torchflower torchflower_crop tripwire tripwire_hook tube_coral tube_coral_fan tube_coral_wall_fan turtle_egg
twisting_vines twisting_vines_plant vine wall_torch warped_button warped_door warped_fungus warped_pressure_plate warped_roots water weeping_vines
weeping_vines_plant wheat white_tulip wildflowers wither_rose wither_skeleton_skull wither_skeleton_wall_skull yellow_poplar_leaves zombie_head
zombie_wall_head`);
/** PushReaction.IMMOVEABLE и неразрушимые (strength −1) — не двигаются */
const IMMOVEABLE = set(`bedrock piston_head moving_piston obsidian nether_portal end_portal end_portal_frame command_block anvil chipped_anvil damaged_anvil barrier light
end_gateway repeating_command_block chain_command_block grindstone structure_block jigsaw test_block test_instance_block crying_obsidian
respawn_anchor lodestone reinforced_deepslate`);
/** у блока есть данные (BlockEntity) — не двигается (если не ломается) */
const ENTITY = set(`acacia_hanging_sign acacia_shelf acacia_sign acacia_wall_hanging_sign acacia_wall_sign bamboo_hanging_sign bamboo_shelf bamboo_sign
bamboo_wall_hanging_sign bamboo_wall_sign barrel beacon bee_nest beehive bell birch_hanging_sign birch_shelf birch_sign birch_wall_hanging_sign
birch_wall_sign blast_furnace brewing_stand calibrated_sculk_sensor campfire chain_command_block cherry_hanging_sign cherry_shelf cherry_sign
cherry_wall_hanging_sign cherry_wall_sign chest chiseled_bookshelf command_block comparator conduit crafter creaking_heart creeper_head
creeper_wall_head crimson_hanging_sign crimson_shelf crimson_sign crimson_wall_hanging_sign crimson_wall_sign dark_oak_hanging_sign dark_oak_shelf
dark_oak_sign dark_oak_wall_hanging_sign dark_oak_wall_sign daylight_detector decorated_pot dispenser dragon_head dragon_wall_head dropper
enchanting_table end_gateway end_portal ender_chest furnace hopper jigsaw jukebox jungle_hanging_sign jungle_shelf jungle_sign
jungle_wall_hanging_sign jungle_wall_sign lectern mangrove_hanging_sign mangrove_shelf mangrove_sign mangrove_wall_hanging_sign mangrove_wall_sign
moving_piston oak_hanging_sign oak_shelf oak_sign oak_wall_hanging_sign oak_wall_sign pale_oak_hanging_sign pale_oak_shelf pale_oak_sign
pale_oak_wall_hanging_sign pale_oak_wall_sign piglin_head piglin_wall_head player_head player_wall_head poplar_hanging_sign poplar_shelf poplar_sign
poplar_wall_hanging_sign poplar_wall_sign potent_sulfur repeating_command_block sculk_catalyst sculk_sensor sculk_shrieker shulker_box skeleton_skull
skeleton_wall_skull smoker soul_campfire spawner spruce_hanging_sign spruce_shelf spruce_sign spruce_wall_hanging_sign spruce_wall_sign
structure_block suspicious_gravel suspicious_sand test_block test_instance_block trapped_chest trial_spawner vault warped_hanging_sign warped_shelf
warped_sign warped_wall_hanging_sign warped_wall_sign wither_skeleton_skull wither_skeleton_wall_skull zombie_head zombie_wall_head`);
const POPPED_RE = /_bed$|_shulker_box$|^shulker_box$|_candle$|^candle$|_candle_cake$|(^|_)copper_lantern$|(^|_)copper_door$|(^|_)copper_golem_statue$/;
const ENTITY_RE = /_banner$|_shulker_box$|_bed$|(^|_)copper_chest$|(^|_)copper_golem_statue$/;
export type Push = 'normal' | 'destroy' | 'block' | 'push_only';
/** реакция на поршень по имени блока (без minecraft:) */
export function pushReaction(n: string): Push {
  if (IMMOVEABLE.has(n)) return 'block';
  if (POPPED.has(n) || POPPED_RE.test(n)) return 'destroy';
  if (/_glazed_terracotta$/.test(n)) return 'push_only';
  return 'normal';
}
export const hasEntity = (n: string) => ENTITY.has(n) || ENTITY_RE.test(n);
