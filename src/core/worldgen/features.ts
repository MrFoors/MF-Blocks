// Украшения чанка (ChunkGenerator.applyBiomeDecoration): шаг за шагом, внутри шага — по номерам, общим для всего мира. Список — от биомов вокруг,
// каждая попытка ещё раз спрашивает биом своей клетки. Правила и числа — из файлов игры, их читает хозяин. Чего ещё не умеем — того в списке нет.
import type { GameRandom } from '../random.ts';
import type { Region } from './chunk.ts';
import { ORDER } from './gen/order.ts';
import { Dungeon } from './dungeon.ts';
import { Geode } from './geode.ts';
import { Crumbs, Ore } from './ore.ts';
import { Chorus, Gate, Islet, Landing, Spikes } from './end.ts';
import { Delta, Fungus, Post, Skirt, Spread, Stain, Steps } from './nether.ts';
import { WorldRandom, decorationSeed } from './random.ts';
import { int, oneOf, test, weighted, type Tags, type Test } from './blocks.ts';
import { Bamboo, Fallen, Mushroom, TREE_TAGS, Trees, knows, pale } from './trees.ts';
import { Cluster, Lake, Lichen, Patch, Pillar, Roots, Spike } from './caves.ts';
import { Sculk } from './sculk.ts';
import { Fossil, Stamp } from './stamps.ts';
import { readTemplate } from '../structure/list.ts';
import type { Template } from '../structure/template.ts';
import { BlueIce, Blob, Branches, Claw, Iceberg, IceSpike, Magma } from './sea.ts';
import { Chance, Choice, Column, Disk, Freeze, One, Pile, Several, Spring, Vines, type Warm } from './plants.ts';
import { patch } from '../world/cold.ts';
import type { HeightMap } from './chunk.ts';
import { Plate } from './flat.ts';

