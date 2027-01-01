// Вода и лава как в Minecraft Java (FlowingFluid, WaterFluid, LavaFluid, LiquidBlock):
// · течёт по тикам (20 в секунду): вода — раз в 5 тиков, на 7 клеток от источника; лава (верхний мир) — раз в 30 тиков
//   (иногда в 4 раза медленнее), на 3 клетки; вниз — столбом без убывания;
// · растекается в сторону ближайшей ямки (вода ищет её в 4 клетках, лава — в 2), если ямки нет — во все стороны;
// · бесконечный источник: клетка воды между двумя (и больше) источниками над твёрдым блоком или над источником — сама источник;
// · убрали источник — течение высыхает так же по тикам;
// · лава у воды: источник — обсидиан, течение — булыжник; лава, стекающая в воду, — камень; на почве душ у синего льда — базальт;
// · течение смывает траву, цветы, саженцы, посевы, факелы, редстоун, паутину, снег; в двери, таблички, лестницы, тростник не заходит;
//   в блок, который можно залить (ступеньки, плиты…), течение не входит — его заливает только источник;
// · сухой бетон, которого коснулась вода, застывает;
// · губка впитывает воду вокруг (до 6 шагов, до 64 клеток) и становится мокрой;
// · пузырьковые столбы: вода над песком душ тянет вверх, над магмой — вниз;
// · огонь горит, выжигает и перекидывается (FireBlock), лава поджигает горючее рядом (горючесть — core/world/fire.ts).
// Высота поверхности и направление течения — для отрисовки (как LiquidBlockRenderer) и для игрока (вода сносит).
// Без интерфейса — проверка: npm test (tests/fluid.test.ts). Клетки — целые x,y,z; ниже y = 0 — пол (твёрдый).

import { flammable } from './fire.ts';
import { PORTAL, cells, kindles, unlit } from './portal.ts';
import { pack } from './world.ts';

export type Get = (x: number, y: number, z: number) => string | undefined;
export type Fl = { t: 'water' | 'lava', a: number, fall: boolean, src: boolean, box: boolean }; // a — количество 1…8; box — блок, залитый водой (ступенька…, ламинария)

