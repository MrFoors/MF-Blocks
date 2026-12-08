// СГЕНЕРИРОВАНО tools/gamedata.ts из данных игры 26.3 (data/game/26.3/states.json.gz) — не править руками.
// Соединения заборов, стен и панелей — теги и классы блоков игры (FenceBlock, WallBlock, IronBarsBlock, FenceGateBlock).
const set = (s: string) => new Set(s.split(/\s+/));
/** тег fences */
export const FENCE = set(`acacia_fence bamboo_fence birch_fence cherry_fence crimson_fence dark_oak_fence jungle_fence mangrove_fence nether_brick_fence oak_fence
pale_oak_fence poplar_fence spruce_fence warped_fence`);
/** тег wooden_fences — деревянный забор не цепляется к незерскому кирпичному */
export const WOODEN = set(`acacia_fence bamboo_fence birch_fence cherry_fence crimson_fence dark_oak_fence jungle_fence mangrove_fence oak_fence pale_oak_fence
poplar_fence spruce_fence warped_fence`);
/** тег walls */
export const WALL = set(`andesite_wall blackstone_wall brick_wall cinnabar_brick_wall cinnabar_wall cobbled_deepslate_wall cobblestone_wall deepslate_brick_wall
deepslate_tile_wall diorite_wall end_stone_brick_wall granite_wall mossy_cobblestone_wall mossy_stone_brick_wall mud_brick_wall
nether_brick_wall polished_blackstone_brick_wall polished_blackstone_wall polished_cinnabar_wall polished_deepslate_wall polished_sulfur_wall
polished_tuff_wall prismarine_wall red_nether_brick_wall red_sandstone_wall resin_brick_wall sandstone_wall stone_brick_wall
sulfur_brick_wall sulfur_wall tuff_brick_wall tuff_wall`);
/** IronBarsBlock: решётки и стеклянные панели */
export const BARS = set(`black_stained_glass_pane blue_stained_glass_pane brown_stained_glass_pane copper_bars cyan_stained_glass_pane exposed_copper_bars glass_pane
gray_stained_glass_pane green_stained_glass_pane iron_bars light_blue_stained_glass_pane light_gray_stained_glass_pane
lime_stained_glass_pane magenta_stained_glass_pane orange_stained_glass_pane oxidized_copper_bars pink_stained_glass_pane
purple_stained_glass_pane red_stained_glass_pane waxed_copper_bars waxed_exposed_copper_bars waxed_oxidized_copper_bars
waxed_weathered_copper_bars weathered_copper_bars white_stained_glass_pane yellow_stained_glass_pane`);
/** FenceGateBlock: калитки */
export const GATE = set(`acacia_fence_gate bamboo_fence_gate birch_fence_gate cherry_fence_gate crimson_fence_gate dark_oak_fence_gate jungle_fence_gate
mangrove_fence_gate oak_fence_gate pale_oak_fence_gate poplar_fence_gate spruce_fence_gate warped_fence_gate`);
/** Block.isExceptionForConnection: листва, барьер, тыквы, арбуз, шалкеры — к ним не цепляются, хоть грань и целая */
export const EXCEPTION = set(`acacia_leaves azalea_leaves barrier birch_leaves black_shulker_box blue_shulker_box brown_shulker_box carved_pumpkin cherry_leaves
cyan_shulker_box dark_oak_leaves flowering_azalea_leaves gray_shulker_box green_shulker_box jack_o_lantern jungle_leaves
light_blue_shulker_box light_gray_shulker_box lime_shulker_box magenta_shulker_box mangrove_leaves melon oak_leaves orange_poplar_leaves
orange_shulker_box pale_oak_leaves pink_shulker_box pumpkin purple_shulker_box red_poplar_leaves red_shulker_box shulker_box spruce_leaves
white_shulker_box yellow_poplar_leaves yellow_shulker_box`);
/** тег wall_post_override — над ним столбик стены всегда высокий */
export const POST_OVERRIDE = set(`acacia_pressure_plate acacia_sign acacia_wall_sign bamboo_pressure_plate bamboo_sign bamboo_wall_sign birch_pressure_plate birch_sign
birch_wall_sign black_banner black_wall_banner blue_banner blue_wall_banner brown_banner brown_wall_banner cactus_flower
cherry_pressure_plate cherry_sign cherry_wall_sign copper_torch crimson_pressure_plate crimson_sign crimson_wall_sign cyan_banner
cyan_wall_banner dark_oak_pressure_plate dark_oak_sign dark_oak_wall_sign gray_banner gray_wall_banner green_banner green_wall_banner
heavy_weighted_pressure_plate jungle_pressure_plate jungle_sign jungle_wall_sign light_blue_banner light_blue_wall_banner light_gray_banner
light_gray_wall_banner light_weighted_pressure_plate lime_banner lime_wall_banner magenta_banner magenta_wall_banner mangrove_pressure_plate
mangrove_sign mangrove_wall_sign oak_pressure_plate oak_sign oak_wall_sign orange_banner orange_wall_banner pale_oak_pressure_plate
pale_oak_sign pale_oak_wall_sign pink_banner pink_wall_banner polished_blackstone_pressure_plate poplar_pressure_plate poplar_sign
poplar_wall_sign purple_banner purple_wall_banner red_banner red_wall_banner redstone_torch soul_torch spruce_pressure_plate spruce_sign
spruce_wall_sign stone_pressure_plate torch tripwire warped_pressure_plate warped_sign warped_wall_sign white_banner white_wall_banner
yellow_banner yellow_wall_banner`);