type Pos = [number, number, number];
/** украшение: ставит себя в точке */
export interface Feature { place(w: Region, rnd: GameRandom, x: number, y: number, z: number): boolean }
type Json = any;
/** расстановка: одно правило из файла, условия уже разобраны */
type Step = { type: string, o: Json, ok?: Test, go?: Test, any?: Step[] };
type Placed = { name: string, step: number, index: number, feature: Feature, placement: Step[] };
const bare = (s: string) => s.replace('minecraft:', '');
/** что нужно, чтобы собрать украшение: теги, холод биомов, вложенные украшения */
type Kit = { tags: Tags, warm: Record<string, Warm>, nested: (p: Json) => Feature, /** шаблоны по имени */ stock: Record<string, Template> };
/** какие украшения уже умеем: вид из файла → чем ставить. Остальных в списке просто нет: случайное у каждого своё, а земля от них — разве что пустая на этом месте */
const KINDS: Record<string, (o: Json, k: Kit) => Feature> = {
  ore: (o, k) => new Ore(o, k.tags), geode: (o, k) => new Geode(o, k.tags), monster_room: (_, k) => new Dungeon(k.tags),
  simple_block: (o, k) => new One(o, k.tags), disk: (o, k) => new Disk(o, k.tags), block_column: (o, k) => new Column(o, k.tags), vines: () => new Vines(), spring_feature: (o, k) => new Spring(oneOf(o.valid_blocks, k.tags), o), freeze_top_layer: (_, k) => new Freeze(k.warm),
  block_pile: (o, k) => new Pile(o, k.tags),
  tree: (o, k) => new Trees({ ...o, decorators: o.decorators.map((d: Json) => d.patch ? { ...d, patch: k.nested({ feature: d.patch, placement: [] }) } : d) }, k.tags), fallen_tree: (o, k) => new Fallen(o, k.tags), huge_red_mushroom: (o, k) => new Mushroom(o, k.tags, true), huge_brown_mushroom: (o, k) => new Mushroom(o, k.tags, false), bamboo: (o, k) => new Bamboo(o, k.tags),
  random_selector: (o, k) => new Chance(o.features.map((f: Json) => ({ data: k.nested(f.feature), chance: f.chance })), k.nested(o.default)), random_boolean_selector: (o, k) => new Choice([k.nested(o.feature_false), k.nested(o.feature_true)], r => +r.bool()),
  simple_random_selector: (o, k) => new Choice(o.features.map((f: Json) => k.nested(f)), r => r.int(o.features.length)), weighted_random_selector: (o, k) => new Choice(o.features.map((f: Json) => k.nested(f.data)), weighted(o.features.map((f: Json, i: number) => ({ data: i, weight: f.weight })))),
  vegetation_patch: (o, k) => new Patch(o, k.tags, k.nested(o.vegetation_feature), false), waterlogged_vegetation_patch: (o, k) => new Patch(o, k.tags, k.nested(o.vegetation_feature), true), root_system: (o, k) => new Roots(o, k.tags, k.nested(o.feature)), lake: (o, k) => new Lake(o, k.tags),
  speleothem: (o, k) => new Spike(o, k.tags), speleothem_cluster: (o, k) => new Cluster(o, k.tags), large_dripstone: (o, k) => new Pillar(o, k.tags), multiface_growth: (o, k) => new Lichen(o, k.tags), overlay: (o, k) => new Several(o.features.map(k.nested), false), sequence: (o, k) => new Several(o.features.map(k.nested), true), no_op: () => ({ place: () => true }),
  coral_claw: (o, k) => new Claw(k.nested(o.feature)), coral_tree: (o, k) => new Branches(k.nested(o.feature)), block_blob: (o, k) => new Blob(o, k.tags), spike: (o, k) => new IceSpike(o, k.tags), blue_ice: () => new BlueIce(), underwater_magma: o => new Magma(o), iceberg: o => new Iceberg(o), sculk_patch: (o, k) => new Sculk(o, k.tags),
  delta_feature: o => new Delta(o), stepped_column_cluster: (o, k) => new Steps(o, k.tags), single_block_pillar: (o, k) => new Post(o, k.tags, o.cap_feature && k.nested(o.cap_feature)), projected_random_patchy_square: (o, k) => new Skirt(o, k.tags),
  netherrack_replace_blobs: (o, k) => new Stain(o, k.tags), random_neighbor_spread: (o, k) => new Spread(o, k.tags), scattered_ore: (o, k) => new Crumbs(o, k.tags), huge_fungus: (o, k) => new Fungus(o, k.tags),
  end_island: () => new Islet(), end_gateway: () => new Gate(), chorus_plant: () => new Chorus(), end_spike: () => new Spikes(), end_platform: () => new Landing(),
  void_start_platform: () => new Plate(),
  template: (o, k) => new Stamp(o, k.tags, k.stock), fossil: (o, k) => new Fossil(o, k.tags, k.stock),
};
/** что растёт и лежит между домами деревень (feature_pool_element) */ export const YARD = ['oak', 'flower_plain', 'pile_hay', 'patch_cactus', 'acacia', 'pile_melon', 'spruce', 'pile_snow', 'pile_ice', 'pine', 'pile_pumpkin', 'patch_taiga_grass', 'patch_berry_bush'];
/** скалк древнего города */ export const DARK = ['sculk_patch_ancient_city'];
/** деревья заброшенных лагерей */ export const GROVE = ['acacia_checked', 'bamboo_in_structure', 'birch_checked', 'birch_bees_002', 'cherry_checked', 'cherry_bees_005', 'fancy_oak_checked', 'fancy_oak_bees_002', 'jungle_tree', 'mega_jungle_tree_checked', 'mega_pine_checked', 'oak_checked', 'orange_poplar', 'pale_oak_checked', 'pine_checked', 'red_poplar', 'spruce_checked', 'spruce_on_snow', 'super_birch_bees_0002', 'mega_spruce_checked', 'yellow_poplar'];
/** подземная часть — всё, что было в мирах до версии генерации 3 */ export const UNDER = ['ore', 'geode', 'monster_room'];
/** поверхность без деревьев — версии 3 и 4 */ export const PLANTS = ['simple_block', 'disk', 'block_column', 'vines', 'spring_feature', 'freeze_top_layer', 'simple_random_selector', 'weighted_random_selector'];
/** и деревья — версии 5, 6 и 7 (с деревнями) */ export const WOODS = [...UNDER, ...PLANTS, 'block_pile', 'tree', 'fallen_tree', 'huge_red_mushroom', 'huge_brown_mushroom', 'bamboo', 'random_selector', 'random_boolean_selector'];
/** всё, кроме шаблонов, — версии 8 и 9 */ export const CAVES = Object.keys(KINDS).filter(k => k !== 'template' && k !== 'fossil');
const TAGS = ['stone_ore_replaceables', 'deepslate_ore_replaceables', 'base_stone_overworld', 'height_specific_ore_replaceables', 'features_cannot_replace', 'geode_invalid_blocks', 'base_stone_nether', ...TREE_TAGS];