// имя и уровень — один раз на строку состояния (строки из палитры мира одни и те же; регулярки на каждый вызов — главная трата воды)
const NM = new Map<string, string>(), LV = new Map<string, number>(), FL = new Map<string, Fl | null>();
const nm = (s: string) => { let n = NM.get(s); if (n === undefined) { n = s.replace(/^minecraft:/, '').replace(/\[.*$/, ''); if (NM.size > 100000) NM.clear(); NM.set(s, n); } return n; };
const lvl = (s: string) => { let l = LV.get(s); if (l === undefined) { const m = /[[,]level=(\d+)/.exec(s); l = m ? +m[1] : 0; if (LV.size > 100000) LV.clear(); LV.set(s, l); } return l; };
const AQUA = /^(kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)$/; // в игре это вода-источник, в которой растение
/** жидкость в клетке (null — нет) */
export function fluidOf(s: string | undefined): Fl | null {
  if (!s) return null;
  let f = FL.get(s); if (f === undefined) { f = fluidOf0(s); if (f) Object.freeze(f); if (FL.size > 100000) FL.clear(); FL.set(s, f); } // одна на строку, только для чтения
  return f;
}
function fluidOf0(s: string): Fl | null {
  const n = nm(s);
  if (n === 'water' || n === 'lava') { const l = lvl(s); return l === 0 ? { t: n, a: 8, fall: false, src: true, box: false } : l >= 8 ? { t: n, a: 8, fall: true, src: false, box: false } : { t: n, a: 8 - l, fall: false, src: false, box: false }; }
  if (/waterlogged=true/.test(s) || AQUA.test(n)) return { t: 'water', a: 8, fall: false, src: true, box: true };
  return null;
}
/** состояние блока для жидкости (как createLegacyBlock): источник — level=0, течение — 8 − количество, падающая — 8 */
export const stateOf = (f: Fl) => `minecraft:${f.t}[level=${f.src ? 0 : f.fall ? 8 : 8 - f.a}]`;
const flowing = (t: Fl['t'], a: number, fall = false): Fl => ({ t, a, fall, src: false, box: false });
const source = (t: Fl['t']): Fl => ({ t, a: 8, fall: false, src: true, box: false });
const same = (a: Fl | null, b: Fl | null) => !a && !b || !!a && !!b && a.t === b.t && a.a === b.a && a.fall === b.fall && a.src === b.src;

// смывает (тег игры washed_away_by_fluids, 26.3): только в них — и в заливаемые блоки — течёт жидкость (canHoldAnyFluid);
// двери, таблички, лестницы, тростник, нажимные плиты и всё твёрдое её не пускают. grass — старое имя short_grass
const WASHED = new Set((
  'acacia_button acacia_sapling activator_rail air allium attached_melon_stem attached_pumpkin_stem azalea azure_bluet ' +
  'bamboo_button bamboo_sapling beetroots big_dripleaf big_dripleaf_stem birch_button birch_sapling black_candle ' +
  'black_carpet blue_candle blue_carpet blue_orchid brain_coral brain_coral_fan brain_coral_wall_fan brown_candle ' +
  'brown_carpet brown_mushroom bubble_coral bubble_coral_fan bubble_coral_wall_fan bush cactus_flower candle carrots ' +
  'cave_air cave_vines cave_vines_plant cherry_button cherry_sapling chorus_flower chorus_plant closed_eyeblossom cobweb ' +
  'cocoa comparator copper_golem_statue copper_torch copper_wall_torch cornflower creeper_head creeper_wall_head ' +
  'crimson_button crimson_fungus crimson_roots cyan_candle cyan_carpet dandelion dark_oak_button dark_oak_sapling ' +
  'dead_bush detector_rail dragon_head dragon_wall_head end_rod exposed_copper_golem_statue fern fire fire_coral ' +
  'fire_coral_fan fire_coral_wall_fan firefly_bush flower_pot flowering_azalea frogspawn glow_lichen golden_dandelion ' +
  'gray_candle gray_carpet green_candle green_carpet hanging_roots heavy_core horn_coral horn_coral_fan ' +
  'horn_coral_wall_fan jungle_button jungle_sapling kelp kelp_plant large_fern lava leaf_litter lever light ' +
  'light_blue_candle light_blue_carpet light_gray_candle light_gray_carpet lilac lily_of_the_valley lily_pad lime_candle ' +
  'lime_carpet magenta_candle magenta_carpet mangrove_button mangrove_propagule melon_stem moss_carpet nether_sprouts ' +
  'nether_wart oak_button oak_sapling open_eyeblossom orange_candle orange_carpet orange_tulip oxeye_daisy ' +
  'oxidized_copper_golem_statue pale_hanging_moss pale_moss_carpet pale_oak_button pale_oak_sapling peony piglin_head ' +
  'piglin_wall_head pink_candle pink_carpet pink_petals pink_tulip pitcher_crop pitcher_plant player_head ' +
  'player_wall_head polished_blackstone_button poplar_button poplar_sapling poppy potatoes potted_acacia_sapling ' +
  'potted_allium potted_azalea_bush potted_azure_bluet potted_bamboo potted_birch_sapling potted_blue_orchid ' +
  'potted_brown_mushroom potted_cactus potted_cherry_sapling potted_closed_eyeblossom potted_cornflower ' +
  'potted_crimson_fungus potted_crimson_roots potted_dandelion potted_dark_oak_sapling potted_dead_bush potted_fern ' +
  'potted_flowering_azalea_bush potted_golden_dandelion potted_jungle_sapling potted_lily_of_the_valley ' +
  'potted_mangrove_propagule potted_oak_sapling potted_open_eyeblossom potted_orange_tulip potted_oxeye_daisy ' +
  'potted_pale_oak_sapling potted_pink_tulip potted_poplar_sapling potted_poppy potted_red_mushroom potted_red_tulip ' +
  'potted_spruce_sapling potted_torchflower potted_warped_fungus potted_warped_roots potted_white_tulip ' +
  'potted_wither_rose powder_snow powered_rail pumpkin_stem purple_candle purple_carpet rail red_candle red_carpet ' +
  'red_mushroom red_shrub red_tulip redstone_torch redstone_wall_torch redstone_wire repeater resin_clump rose_bush ' +
  'scaffolding sea_pickle seagrass shelf_mushroom short_dry_grass short_grass skeleton_skull skeleton_wall_skull ' +
  'small_dripleaf snow soul_fire soul_torch soul_wall_torch spore_blossom spruce_button spruce_sapling stone_button ' +
  'straw_bed sunflower sweet_berry_bush tall_dry_grass tall_grass tall_seagrass torch torchflower torchflower_crop ' +
  'tripwire tripwire_hook tube_coral tube_coral_fan tube_coral_wall_fan twisting_vines twisting_vines_plant vine void_air ' +
  'wall_torch warped_button warped_fungus warped_roots water waxed_copper_golem_statue waxed_exposed_copper_golem_statue ' +
  'waxed_oxidized_copper_golem_statue waxed_weathered_copper_golem_statue weathered_copper_golem_statue weeping_vines ' +
  'weeping_vines_plant wheat white_candle white_carpet white_tulip wildflowers wither_rose wither_skeleton_skull ' +
  'wither_skeleton_wall_skull yellow_candle yellow_carpet zombie_head zombie_wall_head grass').trim().split(' '));
const WSRC = 'minecraft:water[level=0]';
/** во что превращается вода над этим блоком: песок душ — столб вверх, магма — вниз, столб — продолжается, иначе — вода */
const columnOf = (below: string | undefined) => { const n = below ? nm(below) : ''; return n === 'soul_sand' ? 'minecraft:bubble_column[drag=false]' : n === 'magma_block' ? 'minecraft:bubble_column[drag=true]' : n === 'bubble_column' ? below! : WSRC; };
const canColumn = (s: string | undefined) => s === WSRC || !!s && nm(s) === 'bubble_column'; // BubbleColumnBlock.canExistIn
const BX = new Map<string, boolean>();
const box = (s: string) => { let b = BX.get(s); if (b === undefined) { b = /waterlogged=/.test(s) || /^(kelp|kelp_plant|seagrass|tall_seagrass)$/.test(nm(s)); BX.set(s, b); } return b; }; // LiquidBlockContainer
const isLiquid = (s: string | undefined) => !!s && /^(water|lava)$/.test(nm(s));
/** твёрдое (isSolid, тег blocks_fluid_flow): на нём бесконечный источник, к нему вода не течёт, у отрисовки — не в счёт */
export const solid = (s: string | undefined) => !!s && !isLiquid(s) && !WASHED.has(nm(s));
/** форма для прохода жидкости (коробки −.5….5; null — неизвестна) — без подсказки: смываемое, жидкость и заливаемое пустые, остальное — целый блок */
export type Shape = (x: number, y: number, z: number, s: string | undefined) => number[][] | null;
const defShape: Shape = (_x, _y, _z, s) => !s || isLiquid(s) || WASHED.has(nm(s)) || box(s) ? [] : [[-.5, -.5, -.5, .5, .5, .5]];
const FULL = (b: number[][]) => b.length === 1 && b[0][0] <= -.5 && b[0][1] <= -.5 && b[0][2] <= -.5 && b[0][3] >= .5 && b[0][4] >= .5 && b[0][5] >= .5;

const DIRS: [string, number, number][] = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]]; // порядок как Direction.Plane.HORIZONTAL
const ORD = (dx: number, dz: number) => dz < 0 ? 0 : dz > 0 ? 1 : dx < 0 ? 2 : 3; // Direction.ordinal(): север, юг, запад, восток
const OPP: Record<string, string> = { north: 'south', south: 'north', east: 'west', west: 'east' };
const V: Record<string, number[]> = { north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const NEIGHBOR = ['west', 'east', 'down', 'up', 'north', 'south'], SHAPE_ORDER = ['west', 'east', 'north', 'south', 'down', 'up']; // NeighborUpdater.UPDATE_ORDER, BlockBehaviour.UPDATE_SHAPE_ORDER
export const DROP = { water: 1, lava: 2 }, SLOPE = { water: 4, lava: 2 }, DELAY = { water: 5, lava: 30 };
/** как сильно лава несёт: в Незере втрое сильнее. Один открытый мир — одно число; ставят ядро и страница (client/state.ts) */ export const lava = { push: .0023333333333333335 };
/** лава в Незере: течёт впятеро дальше и втрое быстрее (FAST_LAVA) */ const HOT = { drop: { water: 1, lava: 1 }, slope: { water: 4, lava: 4 }, delay: { water: 5, lava: 10 } }, COLD = { drop: DROP, slope: SLOPE, delay: DELAY };
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z;

/** очереди тиков мира (Level, Э4): тики жидкости — в fluidTicks по типу жидкости, огонь и пузыри — в blockTicks по блоку;
 *  порядок, «один тик на клетку и тип», лимит — как в игре (LevelTicks). Без них — своя простая очередь (тесты Fluids) */
export type FluidSched = {
  fluid(x: number, y: number, z: number, type: string, delay: number): void;
  block(x: number, y: number, z: number, type: string, delay: number): void;
  pending(): boolean;
  list(): [string, number][];
  clear(): void;
};
export class Fluids {
  /** низ мира */ min = 0;
  time = 0;
  ext: FluidSched | null = null;
  private due = new Map<string, number>(); private q = new Map<number, string[]>();
  changed = new Set<string>(); // что поменяла жидкость с прошлого забора (take)
  get: Get; put: (x: number, y: number, z: number, s: string | null) => void; rnd: () => number; shape: Shape;
  constructor(get: Get, put: (x: number, y: number, z: number, s: string | null) => void, rnd = Math.random, shape: Shape = defShape) { this.get = get; this.put = put; this.rnd = rnd; this.shape = shape; }
  private g(x: number, y: number, z: number) { return y < this.min ? 'minecraft:bedrock' : this.get(x, y, z); } // ниже мира — пол
  get busy() { return (this.ext ? this.ext.pending() : this.due.size > 0) || this.fireOn && this.lava.size > 0; } // лава ждёт случайных тиков (может поджечь)
  /** остров Края: на бедроке горит вечно */ inEnd?: (x: number, y: number, z: number) => boolean;
  /** горит ли здесь: огонь только рядом с игроком (правило игры); null — везде */ fireNear: ((x: number, y: number, z: number) => boolean) | null = null;
  /** зажигаются ли рамки: в обычном мире и Незере (inPortalDimension) */ portals = true; private cell = (x: number, y: number, z: number) => this.get(x, y, z);
  /** губка высохла */ onDry?: (x: number, y: number, z: number) => void;
  /** числа течения: в Незере свои */ private pace = COLD; set hell(on: boolean) { this.pace = on ? HOT : COLD; lava.push = on ? .007 : .0023333333333333335; }
  fireOn = true; // огонь (настройка, doFireTick): горит, перекидывается, лава поджигает
  lava = new Map<string, number[]>(); // клетка → x, y, z: разбирать строку каждый тик дорого; клетки лавы, которые видел движок, — им случайные тики
  /** лава в мире, которую движок не видел (загрузили постройку): ей тоже случайные тики */
  seed(keys: Iterable<string>) { for (const k of keys) this.lava.set(k, k.split(',').map(Number)); }
  /** два источника рядом дают третий (water_source_conversion, lava_source_conversion) */ renews = { water: true, lava: false };
  enabled = true; // выключено течение (настройка) — жидкость стоит, губка всё равно впитывает
  /** что запланировано: [клетка, через сколько тиков] — по порядку; сохраняется с постройкой, чтобы течение не замирало после перезагрузки */
  dump(): [string, number][] { if (this.ext) return this.ext.list(); const out: [string, number][] = []; for (const t of [...this.q.keys()].sort((a, b) => a - b)) for (const k of this.q.get(t)!) if (this.due.get(k) === t) out.push([k, t - this.time]); return out; }
  restore(list: [string, number][]) { this.clear(); for (const [k, d] of list) this.schedule(k, Math.max(1, d)); }
  take() { const c = [...this.changed]; this.changed.clear(); return c; }
  clear() { this.due.clear(); this.q.clear(); this.lava.clear(); this.ext?.clear(); }

  /** клетки поменяли снаружи (правка, отмена) — как setBlock в игре: сама клетка (onPlace) и соседи */
  touch(keys: Iterable<string>) { for (const k of keys) { const [x, y, z] = k.split(',').map(Number); this.update(x, y, z); } }

  /** один тик мира: запланированное на этот тик — в том порядке, в каком планировалось */
  step(limit = 65536) {
    this.time++;
    if (this.fireOn && this.lava.size) this.lavaTicks();
    const list = this.q.get(this.time); if (!list) return;
    this.q.delete(this.time);
    let n = 0;
    for (const k of list) {
      if (this.due.get(k) !== this.time) continue; this.due.delete(k);
      if (n++ >= limit) { this.schedule(k, 1); continue; } // слишком много за тик — остаток на следующий
      if (k.startsWith('f|')) { const [x, y, z] = k.slice(2).split(',').map(Number); this.fireTick(x, y, z); continue; }
      if (k.startsWith('b|')) { const [x, y, z] = k.slice(2).split(',').map(Number); this.bubbleTick(x, y, z); continue; }
      const [x, y, z] = k.split(',').map(Number); this.tick(x, y, z);
    }
  }
  /** тик из очереди мира (ext): тип уже сверен с клеткой (Level.tickFluid / tickBlock) */
  runFluid(x: number, y: number, z: number) { this.tick(x, y, z); }
  runBlock(x: number, y: number, z: number, type: string) { if (type === 'fire' || type === 'soul_fire') this.fireTick(x, y, z); else this.bubbleTick(x, y, z); }
  // уже запланирован тик в этой клетке — новый не ставится (как в игре)
  private schedule(k: string, d: number) {
    if (this.ext) {
      if (k[1] === '|') { const [x, y, z] = k.slice(2).split(',').map(Number); this.ext.block(x, y, z, nm(this.get(x, y, z)), d); return; } // огонь, пузыри — тик блока
      const [x, y, z] = k.split(',').map(Number), f = fluidOf(this.get(x, y, z)); if (f) this.ext.fluid(x, y, z, f.src ? f.t : 'flowing_' + f.t, d); return;
    }
    if (this.due.has(k)) return; const t = this.time + d; this.due.set(k, t); let l = this.q.get(t); if (!l) this.q.set(t, l = []); l.push(k); }

  private set(x: number, y: number, z: number, s: string | null) { if (y < this.min) return; this.put(x, y, z, s); this.changed.add(K(x, y, z)); this.update(x, y, z); }

  // Level.setBlock: onPlace самой клетки → neighborChanged соседей (запад, восток, низ, верх, север, юг) → updateShape соседей
  private update(x: number, y: number, z: number) {
    const s = this.get(x, y, z);
    if (s === 'minecraft:sponge') this.sponge(x, y, z); // SpongeBlock.onPlace
    if (s === 'minecraft:wet_sponge' && this.pace === HOT) { this.put(x, y, z, 'minecraft:sponge'); this.changed.add(K(x, y, z)); this.onDry?.(x, y, z); return; } // WetSpongeBlock.onPlace: в Незере сохнет сразу
    this.fireUpdate(x, y, z, s);
    if (!this.enabled) { this.spongesNear(x, y, z, s); return; }
    this.bubbleCheck(x, y, z); this.bubbleCheck(x, y + 1, z); // пузырьковый столб: основание или вода над ним поменялись
    if (isLiquid(s)) this.liquidChanged(x, y, z); else if (s && box(s) && fluidOf(s)) this.schedule(K(x, y, z), this.pace.delay.water); // залили водой — тик воды
    else if (s && /_concrete_powder$/.test(nm(s)) && this.wet(x, y, z)) { this.set(x, y, z, s.replace(/_concrete_powder\b/, '_concrete')); return; } // поставили сухой бетон у воды
    for (const d of NEIGHBOR) { const [dx, dy, dz] = V[d], Y = y + dy; if (Y < this.min) continue; const n = this.get(x + dx, Y, z + dz);
      if (isLiquid(n)) this.liquidChanged(x + dx, Y, z + dz); else if (n === 'minecraft:sponge') this.sponge(x + dx, Y, z + dz); } // SpongeBlock.neighborChanged
    for (const d of SHAPE_ORDER) {
      const [dx, dy, dz] = V[d], X = x + dx, Y = y + dy, Z = z + dz; if (Y < this.min) continue;
      const n = this.get(X, Y, Z); if (!n) continue;
      if (/_concrete_powder$/.test(nm(n))) { if (this.wet(X, Y, Z)) this.set(X, Y, Z, n.replace(/_concrete_powder\b/, '_concrete')); continue; } // ConcretePowderBlock.updateShape
      const f = fluidOf(n); if (!f) continue;
      if (f.box) this.schedule(K(X, Y, Z), this.pace.delay.water); // залитый блок: тик воды при любом соседстве
      else if (f.src || fluidOf(s)?.src) this.schedule(K(X, Y, Z), this.pace.delay[f.t]); // LiquidBlock.updateShape: если источник — он или сосед
    }
  }
  // LiquidBlock.onPlace / neighborChanged: лава может застыть, иначе — тик через задержку жидкости
  liquidChanged(x: number, y: number, z: number) { const f = fluidOf(this.get(x, y, z))!; if (f.t === 'lava' && this.react(x, y, z, f)) return; this.schedule(K(x, y, z), this.pace.delay[f.t]); }
  // SpongeBlock.tryAbsorbWater: обход в ширину от губки (вниз, вверх, север, юг, запад, восток) на 6 шагов, всего до 65 клеток с самой губкой:
  // вода — убрать, залитый блок — осушить, ламинария, водоросли, пузыри — убрать. Что-то впитала — мокрая губка
  private spongesNear(x: number, y: number, z: number, s: string | undefined) { // без течения — только губки (поставили или рядом что-то поменялось)
    if (s === 'minecraft:sponge') this.sponge(x, y, z);
    for (const d of NEIGHBOR) { const [dx, dy, dz] = V[d]; if (y + dy >= this.min && this.get(x + dx, y + dy, z + dz) === 'minecraft:sponge') this.sponge(x + dx, y + dy, z + dz); }
  }
  // ─── ПУЗЫРЬКОВЫЙ СТОЛБ (BubbleColumnBlock) ───
  // вода-источник над песком душ — столб вверх (drag=false), над магмой — вниз (drag=true), до самой поверхности; основание убрали — снова вода.
  // Поставили основание или воду над ним — столб через 20 тиков; пропала опора под столбом — через 5
  private bubbleCheck(x: number, y: number, z: number) {
    if (y < this.min) return; const s = this.get(x, y, z); if (!canColumn(s)) return;
    const want = columnOf(this.g(x, y - 1, z)), col = nm(s!) === 'bubble_column';
    if (col ? want !== s : want !== WSRC) this.schedule('b|' + K(x, y, z), col ? 5 : 20);
  }
  private bubbleTick(x: number, y: number, z: number) {
    if (!canColumn(this.get(x, y, z))) return;
    const col = columnOf(this.g(x, y - 1, z));
    for (let Y = y; canColumn(this.get(x, Y, z)); Y++) if (this.get(x, Y, z) !== col) this.set(x, Y, z, col); // вверх, пока вода или столб
  }
  // ─── ОГОНЬ (FireBlock, BaseFireBlock) и ЛАВА ПОДЖИГАЕТ (LavaFluid.randomTick) ───
  private rint(n: number) { return Math.floor(this.rnd() * n); }
  private canBurn(s: string | undefined) { return flammable(s)[0] > 0; }
  // верх блока целый (isFaceSturdy UP): на нём стоит огонь; ниже нуля — пол сцены
  private sturdyUp(x: number, y: number, z: number) {
    if (y < this.min) return true; const s = this.get(x, y, z), b = this.shape(x, y, z, s) ?? defShape(x, y, z, s); if (FULL(b)) return true;
    const f = b.filter(c => c[4] >= .5 - 1e-6);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const p = -.5 + (i + .5) / 8, q = -.5 + (j + .5) / 8; if (!f.some(c => c[0] <= p && p <= c[3] && c[2] <= q && q <= c[5])) return false; }
    return f.length > 0;
  }
  private validFire(x: number, y: number, z: number) { for (const v of Object.values(V)) if (this.canBurn(this.get(x + v[0], y + v[1], z + v[2]))) return true; return false; }
  private fireSurvives(x: number, y: number, z: number) { return this.sturdyUp(x, y - 1, z) || this.validFire(x, y, z); }
  private soulBase(s: string | undefined) { return !!s && /^minecraft:soul_(sand|soil)$/.test(s); }
  /** какой огонь встаёт в клетку (BaseFireBlock.getState): на песке/почве душ — огонь душ; висит на горючих стенах — со сторонами */
  fireState(x: number, y: number, z: number, age: number) {
    if (this.soulBase(this.g(x, y - 1, z))) return 'minecraft:soul_fire';
    const side = (dx: number, dy: number, dz: number) => this.canBurn(this.get(x + dx, y + dy, z + dz));
    const hang = !this.canBurn(this.g(x, y - 1, z)) && !this.sturdyUp(x, y - 1, z);
    return `minecraft:fire[age=${age},east=${hang && side(1, 0, 0)},north=${hang && side(0, 0, -1)},south=${hang && side(0, 0, 1)},up=${hang && side(0, 1, 0)},west=${hang && side(-1, 0, 0)}]`;
  }
  /** BaseFireBlock.canBePlacedAt + getState (огниво, огненный шар): клетка пустая и огонь в ней держится — какой огонь (age 0), иначе null */
  placeFire(x: number, y: number, z: number) {
    if (this.get(x, y, z)) return null;
    if (this.soulBase(this.g(x, y - 1, z))) return 'minecraft:soul_fire';
    return this.fireSurvives(x, y, z) || this.portals && kindles(this.cell, [x, y, z]) ? this.fireState(x, y, z, 0) : null;
  }
  /** BaseFireBlock.onPlace: огонь внутри пустой рамки — портал; соседям не говорим (флаг 18) */
  gate(x: number, y: number, z: number) { const p = this.portals && unlit(this.cell, [x, y, z]); if (!p) return false; for (const [X, Y, Z] of cells(p)) this.put(X, Y, Z, PORTAL(p.axis)); return true; }
  fireUpdate(x: number, y: number, z: number, s: string | undefined) {
    if (s && /^minecraft:lava\[/.test(s)) this.lava.set(K(x, y, z), [x, y, z]);
    const n0 = s ? nm(s) : '';
    if ((n0 === 'fire' || n0 === 'soul_fire') && this.gate(x, y, z)) return;
    if (n0 === 'fire') { if (!this.fireSurvives(x, y, z)) { this.set(x, y, z, null); return; } if (this.fireOn) this.schedule('f|' + K(x, y, z), 30 + this.rint(10)); } // onPlace
    if (n0 === 'soul_fire' && !this.soulBase(this.g(x, y - 1, z))) { this.set(x, y, z, null); return; }
    for (const d of SHAPE_ORDER) { // updateShape соседнего огня: опора пропала — гаснет, иначе — стороны заново
      const [dx, dy, dz] = V[d], X = x + dx, Y = y + dy, Z = z + dz; if (Y < this.min) continue;
      const n = this.get(X, Y, Z); if (!n) continue; const nn = nm(n);
      if (nn === 'soul_fire' && !this.soulBase(this.g(X, Y - 1, Z))) this.set(X, Y, Z, null);
      if (nn !== 'fire') continue;
      if (!this.fireSurvives(X, Y, Z)) { this.set(X, Y, Z, null); continue; }
      const ns = this.fireState(X, Y, Z, +(/age=(\d+)/.exec(n) || [0, 0])[1]); if (ns !== n) this.set(X, Y, Z, ns);
    }
  }
  /** идёт ли дождь в клетке (Level.isRainingAt) */ rain?: (x: number, y: number, z: number) => boolean;
  private nearRain(x: number, y: number, z: number) { const r = this.rain; return !!r && (r(x, y, z) || r(x - 1, y, z) || r(x + 1, y, z) || r(x, y, z - 1) || r(x, y, z + 1)); }
  private fireTick(x: number, y: number, z: number) {
    const s = this.get(x, y, z); if (!s || nm(s) !== 'fire') return;
    this.schedule('f|' + K(x, y, z), 30 + this.rint(10)); if (!this.fireOn || this.fireNear && !this.fireNear(x, y, z)) return;
    if (!this.fireSurvives(x, y, z)) { this.set(x, y, z, null); return; }
    const infini = /^minecraft:(netherrack|magma_block)$/.test(this.g(x, y - 1, z) || '') || this.g(x, y - 1, z) === 'minecraft:bedrock' && !!this.inEnd?.(x, y, z); // горит вечно
    const age = +(/age=(\d+)/.exec(s) || [0, 0])[1]; if (!infini && this.nearRain(x, y, z) && this.rnd() < .2 + age * .03) { this.set(x, y, z, null); return; } // дождь гасит
    const na = Math.min(15, age + (this.rint(3) >> 1));
    if (na !== age) { this.put(x, y, z, s.replace(/age=\d+/, 'age=' + na)); this.changed.add(K(x, y, z)); } // без обновления соседей (флаг 260)
    if (!infini) {
      if (!this.validFire(x, y, z)) { if (!this.sturdyUp(x, y - 1, z) || age > 3) this.set(x, y, z, null); return; } // гореть нечему — гаснет
      if (age === 15 && this.rint(4) === 0 && !this.canBurn(this.g(x, y - 1, z))) { this.set(x, y, z, null); return; }
    }
    for (const [dx, dy, dz, c] of [[1, 0, 0, 300], [-1, 0, 0, 300], [0, -1, 0, 250], [0, 1, 0, 250], [0, 0, -1, 300], [0, 0, 1, 300]]) this.burnOut(x + dx, y + dy, z + dz, c, age);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 4; dy++) { // перекидывается: до 1 в стороны, до 4 вверх
      if (!dx && !dy && !dz) continue;
      const X = x + dx, Y = y + dy, Z = z + dz, rate = 100 + (dy > 1 ? (dy - 1) * 100 : 0), io = this.igniteAt(X, Y, Z);
      if (io <= 0) continue;
      const odds = Math.floor((io + 40 + 2 * 7) / (age + 30)); // сложность «нормальная»
      if (odds > 0 && this.rint(rate) <= odds && !this.nearRain(X, Y, Z)) this.set(X, Y, Z, this.fireState(X, Y, Z, Math.min(15, age + (this.rint(5) >> 2))));
    }
  }
  private igniteAt(x: number, y: number, z: number) { if (y < this.min || this.get(x, y, z)) return 0; let o = 0; for (const v of Object.values(V)) o = Math.max(o, flammable(this.get(x + v[0], y + v[1], z + v[2]))[0]); return o; }
  private burnOut(x: number, y: number, z: number, chance: number, age: number) { // сосед выгорает: иногда сам становится огнём, чаще — пропадает
    if (y < this.min) return; const odds = flammable(this.get(x, y, z))[1];
    if (this.rint(chance) < odds) this.set(x, y, z, this.rint(age + 10) < 5 && !this.rain?.(x, y, z) ? this.fireState(x, y, z, Math.min(age + (this.rint(5) >> 2), 15)) : null);
  }
  // случайные тики: в игре — 3 на секцию 16³ за тик, то есть каждой клетке лавы шанс 3/4096 за тик
  /** кусок засыпает: его лаву больше не трогать */
  forget(mine: (k: string) => boolean) { for (const k of this.lava.keys()) if (mine(k)) this.lava.delete(k); this.pool = []; }
  private pool: string[] = []; private poolT = 0;
  /** лава ли в клетке — по номеру состояния (даёт ядро): пока клеток лавы мало, спрашивают каждую каждый тик */ molten?: (x: number, y: number, z: number) => boolean;
  private lavaTicks() {
    if (this.lava.size > 500) { // лавы под землёй много (в джунглях — до четырёх тысяч клеток, бывает и больше): не бросать жребий каждой, а взять столько случайных, скольким выпало бы
      if (!this.pool.length || this.time - this.poolT > 200) { this.pool = [...this.lava.keys()]; this.poolT = this.time; } const m = this.pool.length * 3 / 4096;
      for (let n = Math.floor(m) + (this.rnd() < m % 1 ? 1 : 0); n > 0; n--) { const k = this.pool[Math.floor(this.rnd() * this.pool.length)], [x, y, z] = k.split(',').map(Number); if (/^minecraft:lava\[/.test(this.get(x, y, z) ?? '')) this.lavaTick(x, y, z); else this.lava.delete(k); } return; }
    for (const e of this.lava) { const p = e[1], x = p[0], y = p[1], z = p[2];
      if (!(this.molten ? this.molten(x, y, z) : this.get(x, y, z)?.startsWith('minecraft:lava['))) { this.lava.delete(e[0]); continue; }
      if (this.rnd() < 3 / 4096) this.lavaTick(x, y, z);
    }
  }
  /** LavaFluid.randomTick: вверх на 1–2 блока наискосок — в воздух с горючим рядом; или рядом на уровне лавы — поджечь горючий блок сверху */
  lavaTick(x: number, y: number, z: number) {
    if (this.fireNear && !this.fireNear(x, y, z)) return;
    const passes = this.rint(3);
    if (passes > 0) {
      let X = x, Y = y, Z = z;
      for (let i = 0; i < passes; i++) {
        X += this.rint(3) - 1; Y++; Z += this.rint(3) - 1;
        const s = this.get(X, Y, Z);
        if (!s) { if (Object.values(V).some(v => this.canBurn(this.get(X + v[0], Y + v[1], Z + v[2])))) { this.set(X, Y, Z, this.fireState(X, Y, Z, 0)); return; } }
        else if (solid(s)) return;
      }
    } else for (let i = 0; i < 3; i++) {
      const X = x + this.rint(3) - 1, Z = z + this.rint(3) - 1;
      if (!this.get(X, y + 1, Z) && this.canBurn(this.get(X, y, Z))) this.set(X, y + 1, Z, this.fireState(X, y + 1, Z, 0));
    }
  }
  private absorbing = false;
  private sponge(x: number, y: number, z: number) {
    if (this.absorbing) return; this.absorbing = true;
    const q: number[][] = [[x, y, z, 0]], seen = new Set<string>(); let n = 0, i = 0;
    while (i < q.length) {
      const [X, Y, Z, d] = q[i++], k = K(X, Y, Z); if (seen.has(k)) continue; seen.add(k);
      if (k !== K(x, y, z)) {
        const s = Y < this.min ? undefined : this.get(X, Y, Z), f = fluidOf(s); if (!f || f.t !== 'water') continue;
        this.set(X, Y, Z, /waterlogged=true/.test(s!) ? s!.replace('waterlogged=true', 'waterlogged=false') : null);
      }
      if (++n >= 65) break;
      if (d < 6) for (const v of [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]) q.push([X + v[0], Y + v[1], Z + v[2], d + 1]);
    }
    this.absorbing = false;
    if (n > 1) this.set(x, y, z, 'minecraft:wet_sponge');
  }
  private wet(x: number, y: number, z: number) { return [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].some(([dx, dy, dz]) => fluidOf(this.get(x + dx, y + dy, z + dz))?.t === 'water'); }
  // LiquidBlock.shouldSpreadLiquid: вода сверху или сбоку — обсидиан (источник) или булыжник; почва душ снизу и синий лёд рядом — базальт
  private react(x: number, y: number, z: number, f: Fl) {
    const soul = nm(this.g(x, y - 1, z) || '') === 'soul_soil';
    for (const [dx, dy, dz] of [[0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]) {
      const n = this.get(x + dx, y + dy, z + dz);
      if (fluidOf(n)?.t === 'water') { this.set(x, y, z, f.src ? 'minecraft:obsidian' : 'minecraft:cobblestone'); this.onFizz?.(x, y, z); return true; }
      if (soul && n && nm(n) === 'blue_ice') { this.set(x, y, z, 'minecraft:basalt[axis=y]'); this.onFizz?.(x, y, z); return true; }
    }
    return false;
  }

  // FlowingFluid.tick. Задержка «лава поднимается — вчетверо дольше» в игре не срабатывает: setBlock уже поставил тик через onPlace
  private tick(x: number, y: number, z: number) {
    let f = fluidOf(this.get(x, y, z)); if (!f) return;
    if (!f.src) {
      const nf = this.newLiquid(x, y, z, f.t), delay = this.spreadDelay(x, y, z, f, nf);
      if (!nf) { this.set(x, y, z, null); f = null; }
      else if (!same(nf, f)) { this.set(x, y, z, stateOf(nf)); this.schedule(K(x, y, z), delay); f = nf; }
    }
    if (f) this.spread(x, y, z, f);
  }
  private spreadDelay(x: number, y: number, z: number, cur: Fl, next: Fl | null) {
    let d = this.pace.delay[cur.t];
    if (cur.t === 'lava' && next && !cur.fall && !next.fall && next.a / 9 > this.height(x, y, z, cur) && Math.floor(this.rnd() * 4) !== 0) d *= 4;
    return d;
  }

  // canPassThroughWall: сквозь целый блок — нет; иначе — если общая грань двух форм не закрыта целиком
  private wall(d: string, x: number, y: number, z: number, s: string | undefined, X: number, Y: number, Z: number, t: string | undefined) {
    const b = this.shape(X, Y, Z, t) ?? defShape(X, Y, Z, t); if (FULL(b)) return false;
    const a = this.shape(x, y, z, s) ?? defShape(x, y, z, s); if (FULL(a)) return false;
    if (!a.length && !b.length) return true;
    const ax = d === 'east' || d === 'west' ? 0 : d === 'up' || d === 'down' ? 1 : 2, pos = V[d][ax] > 0, u = (ax + 1) % 3, w = (ax + 2) % 3;
    // грань: у своей формы — коробки, касающиеся стороны d; у соседа — касающиеся противоположной
    const face = [...a.filter(c => pos ? c[ax + 3] >= .5 - 1e-6 : c[ax] <= -.5 + 1e-6), ...b.filter(c => pos ? c[ax] <= -.5 + 1e-6 : c[ax + 3] >= .5 - 1e-6)];
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const p = -.5 + (i + .5) / 16, q = -.5 + (j + .5) / 16;
      if (!face.some(c => c[u] <= p && p <= c[u + 3] && c[w] <= q && q <= c[w + 3])) return true; } // есть щель
    return false;
  }
  private at(x: number, y: number, z: number, d: string): [number, number, number, string | undefined] { const [dx, dy, dz] = V[d]; return [x + dx, y + dy, z + dz, this.g(x + dx, y + dy, z + dz)]; }

  // FlowingFluid.getNewLiquid: какой жидкость должна стать в клетке по соседям
  newLiquid(x: number, y: number, z: number, t: Fl['t']): Fl | null {
    const s = this.get(x, y, z); let max = 0, srcs = 0;
    for (const [d] of DIRS) { const [X, Y, Z, n] = this.at(x, y, z, d), nf = fluidOf(n);
      if (nf && nf.t === t && this.wall(d, x, y, z, s, X, Y, Z, n)) { if (nf.src) srcs++; max = Math.max(max, nf.a); } }
    if (srcs >= 2 && this.renews[t]) { const b = this.g(x, y - 1, z), bf = fluidOf(b); if (solid(b) || bf && bf.t === t && bf.src) return source(t); }
    const [X, Y, Z, u] = this.at(x, y, z, 'up'), uf = fluidOf(u);
    if (uf && uf.t === t && this.wall('up', x, y, z, s, X, Y, Z, u)) return flowing(t, 8, true);
    const k = max - this.pace.drop[t]; return k <= 0 ? null : flowing(t, k);
  }
  private canHoldAny(s: string | undefined) { return !s || box(s) || WASHED.has(nm(s)); }
  private canHoldSpecific(s: string | undefined, f: Fl | null) { return !s || !box(s) ? true : !!f && f.t === 'water' && f.src && /waterlogged=false/.test(s); }
  private canMaybePass(t: Fl['t'], x: number, y: number, z: number, d: string) {
    const [X, Y, Z, n] = this.at(x, y, z, d), f = fluidOf(n);
    return !(f && f.t === t && f.src) && this.canHoldAny(n) && this.wall(d, x, y, z, this.get(x, y, z), X, Y, Z, n);
  }
  // FluidState.canBeReplacedWith: в пустое — можно; воду заменяет только лава сверху; лаву (не ниже 4/9) — вода
  private replaceable(x: number, y: number, z: number, by: Fl['t'], down: boolean) {
    const f = fluidOf(this.get(x, y, z)); if (!f) return true;
    if (f.t === 'water') return down && by !== 'water';
    return this.height(x, y, z, f) >= 4 / 9 && by === 'water';
  }
  /** высота жидкости в клетке (0…1): над ней та же — до верха; иначе количество / 9 */
  height(x: number, y: number, z: number, f = fluidOf(this.get(x, y, z))) { if (!f) return 0; const u = fluidOf(this.get(x, y + 1, z)); return u && u.t === f.t ? 1 : f.a / 9; }
  // isWaterHole: под клеткой та же жидкость или туда можно течь
  private holeC: Map<number, boolean> | null = null; // как SpreadContext.holeCache: в одном getSpread ямка в клетке считается один раз
  private hole(t: Fl['t'], x: number, y: number, z: number) {
    if (!this.holeC) return this.hole0(t, x, y, z);
    const k = pack(x, y, z); let v = this.holeC.get(k); if (v === undefined) { v = this.hole0(t, x, y, z); this.holeC.set(k, v); } return v;
  }
  private hole0(t: Fl['t'], x: number, y: number, z: number) {
    if (y - 1 < this.min) return false;
    const b = this.get(x, y - 1, z); if (!this.wall('down', x, y, z, this.get(x, y, z), x, y - 1, z, b)) return false;
    const bf = fluidOf(b); return bf && bf.t === t ? true : this.canHoldAny(b) && this.canHoldSpecific(b, flowing(t, 1));
  }

  private spread(x: number, y: number, z: number, f: Fl) {
    const t = f.t;
    if (y - 1 >= this.min && this.canMaybePass(t, x, y, z, 'down')) {
      const b = this.get(x, y - 1, z), nf = this.newLiquid(x, y - 1, z, t);
      if (this.replaceable(x, y - 1, z, nf ? nf.t : t, true) && this.canHoldSpecific(b, nf)) {
        this.spreadTo(x, y - 1, z, true, nf);
        if (this.sources(x, y, z, t) >= 3) this.sides(x, y, z, f);
        return;
      }
    }
    if (f.src || !this.hole(t, x, y, z)) this.sides(x, y, z, f);
  }
  private sources(x: number, y: number, z: number, t: Fl['t']) { let n = 0; for (const [, dx, dz] of DIRS) { const o = fluidOf(this.get(x + dx, y, z + dz)); if (o && o.t === t && o.src) n++; } return n; }
  private sides(x: number, y: number, z: number, f: Fl) {
    const i = f.fall ? 7 : f.a - this.pace.drop[f.t]; if (i <= 0) return;
    for (const [dx, dz, nf] of this.getSpread(x, y, z, f.t)) this.spreadTo(x + dx, y, z + dz, false, nf);
  }
  // FlowingFluid.getSpread: в какие стороны течь — к ближайшей ямке (поиск на SLOPE клеток); ямки нет — во все свободные стороны
  private getSpread(x: number, y: number, z: number, t: Fl['t']) {
    this.holeC = new Map(); try { return this.getSpread0(x, y, z, t); } finally { this.holeC = null; }
  }
  private getSpread0(x: number, y: number, z: number, t: Fl['t']) {
    let best = 1000; let out: [number, number, Fl | null][] = [];
    for (const [d, dx, dz] of DIRS) {
      if (!this.canMaybePass(t, x, y, z, d)) continue;
      const X = x + dx, Z = z + dz, s = this.get(X, y, Z), nf = this.newLiquid(X, y, Z, t);
      if (!this.canHoldSpecific(s, nf)) continue;
      const j = this.hole(t, X, y, Z) ? 0 : this.slope(t, X, y, Z, 1, OPP[d]);
      if (j < best) out = [];
      if (j <= best) { if (this.replaceable(X, y, Z, nf ? nf.t : t, false)) out.push([dx, dz, nf]); best = j; }
    }
    // выбор — по кругу (С, В, Ю, З), а течь — в порядке номеров сторон (EnumMap: С, Ю, З, В): от этого зависит, чей тик раньше
    return out.sort((a, b) => ORD(a[0], a[1]) - ORD(b[0], b[1]));
  }
  private slope(t: Fl['t'], x: number, y: number, z: number, depth: number, from: string): number {
    let best = 1000;
    for (const [d, dx, dz] of DIRS) {
      if (d === from) continue;
      const X = x + dx, Z = z + dz;
      if (!this.canMaybePass(t, x, y, z, d) || !this.canHoldSpecific(this.get(X, y, Z), flowing(t, 1))) continue;
      if (this.hole(t, X, y, Z)) return depth;
      if (depth < this.pace.slope[t]) best = Math.min(best, this.slope(t, X, y, Z, depth + 1, OPP[d]));
    }
    return best;
  }
  private spreadTo(x: number, y: number, z: number, down: boolean, nf: Fl | null) {
    const s = this.get(x, y, z);
    if (down && nf?.t === 'lava' && fluidOf(s)?.t === 'water') { if (isLiquid(s)) this.set(x, y, z, 'minecraft:stone'); this.onFizz?.(x, y, z); return; } // лава в воду — камень
    if (s && box(s)) { if (nf && nf.t === 'water' && nf.src && /waterlogged=false/.test(s)) this.set(x, y, z, s.replace('waterlogged=false', 'waterlogged=true')); return; }
    if (s && nf?.t === 'water') this.onWash?.(x, y, z, s); else if (s && nf?.t === 'lava' && !isLiquid(s)) this.onFizz?.(x, y, z); // WaterFluid.beforeDestroyingBlock: смытое роняет добычу (лава — только шипит)
    this.set(x, y, z, nf ? stateOf(nf) : null);
  }
  /** вода смыла блок (Core: добыча) */
  /** лава зашипела (levelEvent 1501) */
  onFizz?: (x: number, y: number, z: number) => void;
  onWash?: (x: number, y: number, z: number, s: string) => void;
}
export { corners, flowVec } from './flow.ts';
