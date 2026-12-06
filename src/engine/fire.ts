// Горючесть блоков — таблица из кода игры (FireBlock.bootStrap, 26.3): [шанс загореться от огня рядом, шанс выгореть].
// Залитое водой не горит. Незерские доски и стебли (багровые, искажённые) не горят
const WOODS = 'oak|spruce|birch|jungle|acacia|cherry|dark_oak|pale_oak|poplar|mangrove|bamboo';
const COLORS = 'white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black';
const RULES: [RegExp, number, number][] = [
  [new RegExp(`^(${WOODS})_(planks|slab|fence_gate|fence|stairs)$|^bamboo_mosaic(_slab|_stairs)?$|^mangrove_roots$|^composter$|^beehive$`), 5, 20],
  [new RegExp(`^(stripped_)?(${WOODS})_(log|wood)$|^(stripped_)?bamboo_block$|^coal_block$`), 5, 5],
  [new RegExp(`^(${WOODS})_leaves$|^(red|orange|yellow)_poplar_leaves$|^(flowering_)?azalea(_leaves)?$|^(${COLORS})_wool(_stairs|_slab)?$|^dried_kelp_block$|^hanging_roots$|^straw_bed$`), 30, 60],
  [new RegExp(`^bookshelf$|^lectern$|^bee_nest$|^(${WOODS})_shelf$`), 30, 20],
  [/^tnt$/, 15, 100],
  [/^(short_grass|grass|fern|dead_bush|short_dry_grass|tall_dry_grass|sunflower|lilac|rose_bush|peony|red_shrub|tall_grass|large_fern|dandelion|golden_dandelion|poppy|open_eyeblossom|closed_eyeblossom|blue_orchid|allium|azure_bluet|[a-z]+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|pitcher_plant|wither_rose|pink_petals|wildflowers|leaf_litter|cactus_flower|sweet_berry_bush|spore_blossom|big_dripleaf|big_dripleaf_stem|small_dripleaf|firefly_bush|bush)$/, 60, 100],
  [/^(vine|glow_lichen)$/, 15, 100],
  [/^hay_block$/, 60, 20], [/^target$/, 15, 20],
  [new RegExp(`^(${COLORS})_carpet$`), 60, 20],
  [/^(pale_moss_block|pale_moss_carpet|pale_hanging_moss)$/, 5, 100],
  [/^(bamboo|scaffolding)$/, 60, 60],
  [/^cave_vines(_plant)?$/, 15, 60],
];
const cache = new Map<string, number[]>();
/** [igniteOdds, burnOdds] блока (по состоянию: залитое — [0, 0]) */
export function flammable(state: string | undefined): number[] {
  if (!state || /waterlogged=true/.test(state)) return [0, 0];
  const n = state.replace(/^minecraft:/, '').replace(/\[.*$/, '');
  let r = cache.get(n); if (!r) { r = [0, 0]; for (const [re, i, b] of RULES) if (re.test(n)) { r = [i, b]; break; } cache.set(n, r); }
  return r;
}