export class Decorator {
  private list: Placed[]; private byBiome: Map<string, Set<string>>;
  /** откуда считать «от дна»: у суперплоского дно генератора — 0, а не −64 (WorldGenerationContext), поэтому его руды лежат не там, где в обычном мире */ low?: number;
  /** украшения построек по имени */ readonly extra = new Map<string, Feature>();
  constructor(list: Placed[], byBiome: Map<string, Set<string>>) { this.list = list; this.byBiome = byBiome; }
  /** get — прочитать файл данных игры (json); biomes — какие биомы бывают в мире; kinds — какие виды ставить (для сверки по одному) */
  static async load(biomes: string[], get: (path: string) => Promise<any>, kinds = Object.keys(KINDS), /** украшения не от биомов, а для построек */ extra: string[] = [], /** порядок украшений измерения */ order = ORDER): Promise<Decorator> {
    const byBiome = new Map(await Promise.all(biomes.map(async b => [b, new Set<string>(order !== ORDER && biomes.length === 1 ? order.flat() /* один биом: украшения уже отобраны (plan.ts) */ : (await get(`worldgen/biome/${b}.json`)).features.flat().map(bare))] as const)));
    const tags: Tags = {}, tag = async (n: string): Promise<string[]> => (await Promise.all((await get(`tags/block/${n}.json`)).values.map((v: string) => v[0] === '#' ? tag(bare(v.slice(1))) : [bare(v)]))).flat();
    const warm = Object.fromEntries(await Promise.all(biomes.map(async b => { const o = await get(`worldgen/biome/${b}.json`); return [b, { t: o.temperature, patches: o.temperature_modifier === 'frozen', wet: o.has_precipitation }] as [string, Warm]; })));
    // файлы ссылаются друг на друга: украшение → вложенные украшения → выбор блока. Собираем всё в одно дерево, теги — по пути
    const stock: Record<string, Template> = {}, stamps = (l: string[]) => Promise.all(l.map(bare).map(async n => { stock[n] ??= await readTemplate(get, n); })), list_ = async (o: Json) => typeof o === 'string' ? await get(`worldgen/processor_list/${bare(o)}.json`) : o;
    const need = new Set(TAGS), bad = (kind: string) => { throw new Skip(kind); };
    const block = async (o: Json): Promise<Json> => { if (typeof o === 'string') o = await get(`worldgen/block_state_provider/${bare(o)}.json`); return bare(o.type ?? '') === 'rotated' ? { ...o, state: await block(o.state) } : o.source ? { ...o, source: await block(o.source) } : o.rules ? { ...o, rules: await Promise.all(o.rules.map(async (r: Json) => ({ ...r, then: await block(r.then) }))), ...o.fallback && { fallback: await block(o.fallback) } } : o; };
    /** у дерева выбор блока спрятан глубже: ствол, листва, корни, украшения */ const parts = async (o: Json): Promise<Json> => Array.isArray(o) ? Promise.all(o.map(parts)) : o && typeof o === 'object' ? Object.fromEntries(await Promise.all(Object.entries(o).map(async ([k, v]) => [k, /provider$/.test(k) ? await block(v) : await parts(v)]))) : o;
    const placed = async (o: Json): Promise<Json> => { if (typeof o === 'string') o = await get(`worldgen/placed_feature/${bare(o)}.json`); return { placement: o.placement, feature: await feature(o.feature) }; };
    const feature = async (o: Json): Promise<Json> => {
      if (typeof o === 'string') o = await get(`worldgen/feature/${bare(o)}.json`); const kind = bare(o.type); if (!KINDS[kind] || !kinds.includes(kind) || !knows(o) || pale(o) && !kinds.includes('vegetation_patch')) bad(kind); o = { ...o }; if (kind === 'sculk_patch') o.need = Sculk.need;
      if (kind === 'template') { await stamps(o.templates.map((e: Json) => e.data.id)); if (o.processors) o.processors = await list_(o.processors); }
      if (kind === 'fossil') { await stamps([...o.fossil_structures, ...o.overlay_structures]); o.fossil_processors = await list_(o.fossil_processors); o.overlay_processors = await list_(o.overlay_processors); }
      if (kind === 'block_pile') o.state_provider = await block(o.state_provider); if (kind === 'simple_block') o.to_place = await block(o.to_place); if (kind === 'disk') o.state_provider = await block(o.state_provider); if (kind === 'block_column') o.layers = await Promise.all(o.layers.map(async (l: Json) => ({ ...l, provider: await block(l.provider) })));
      if (kind === 'random_selector') { o.features = await Promise.all(o.features.map(async (f: Json) => ({ ...f, feature: await placed(f.feature) }))); o.default = await placed(o.default); } if (kind === 'random_boolean_selector') { o.feature_true = await placed(o.feature_true); o.feature_false = await placed(o.feature_false); }
      if (/^(tree|fallen_tree|huge_\w+)$/.test(kind)) o = await parts(o);
      if (kind === 'tree') o.decorators = await Promise.all(o.decorators.map(async (d: Json) => bare(d.type) === 'pale_moss' ? { ...d, patch: await feature('pale_moss_patch') } : d)); if (kind === 'root_system') o = await parts(o); if (/vegetation_patch$/.test(kind)) { o.ground_state = await block(o.ground_state); o.vegetation_feature = await placed(o.vegetation_feature); }
      if (/^(root_system|coral_\w+)$/.test(kind)) o.feature = await placed(o.feature); if (kind === 'overlay' || kind === 'sequence') o.features = await Promise.all(o.features.map(placed)); if (kind === 'lake') { o.fluid = await block(o.fluid); o.barrier = await block(o.barrier); }
      if (kind === 'single_block_pillar' && o.cap_feature) o.cap_feature = await placed(o.cap_feature);
      if (kind === 'simple_random_selector') o.features = await Promise.all(o.features.map(placed)); if (kind === 'weighted_random_selector') o.features = await Promise.all(o.features.map(async (f: Json) => ({ ...f, data: await placed(f.data) }))); return o;
    };
    const look = (o: Json): void => { if (typeof o === 'string') { if (o[0] === '#') need.add(bare(o.slice(1))); } else if (Array.isArray(o)) o.forEach(look); else if (o && typeof o === 'object') { if (bare(o.type ?? '') === 'matching_block_tag') need.add(bare(o.tag)); Object.values(o).forEach(look); } };
    const want = order.flatMap((l, step) => l.map((name, index) => ({ name, step, index }))).filter(p => [...byBiome.values()].some(s => s.has(p.name)));
    const read = await Promise.all(want.map(async p => { try { const o = await placed(p.name); look(o); return { ...p, o }; } catch (e) { if (e instanceof Skip) return null; throw e; } }));
    const own = await Promise.all(extra.map(async n => { const o = await placed(n); look(o); return [n, o] as const; }));
    await Promise.all([...need].map(async n => { tags[n] = new Set(await tag(n)); }));
    const kit = (p: Json): Feature => { const f = make(p.feature), l = steps(p.placement, tags); return l.length ? { place: (w, r, x, y, z) => d.spots(w, r, null, l, f, 0, x, y, z) } : f; };
    const make = (o: Json): Feature => KINDS[bare(o.type)](o, { tags, warm, nested: kit, stock });
    const list: Placed[] = [], d = new Decorator(list, byBiome); for (const p of read) if (p) list.push({ name: p.name, step: p.step, index: p.index, placement: steps(p.o.placement, tags), feature: make(p.o.feature) });
    for (const [n, o] of own) d.extra.set(n, kit(o));
    return d;
  }
  /** near — биомы окна 3×3; each — для сверки: что поставлено */
  run(w: Region, near: Iterable<string>, each?: (p: Placed) => void, /** перед украшениями этого шага: встают постройки */ before?: (step: number) => void) {
    const base = decorationSeed(w.seed, w.cx, w.cz), rnd = new WorldRandom(0n), can = new Set<string>(); for (const b of near) for (const n of this.byBiome.get(b) ?? []) can.add(n);
    for (const p of this.list) { if (!can.has(p.name)) continue; before?.(p.step); rnd.seed(BigInt.asIntN(64, base + BigInt(p.index + 10000 * p.step))); this.spots(w, rnd, p, p.placement, p.feature, 0, w.cx * 16, w.chunk(w.cx * 16, w.cz * 16)!.min, w.cz * 16); each?.(p); }
    before?.(Infinity);
  }
  private times(w: Region, rnd: GameRandom, own: Placed | null, l: Step[], f: Feature, i: number, x: number, y: number, z: number, n: number) { let any = false; for (; n > 0; n--) any = this.spots(w, rnd, own, l, f, i + 1, x, y, z) || any; return any; }
  /** расстановка: каждое правило превращает точку в ноль, одну или несколько; дальше — вглубь по каждой. own — чьё украшение (для проверки биома); true — хоть что-то поставлено */
  private spots(w: Region, rnd: GameRandom, own: Placed | null, l: Step[], f: Feature, i: number, x: number, y: number, z: number, as = l[i]): boolean { // место — числами, без замыканий: точек на чанк тысячи, и каждая оставляла мусор
    if (i === l.length) return f.place(w, rnd, x, y, z);
    const m = as.o; let any = false;
    switch (as.type) {
      case 'count': return this.times(w, rnd, own, l, f, i, x, y, z, int(m.count, rnd));
      case 'count_on_every_layer': { // по разу на каждый этаж пещер, сверху вниз, пока на этаже хоть что-то нашлось. Сначала все места, потом ставим: поставленное поиску не мешает
        const at: Pos[] = []; for (let layer = 0, found = true; found; layer++) { found = false; for (let n = 0; n < int(m.count, rnd); n++) { const a = rnd.int(16) + x, b = rnd.int(16) + z, h = floor(w, a, w.top('MOTION_BLOCKING', a, b), b, layer); if (h === null) continue; found = true; at.push([a, h, b]); } } for (const q of at) any = this.spots(w, rnd, own, l, f, i + 1, ...q) || any; return any; }
      case 'noise_based_count': return this.times(w, rnd, own, l, f, i, x, y, z, Math.ceil((patch(x / m.noise_factor, z / m.noise_factor) + (m.noise_offset ?? 0)) * m.noise_to_count_ratio));
      case 'noise_threshold_count': return this.times(w, rnd, own, l, f, i, x, y, z, patch(x / 200, z / 200) < m.noise_level ? m.below_noise : m.above_noise);
      case 'rarity_filter': return (rnd.float() < Math.fround(1 / m.chance)) && this.spots(w, rnd, own, l, f, i + 1, x, y, z);
      case 'random_chance': return (rnd.float() < Math.fround(m.chance)) && this.spots(w, rnd, own, l, f, i + 1, x, y, z);
      case 'in_square': { const a = rnd.int(16) + x; return this.spots(w, rnd, own, l, f, i + 1, a, y, rnd.int(16) + z); }
      case 'offset': { const a = int(m.x, rnd), b = int(m.y, rnd); return this.spots(w, rnd, own, l, f, i + 1, x + a, y + b, z + int(m.z, rnd)); }
      case 'height_range': return this.spots(w, rnd, own, l, f, i + 1, x, height(m.height, rnd, w, this.low), z);
      case 'fixed_placement': { let any = false; for (const [a, b, c] of m.positions) if (a >> 4 === x >> 4 && c >> 4 === z >> 4) any = this.spots(w, rnd, own, l, f, i + 1, a, b, c) || any; return any; }
      case 'heightmap': { const h = w.top(m.heightmap, x, z); return h > w.chunk(x, z)!.min && this.spots(w, rnd, own, l, f, i + 1, x, h, z); }
      case 'block_predicate_filter': return as.ok!(w, x, y, z) && this.spots(w, rnd, own, l, f, i + 1, x, y, z);
      case 'surface_water_depth_filter': return (w.top('WORLD_SURFACE', x, z) - w.top('OCEAN_FLOOR', x, z) <= m.max_water_depth) && this.spots(w, rnd, own, l, f, i + 1, x, y, z);
      case 'surface_relative_threshold_filter': { const h = w.top(m.heightmap, x, z); return (h + (m.min_inclusive ?? -1e9) <= y && y <= h + (m.max_inclusive ?? 1e9)) && this.spots(w, rnd, own, l, f, i + 1, x, y, z); }
      case 'biome': return !!this.byBiome.get(w.biome(x, y, z))?.has(own!.name) && this.spots(w, rnd, own, l, f, i + 1, x, y, z);
      case 'randomly_selected': return this.spots(w, rnd, own, l, f, i, x, y, z, as.any![rnd.int(as.any!.length)]);
      case 'environment_scan': {
        const { min, height } = w.chunk(x, z)!, d = m.direction_of_search === 'up' ? 1 : -1; if (!as.go!(w, x, y, z)) return false;
        for (let n = 0; n < m.max_steps; n++) { if (as.ok!(w, x, y, z)) return this.spots(w, rnd, own, l, f, i + 1, x, y, z); y += d; if (y < min || y >= min + height) return false; if (!as.go!(w, x, y, z)) break; }
        return as.ok!(w, x, y, z) && this.spots(w, rnd, own, l, f, i + 1, x, y, z);
      }
      case 'cuboid': {
        const h = int(m.y_size, rnd), a = int(m.xz_size, rnd), b = int(m.xz_size, rnd), edges = m.include_edges ?? true, inner = m.include_interior ?? true;
        for (let e = 0; e <= a; e++) for (let j = 0; j <= h; j++) for (let k = 0; k <= b; k++) { const n = +(e === 0 || e === a) + +(j === 0 || j === h) + +(k === 0 || k === b); if ((edges || n < 2) && (inner || n)) any = this.spots(w, rnd, own, l, f, i + 1, x + e, y + j, z + k) || any; } return any;
      }
    }
    throw new Error('расстановка ' + m.type);
  }
}
/** вид украшения, которого ещё не умеем */ class Skip extends Error {}
const ANY: Test = () => true;
const steps = (l: Json[], tags: Tags): Step[] => l.map(o => ({ type: bare(o.type), o, ...o.predicate && { ok: test(o.predicate, tags) }, ...o.target_condition && { ok: test(o.target_condition, tags), go: o.allowed_search_condition ? test(o.allowed_search_condition, tags) : ANY }, ...o.placements && { any: steps(o.placements, tags) } }));
const HOLLOW = /^((cave_|void_)?air|water|lava)$/;
/** пол этажа layer, считая сверху; бедрок — не пол */
function floor(w: Region, x: number, y: number, z: number, layer: number): number | null {
  let open = HOLLOW.test(w.name(x, y, z)); for (; y > w.min; y--) { const n = w.name(x, y - 1, z), hole = HOLLOW.test(n); if (!hole && open && n !== 'bedrock' && !layer--) return y; open = hole; } return null;
}
const between = (r: GameRandom, a: number, b: number) => r.int(b - a + 1) + a;
/** HeightProvider: ровно, «горкой» или ближе к низу */
function height(h: any, r: GameRandom, w: Region, low?: number): number {
  const o = w.chunk(w.cx * 16, w.cz * 16)!, c = { min: low ?? o.min, deep: o.deep }, y = (a: any) => a.absolute ?? (a.above_bottom !== undefined ? c.min + a.above_bottom : c.min + c.deep - 1 - a.below_top);
  const a = y(h.min_inclusive), b = y(h.max_inclusive), flat = h.plateau ?? 0; if (a > b) return a;
  const inner = h.inner ?? 1, room = b - a - inner + 1; switch (bare(h.type)) { case 'biased_to_bottom': return room <= 0 ? a : r.int(r.int(room) + inner) + a;
    case 'very_biased_to_bottom': { if (room <= 0) return a; const to = (n: number, m: number) => n >= m ? n : between(r, n, m), up = to(a + inner, b), low = to(a, up - 1); return to(a, low - 1 + inner); }
    case 'uniform': return between(r, a, b); case 'trapezoid': { if (flat >= b - a) return between(r, a, b); const s = Math.trunc((b - a - flat) / 2), e = b - a - s, k = between(r, 0, e); return a + k + between(r, 0, s); } }
  throw new Error('высота ' + h.type);
}
