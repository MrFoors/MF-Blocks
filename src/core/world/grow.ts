// Рост растений — как в Minecraft Java 26.3 (случайные тики: ServerLevel.tickChunk, randomTickSpeed; CropBlock, BeetrootBlock,
// TorchflowerCropBlock, StemBlock, FarmlandBlock, SugarCaneBlock, CactusBlock, NetherWartBlock, SweetBerryBushBlock, CocoaBlock,
// GrowingPlantHeadBlock: ламинария, плачущие и вьющиеся лианы, пещерные лианы).
// Случайный тик: каждый тик в каждом куске 16×16×16 выбирается speed случайных клеток (по умолчанию 3) — значит, у каждого блока
// шанс speed/4096 за тик. Здесь храним только блоки, которым тики нужны, и бросаем жребий для каждого — шансы те же.
// Свет (растениям нужен ≥ 9) — как в support.ts: небо или источник рядом; дождь мочит пашню (rain).
// BambooStalkBlock, BambooSaplingBlock: бамбук до 16 блоков, листья и толщина — как в игре.
// Саженцы → деревья (SaplingBlock: 1 из 7 при свете ≥ 9 — стадия, потом дерево; trees.ts).
// Дёрн и мицелий (SpreadingSnowyBlock): накрыли — через время земля; светло и рядом открытая земля — зарастает.
// Медь, аметист, лоза, грибы, хорус, кувшинница — aging.ts.
import { parse, str } from './blocks.ts';
import { airy, bright, survives } from './support.ts';
import { growTree, SAPLINGS } from './trees.ts';
import { age as grows, ages, pitcher, type Ager, type Dice } from './aging.ts';

const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z, P = (k: string) => k.split(',').map(Number);
type Get = (x: number, y: number, z: number) => string | undefined;
const CROPS: Record<string, number> = { wheat: 7, carrots: 7, potatoes: 7, beetroots: 3, torchflower_crop: 1 }; // CropBlock: последний возраст
const HEADS: Record<string, [number, number]> = { kelp: [1, .14], twisting_vines: [1, .1], weeping_vines: [-1, .1], cave_vines: [-1, .1] }; // куда растёт, шанс
const SAND = /^(sand|red_sand|suspicious_sand|suspicious_red_sand)$/;
const SUBSTRATE = /^(dirt|coarse_dirt|rooted_dirt|mud|muddy_mangrove_roots|moss_block|pale_moss_block|grass_block|podzol|mycelium)$/; // substrate_overworld
const MAINTAINS = /^(wheat|carrots|potatoes|beetroots|torchflower_crop|torchflower|pitcher_crop|pumpkin_stem|melon_stem|attached_pumpkin_stem|attached_melon_stem|moving_piston|[a-z_]+_fence_gate)$/;
/** вода в клетке (FluidState воды): вода, затопленный блок, водоросли, пузыри */
import { info, sturdy } from './game.ts';
import { decays } from './leaves.ts';
import { GROW, drip, grown } from './drip.ts';
import { MOSS_REPLACEABLE } from './gen/items.ts';
type Lit = (x: number, y: number, z: number, sky: boolean) => number;
export const wet = (s: string | undefined) => !!s && (/^minecraft:(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b/.test(s) || s.includes('waterlogged=true'));

/** нужен ли блоку случайный тик (isRandomlyTicking) */
export const ticks = (s: string | undefined) => { if (!s) return false; let v = tickOf.get(s); if (v === undefined) tickOf.set(s, v = ticks1(s)); return v; }; const tickOf = new Map<string, boolean>(); // состояние одно — ответ один: разбирать строку каждый раз незачем
function ticks1(s: string) {
  const { name: n, props: p } = parse(s), age = +p.age || 0;
  if (n in CROPS) return age < CROPS[n];
  if (n in HEADS) return age < 25;
  if (n === 'nether_wart' || n === 'sweet_berry_bush') return age < 3; if (n === 'nether_portal') return true;
  if (n === 'cocoa') return age < 2;
  if (n === 'bamboo') return p.stage !== '1';
  if (n === 'mangrove_propagule' && p.hanging === 'true') return age < 4; // висящий росток только взрослеет
  if (n === 'bamboo_sapling' || SAPLINGS.test(n)) return true;
  if (n === 'ice' || n === 'snow') return true; // тают от света (IceBlock, SnowLayerBlock)
  if (n === 'turtle_egg') return true;
  if (n === 'pointed_dripstone') return p.vertical_direction === 'down';
  if (p.persistent) return decays(s);
  if (ages(n, p)) return true;
  return n === 'farmland' || n === 'sugar_cane' || n === 'cactus' || n === 'pumpkin_stem' || n === 'melon_stem';
}

const TURF = /^minecraft:(grass_block|mycelium)\b/, DIRT = 'minecraft:dirt', SNOW = /^minecraft:(snow|snow_block|powder_snow)\b/;
/** дёрн, мицелий, земля — за ними следит Growth.soil */ export const earthy = (s: string | undefined) => { if (!s) return false; let v = earthOf.get(s); if (v === undefined) earthOf.set(s, v = s === DIRT || TURF.test(s) || NYLIUM.test(s)); return v; }; const earthOf = new Map<string, boolean>(); const NYLIUM = /^minecraft:(crimson|warped)_nylium\b/;
/** 1 — нужен случайный тик, 2 — земля, дёрн или нилий, 4 — земля, 8 — дёрн, 16 — трава под ним жива (airy), 32 — вода, 64 — нилий */
export const sortOf = (s: string | undefined) => (ticks(s) ? 1 : 0) | (earthy(s) ? 2 : 0) | (s === DIRT ? 4 : 0) | (s && TURF.test(s) ? 8 : 0) | (airy(s) ? 16 : 0) | (wet(s) ? 32 : 0) | (s && NYLIUM.test(s) ? 64 : 0);
const AIRS = /^minecraft:(air|cave_air|void_air)$/;
const MOSS_REP = new Set(MOSS_REPLACEABLE);
/** опора растений: supports_vegetation (трава) и supports_azalea (азалия) — земля, мох, глина… */
const VEG_ON = /^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|pale_moss_block|mud|muddy_mangrove_roots|farmland)$/;
const AZALEA_ON = /^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|pale_moss_block|mud|muddy_mangrove_roots|farmland|clay)$/;
const sturdyUp = (s: string) => { const i = info(s); return !!i && sturdy(i, 'up'); };
/** порядок обхода java.util.HashSet<BlockPos>: корзина (hash ^ hash>>>16) & (размер − 1), внутри — по порядку добавления */
export function javaHashOrder<T extends [number, number, number]>(list: T[]): T[] {
  let cap = 16; while (list.length > cap * .75) cap *= 2;
  const idx = (p: T) => { const h = (Math.imul(p[1] + Math.imul(p[2], 31), 31) + p[0]) | 0; return ((h ^ (h >>> 16)) & (cap - 1)) >>> 0; };
  return list.map((p, i) => [p, idx(p), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([p]) => p);
}
/** Набор и он же подряд: пропустить тысячу клеток — один шаг, а не тысяча. Порядок — как у набора; подряд — заново, только когда набор поменялся */
class Row extends Set<string> {
  private row: string[] | null = null;
  get all() { return this.row ??= [...this]; }
  add(k: string) { const n = this.size; super.add(k); if (this.size !== n) this.row = null; return this; }
  delete(k: string) { const was = super.delete(k); if (was) this.row = null; return was; }
  clear() { super.clear(); this.row = null; }
}
export class Growth {
  /** идёт ли дождь в клетке (Level.isRainingAt) */ rain?: (x: number, y: number, z: number) => boolean;
  speed = 3; // правило игры randomTickSpeed; 0 — растения не растут
  /** накрытый дёрн и открытая земля: где есть чему меняться. Полей бывает на десятки тысяч клеток, поэтому не бросаем жребий каждой, а берём столько случайных, сколько в среднем выпало бы */
  private soil: string[] = []; private inSoil = new Set<string>();
  private list = new Row(); private changed = new Set<string>();
  /** низ мира */ min = 0;
  private get: Get; private put: (x: number, y: number, z: number, s: string | null) => void; private rnd: () => number; private top: () => number;
  /** свет клетки, 0…15: с небом или только от блоков (world/light.ts); нет — ищем сами (тесты без ядра) */ private lit?: Lit;
  constructor(get: Get, put: (x: number, y: number, z: number, s: string | null) => void, rnd: () => number, top: () => number, lit?: Lit) { this.lit = lit; this.get = get; this.put = put; this.rnd = rnd; this.top = top; }
  get busy() { return this.speed > 0 && this.list.size + this.soil.length > 0; }
  /** клетки поменялись: тем, кому нужны тики, — в список */
  touch(keys: Iterable<string>) { let n = 0; for (const k of keys) { const [x, y, z] = P(k); if (ticks(this.get(x, y, z))) this.list.add(k); this.earth(x, y, z); this.earth(x, y - 1, z); if (n++ < 2000) this.around(x, y, z); } } // ponytail: огромная правка — соседнюю землю не ищем, зарастёт после следующей правки рядом
  /** то же для проснувшегося куска: клетки подряд x, y, z — без строк (в куске их десятки тысяч, а в списки попадает малая часть) */
  seed(c: number[], /** у скольких первых смотреть и землю вокруг */ near = 2000) { const f = this.sort; for (let i = 0; i < c.length; i += 3) { const x = c[i], y = c[i + 1], z = c[i + 2], a = f ? f(x, y, z) : 255; if (f ? a & 1 : ticks(this.get(x, y, z))) this.list.add(K(x, y, z)); if (!f || this.apt(a, f(x, y + 1, z))) this.earth(x, y, z); if (!f || this.apt(f(x, y - 1, z), a)) this.earth(x, y - 1, z); if (i < near * 3 && (!f || a & 8)) this.around(x, y, z); } }
  /** чем занят блок в клетке, по номеру состояния (sortOf) — даёт ядро: проснувшемуся куску надо спросить десятки тысяч клеток, почти все — земля под землёй */ sort?: (x: number, y: number, z: number) => number;
  /** то же, что проверка в earth: клетке s под over есть чему меняться. Нилий — через earth */
  private apt(s: number, over: number) { return !!(s & 2) && (!!(s & 64) || !!(s & 4) === (!!(over & 16) && (!(s & 4) || !(over & 32)))); }
  /** клетка с землёй или дёрном: есть ли ей чему меняться */
  earth(x: number, y: number, z: number) { const s = this.get(x, y, z); if (!earthy(s) || (s === DIRT) !== this.open(x, y, z, s!)) return; const k = K(x, y, z); if (!this.inSoil.has(k)) { this.inSoil.add(k); this.soil.push(k); } }
  /** canStayAlive; земле ещё и не под водой (canPropagate) */
  private open(x: number, y: number, z: number, s: string) { const over = this.get(x, y + 1, z); if (NYLIUM.test(s)) return /^minecraft:water\b/.test(over ?? '') || !/^minecraft:snow\b/.test(over ?? '') && airy(over); /* NyliumBlock.canBeNylium: под водой жив, под снегом — нет */ return airy(over) && (s !== DIRT || !wet(over)); }
  /** появился живой дёрн — открытая земля, до которой он достаёт */
  private around(x: number, y: number, z: number) { const s = this.get(x, y, z); if (!s || !TURF.test(s) || !this.open(x, y, z, s)) return; for (let a = -1; a <= 1; a++) for (let b = -3; b <= 1; b++) for (let c = -1; c <= 1; c++) if (this.get(x + a, y + b, z + c) === DIRT) this.earth(x + a, y + b, z + c); }
  /** случайные тики дёрна: сам дёрн — speed / 4096 за тик; земле — вчетверо чаще (у дёрна 4 попытки по 45 клеткам вокруг): берём одну из 45, где мог стоять дёрн */
  private stepSoil() {
    const m = this.soil.length * 4 * this.speed / 4096; for (let n = Math.floor(m) + (this.rnd() < m % 1 ? 1 : 0); n > 0 && this.soil.length; n--) {
      const i = this.int(this.soil.length), k = this.soil[i], [x, y, z] = P(k), s = this.get(x, y, z), out = () => { this.inSoil.delete(k); const l = this.soil.pop()!; if (i < this.soil.length) this.soil[i] = l; };
      if (!earthy(s) || (s === DIRT) !== this.open(x, y, z, s!)) { out(); continue; }
      if (s !== DIRT) { if (this.int(4) === 0) { out(); this.set(x, y, z, NYLIUM.test(s!) ? 'minecraft:netherrack' : DIRT); } continue; } // нилий под блоком — незерак (NyliumBlock)
      const from = (a: number, b: number, c: number) => { const q = this.get(x - a, y - b, z - c); return q && TURF.test(q) && this.open(x - a, y - b, z - c, q) ? q : null; }, a = this.int(3) - 1, b = this.int(5) - 3, c = this.int(3) - 1, q = from(a, b, c);
      if (q && this.light(x - a, y - b + 1, z - c, 9)) { out(); this.set(x, y, z, `${q.split('[')[0]}[snowy=${SNOW.test(this.get(x, y + 1, z) ?? '')}]`); this.around(x, y, z); continue; } // ponytail: ночью в игре не растёт — часов в мире нет
      let any = false; for (let a = -1; a <= 1 && !any; a++) for (let b = -3; b <= 1 && !any; b++) for (let c = -1; c <= 1 && !any; c++) any = !!from(a, b, c); if (!any) out(); // дёрна рядом нет — ждать нечего (появится — around)
    }
  }
  /** кусок засыпает: его растения и землю больше не трогать */
  forget(mine: (k: string) => boolean) { for (const k of this.list) if (mine(k)) this.list.delete(k); this.soil = this.soil.filter(k => !mine(k) || !this.inSoil.delete(k)); }
  clear() { this.soil = []; this.inSoil.clear(); this.list.clear(); this.changed.clear(); }
  take() { const c = [...this.changed]; this.changed.clear(); return c; }
  private set(x: number, y: number, z: number, s: string | null) { const k = K(x, y, z); this.put(x, y, z, s); this.changed.add(k); if (ticks(s || undefined)) this.list.add(k); }
  /** чьё случайное: удобряет житель — его же (level.random в его тик) */ private own: { int(n: number): number } | null = null;
  private int(n: number) { return this.own ? this.own.int(n) : Math.floor(this.rnd() * n); }
  /** сверка со сценой: ленты случайного из записи игры (TapeRandom) — [что, x, y, z, [[вид, число]…]] */
  tapes: [string, number, number, number, [string, number][]][] | null = null;
  private tp: [string, number][] | null = null;
  /** случайное по видам, как RandomSource: nextInt(n), nextFloat — из ленты, если есть */
  private rI(n: number) { const t = this.tp?.shift(); return t ? t[1] : this.int(n); }
  private rF() { const t = this.tp?.shift(); return t ? t[1] : Math.fround(this.rnd()); }
  /** костная мука ставит блоки флагом 2 (пятно мха: без оповещения соседей, только формы) */
  quiet = false;
  /** один тик игры */
  /** за дальностью симуляции не растёт */ far?: (x: number, z: number) => boolean;
  step() {
    if (this.soil.length) this.stepSoil(); const ch = this.speed / 4096, whole = Math.floor(ch), part = ch - whole;
    // обычная скорость: каждому растению — свой жребий, но бросаем сразу «сколько пропустить» (то же распределение). В новых мирах растений тысячи: перебор с разбором
    // каждого занимал на телефоне 18 мс из 50 (замер пользователя 2026-12-25)
    let who: Iterable<string>; if (whole || !part) who = [...this.list]; else { const l: string[] = [], q = Math.log(1 - part), gap = () => Math.floor(Math.log(1 - this.rnd()) / q); for (let i = gap(); i < this.list.size; i += gap() + 1) l.push(this.list.all[i]); who = l; }
    for (const k of who) {
      const [x, y, z] = P(k), s = this.get(x, y, z); if (this.far?.(x, z)) continue;
      if (!ticks(s)) { this.list.delete(k); continue; }
      for (let n = whole || !part ? whole + (part && this.rnd() < part ? 1 : 0) : 1; n > 0; n--) { const c = this.get(x, y, z); if (!ticks(c)) break; this.randomTick(x, y, z, c!); }
    }
  }
  private light(x: number, y: number, z: number, need: number, sky = true) { return this.lit ? this.lit(x, y, z, sky) >= need : bright((a, b, c) => this.get(x + a, y + b, z + c), y - this.min, this.top() - this.min, need, sky); }
  /** CropBlock.getGrowthSpeed: пашня под ним (мокрая — втрое), такие же посевы рядом — вдвое медленнее (сажайте рядами) */
  private speedOf(x: number, y: number, z: number, n: string) {
    let sp = 1;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      const b = this.get(x + a, y - 1, z + c); let v = 0;
      if (b && parse(b).name === 'farmland') v = (+parse(b).props.moisture || 0) > 0 ? 3 : 1;
      if (a || c) v /= 4; sp += v;
    }
    const is = (a: number, c: number) => { const s = this.get(x + a, y, z + c); return !!s && parse(s).name === n; };
    if ((is(-1, 0) || is(1, 0)) && (is(0, -1) || is(0, 1))) sp /= 2;
    else if (is(-1, -1) || is(1, -1) || is(1, 1) || is(-1, 1)) sp /= 2;
    return sp;
  }
  /** яйца черепахи: шанс треснуть за случайный тик; лопнули — сколько черепашат */
  hatch: () => number = () => .002; onHatch: ((x: number, y: number, z: number, n: number, s: string) => void) | null = null;
  /** случайный тик портала */ onPortal: ((x: number, y: number, z: number) => void) | null = null;
  /** листва опала — добыча */ onDecay: ((x: number, y: number, z: number, s: string) => void) | null = null;
  /** сосулька капает (drip.ts): v — случайное число */
  drip(x: number, y: number, z: number, v: number) { const d = drip(this.get, [x, y, z], v); if (!d) return; if ('clay' in d) { if (!this.arid?.(...d.clay)) this.set(...d.clay, 'minecraft:clay'); } else this.onDrip?.(...d.pot, d.delay); }
  /** растёт сама или сталагмит под ней */
  stalk(x: number, y: number, z: number, down: boolean) { for (const c of grown(this.get, [x, y, z], down, this.min)) this.set(...c); }
  /** вода здесь испаряется (WATER_EVAPORATES) */ arid: ((x: number, y: number, z: number) => boolean) | null = null;
  /** капля полетела в котёл: долетит через delay тиков */ onDrip: ((x: number, y: number, z: number, delay: number) => void) | null = null;
  /** сверка со сценой: случайное — от зерна, как в игре */ dice: Dice | null = null;
  /** сундук открыт (медный не зеленеет) */ ajar: (x: number, y: number, z: number) => boolean = () => false; /** хорус вырос, засох */ onSound: ((x: number, y: number, z: number, ev: string) => void) | null = null;
  /** глазалия: ночь ли, тик соседке, раскрылась */ night: Ager['night'] = () => false; later: Ager['wait'] = () => { }; bloomed: Ager['bloomed'] = () => { };
  private own_: Dice = { int: n => this.int(n), float: () => Math.fround(this.rnd()), double: () => this.rnd(), bool: () => this.rnd() < .5 };
  private get ager(): Ager { return { get: this.get, set: (x, y, z, s) => { this.set(x, y, z, s); if (s?.startsWith('minecraft:chorus_flower')) this.onSound?.(x, y, z, s.includes('age=5') ? 'death' : 'grow'); }, dice: this.dice ?? this.own_, light: (x, y, z, need) => this.light(x, y, z, need), pace: (x, y, z, n) => this.speedOf(x, y, z, n), open: this.ajar, night: this.night, wait: this.later, bloomed: this.bloomed }; }
  private randomTick(x: number, y: number, z: number, s: string) {
    const { name: n, props: p } = parse(s), age = +p.age || 0;
    if (n === 'nether_portal') return void this.onPortal?.(x, y, z);
    if (n === 'turtle_egg') { // TurtleEggBlock.randomTick
      if (!(this.rF() < this.hatch()) || !SAND.test(parse(this.get(x, y - 1, z) ?? 'air').name)) return;
      if (+(p.hatch ?? 0) < 2) this.set(x, y, z, str(n, { ...p, hatch: String(+(p.hatch ?? 0) + 1) })); else { this.set(x, y, z, null); this.onHatch?.(x, y, z, +(p.eggs ?? 1), s); }
      return;
    }
    if (n === 'pointed_dripstone') { this.drip(x, y, z, this.rF()); if (this.rF() < GROW) this.stalk(x, y, z, this.rnd() < .5); return; }
    if (NYLIUM.test(s)) { if (!this.open(x, y, z, s)) this.set(x, y, z, 'minecraft:netherrack'); return; }
    if (ages(n, p)) { grows(this.ager, x, y, z, s); return; }
    if (p.persistent) { if (decays(s)) { this.onDecay?.(x, y, z, s); this.set(x, y, z, p.waterlogged === 'true' ? 'minecraft:water[level=0]' : null); } return; } // LeavesBlock.randomTick
    if (n === 'ice' || n === 'snow') { // свет блоков > 11 − затенение: лёд (затеняет 1) тает в воду, снег — пропадает
      if (this.light(x, y, z, n === 'ice' ? 11 : 12, false)) this.set(x, y, z, n === 'ice' && !this.arid?.(x, y, z) ? 'minecraft:water[level=0]' : null);
      return;
    }
    if (n in CROPS) {
      if ((n === 'beetroots' || n === 'torchflower_crop') && this.int(3) === 0) return; // свёкла и факельник растут медленнее
      if (!this.light(x, y, z, 9)) return;
      if (this.int(Math.floor(25 / this.speedOf(x, y, z, n)) + 1) === 0)
        this.set(x, y, z, n === 'torchflower_crop' && age + 1 === 2 ? 'minecraft:torchflower' : str(n, { ...p, age: String(age + 1) }));
      return;
    }
    if (n === 'pumpkin_stem' || n === 'melon_stem') {
      if (!this.light(x, y, z, 9) || this.int(Math.floor(25 / this.speedOf(x, y, z, n)) + 1) !== 0) return;
      if (age < 7) { this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return; }
      const d = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]][this.int(4)] as [string, number, number];
      const below = this.get(x + d[1], y - 1, z + d[2]), bn = below ? parse(below).name : '';
      if (!this.get(x + d[1], y, z + d[2]) && (SUBSTRATE.test(bn) || bn === 'farmland')) { // supports_stem_fruit
        const fruit = n === 'pumpkin_stem' ? 'pumpkin' : 'melon';
        this.set(x + d[1], y, z + d[2], 'minecraft:' + fruit); this.set(x, y, z, `minecraft:attached_${fruit}_stem[facing=${d[0]}]`);
      }
      return;
    }
    if (n === 'farmland') { // FarmlandBlock: вода в 4 клетках (на этом уровне и выше на 1) — мокрая; нет — сохнет, пустая сухая — в землю
      let near = false;
      for (let a = -4; a <= 4 && !near; a++) for (let b = 0; b <= 1 && !near; b++) for (let c = -4; c <= 4 && !near; c++) near = wet(this.get(x + a, y + b, z + c));
      near ||= !!this.rain?.(x, y + 1, z); const m = +p.moisture || 0;
      if (near) { if (m < 7) this.set(x, y, z, str(n, { ...p, moisture: '7' })); }
      else if (m > 0) this.set(x, y, z, str(n, { ...p, moisture: String(m - 1) }));
      else { const up = this.get(x, y + 1, z); if (!up || !MAINTAINS.test(parse(up).name)) this.set(x, y, z, 'minecraft:dirt'); }
      return;
    }
    if (n === 'sugar_cane' || n === 'cactus') { // растут в пустоту над собой до 3 блоков; возраст 15 — новый блок сверху
      if (this.get(x, y + 1, z)) return;
      let h = 1; while (h < 3 && parse(this.get(x, y - h, z) || 'air').name === n) h++;
      if (n === 'cactus' && h >= 3 && age === 15) return;
      if (n === 'cactus' && age === 8 && this.cactusOk(x, y + 1, z)) { // CactusBlock: в возрасте 8 может зацвести
        if (this.rnd() <= (h >= 3 ? .25 : .1)) this.set(x, y + 1, z, 'minecraft:cactus_flower');
      } else if (age === 15 && h < 3) { this.set(x, y + 1, z, `minecraft:${n}[age=0]`); this.set(x, y, z, str(n, { ...p, age: '0' })); return; }
      if (age < 15) this.set(x, y, z, str(n, { ...p, age: String(age + 1) }));
      return;
    }
    if (n === 'mangrove_propagule' && p.hanging === 'true') { if (age < 4) this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return; } // MangrovePropaguleBlock
    if (SAPLINGS.test(n)) { // SaplingBlock.randomTick → advanceTree (росток мангра — без проверки света)
      if (n !== 'mangrove_propagule' && !this.light(x, y + 1, z, 9) || this.int(7) !== 0) return;
      if (p.stage !== '1') { this.set(x, y, z, str(n, { ...p, stage: '1' })); return; }
      const t = growTree((a, b, c) => this.get(a, b, c), this.rnd, x, y, z, this.top() + 256);
      if (t) for (const [k, v] of t) { const [a, b, c] = P(k); this.set(a, b, c, v || null); }
      return;
    }
    if (n === 'bamboo_sapling') { // росток: сверху — бамбук с маленькими листьями, сам становится бамбуком
      if (this.int(3) === 0 && !this.get(x, y + 1, z) && this.light(x, y + 1, z, 9)) { this.set(x, y + 1, z, 'minecraft:bamboo[age=0,leaves=small,stage=0]'); this.set(x, y, z, 'minecraft:bamboo[age=0,leaves=none,stage=0]'); }
      return;
    }
    if (n === 'bamboo') {
      if (p.stage === '1' || this.int(3) !== 0 || this.get(x, y + 1, z) || !this.light(x, y + 1, z, 9)) return;
      let below = 0; while (below < 16 && this.isBamboo(x, y - below - 1, z)) below++;
      if (below + 1 < 16) this.bamboo(x, y, z, below + 1);
      return;
    }
    if (n === 'nether_wart') { if (this.int(10) === 0) this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return; }
    if (n === 'sweet_berry_bush') { if (this.int(5) === 0 && this.light(x, y + 1, z, 9)) this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return; }
    if (n === 'cocoa') { if (this.int(5) === 0) this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return; }
    if (n in HEADS) { // голова растёт на клетку дальше (возраст +1), старая голова становится стеблем
      const [dy, chance] = HEADS[n], r = this.dice ?? this.own_; if (r.double() >= chance) return;
      const to = this.get(x, y + dy, z);
      if (n === 'kelp' ? !to || parse(to).name !== 'water' : !!to) return;
      const head: Record<string, string> = { ...p, age: String(age + 1) }; if (n === 'cave_vines') head.berries = String(r.float() < Math.fround(.11));
      this.set(x, y + dy, z, str(n, head));
      this.set(x, y, z, n === 'cave_vines' ? str('cave_vines_plant', { berries: p.berries || 'false' }) : 'minecraft:' + n + '_plant');
    }
  }
  private isBamboo(x: number, y: number, z: number) { const s = this.get(x, y, z); return !!s && parse(s).name === 'bamboo'; }
  /** BambooStalkBlock.growBamboo: новый блок сверху; листья — маленькие, потом большие (ниже — меньше); толстый ствол после 2 блоков;
   *  с высоты 11 может перестать расти (1 из 4), на 16 — перестаёт */
  private bamboo(x: number, y: number, z: number, height: number) {
    const s = parse(this.get(x, y, z)!), b = this.get(x, y - 1, z), bb = this.get(x, y - 2, z), bp = b && parse(b), bbp = bb && parse(bb);
    let leaves = 'none';
    if (height >= 1) {
      if (!bp || bp.name !== 'bamboo' || bp.props.leaves === 'none') leaves = 'small';
      else { leaves = 'large'; if (bbp && bbp.name === 'bamboo') { this.set(x, y - 1, z, str('bamboo', { ...bp.props, leaves: 'small' })); this.set(x, y - 2, z, str('bamboo', { ...bbp.props, leaves: 'none' })); } }
    }
    const age = s.props.age !== '1' && !(bbp && bbp.name === 'bamboo') ? 0 : 1;
    const stage = (height < 11 || !(this.rnd() < .25)) && height !== 15 ? 0 : 1;
    this.set(x, y + 1, z, `minecraft:bamboo[age=${age},leaves=${leaves},stage=${stage}]`);
    // updateShape: ствол ниже толстеет вслед за верхом
    for (let yy = y, a = age; ; yy--) { const c = this.get(x, yy, z); if (!c || parse(c).name !== 'bamboo') break; const cp = parse(c).props; if (a <= +cp.age) break; this.set(x, yy, z, str('bamboo', { ...cp, age: '1' })); a = 1; }
  }
  /** костная мука (BoneMealItem.growCrop → isValidBonemealTarget, isBonemealSuccess, performBonemeal): что поменять; null — не действует */
  bonemeal(x: number, y: number, z: number, own: { int(n: number): number } | null = null): Map<string, string | null> | null {
    const g = this.get, pt = this.put, ch = this.changed, over = new Map<string, string | null>();
    this.get = (a, b, c) => { const k = K(a, b, c); return over.has(k) ? over.get(k) || undefined : g(a, b, c); };
    this.put = (a, b, c, s) => { over.set(K(a, b, c), s); }; this.changed = new Set();
    this.quiet = false; if (this.tapes) { const i = this.tapes.findIndex(t => t[0] === 'bonemeal' && t[1] === x && t[2] === y && t[3] === z); if (i >= 0) this.tp = [...this.tapes.splice(i, 1)[0][4]]; }
    let ok = false; this.own = own; try { ok = this.meal(x, y, z); } finally { this.own = null; this.get = g; this.put = pt; this.changed = ch; this.tp = null; }
    return ok ? over : null;
  }
  private meal(x: number, y: number, z: number): boolean {
    const s = this.get(x, y, z); if (!s) return false; const { name: n, props: p } = parse(s), age = +p.age || 0;
    const bonus = () => 2 + this.int(4); // Mth.nextInt(2, 5)
    if (n in CROPS) { if (age >= CROPS[n]) return false;
      const na = Math.min(CROPS[n] + (n === 'torchflower_crop' ? 1 : 0), age + (n === 'torchflower_crop' ? 1 : n === 'beetroots' ? Math.floor(bonus() / 3) : bonus()));
      this.set(x, y, z, n === 'torchflower_crop' && na === 2 ? 'minecraft:torchflower' : str(n, { ...p, age: String(na) })); return true; }
    if (n === 'pumpkin_stem' || n === 'melon_stem') { if (age === 7) return false; const na = Math.min(7, age + bonus()); this.set(x, y, z, str(n, { ...p, age: String(na) })); if (na === 7) this.randomTick(x, y, z, this.get(x, y, z)!); return true; }
    if (n === 'mangrove_propagule' && p.hanging === 'true') { if (age >= 4) return false; this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return true; }
    if (SAPLINGS.test(n)) { if (this.rnd() < .45) { // SaplingBlock.advanceTree
        if (p.stage !== '1') this.set(x, y, z, str(n, { ...p, stage: '1' }));
        else { const t = growTree((a, b, c) => this.get(a, b, c), this.rnd, x, y, z, this.top() + 256); if (t) for (const [k, v] of t) { const [a, b, c] = P(k); this.set(a, b, c, v || null); } } }
      return true; }
    if (n === 'azalea' || n === 'flowering_azalea') { // AzaleaBlock: сверху не жидкость; 45 % — дерево
      const up = this.get(x, y + 1, z); if (up && (/^minecraft:(water|lava)\b/.test(up) || up.includes('waterlogged=true'))) return false;
      if (this.rnd() < .45) { const t = growTree((a, b, c) => this.get(a, b, c), this.rnd, x, y, z, this.top() + 256); if (t) for (const [k, v] of t) { const [a, b, c] = P(k); this.set(a, b, c, v || null); } }
      return true; }
    if (n === 'moss_block') { if (this.get(x, y + 1, z) && !AIRS.test(this.get(x, y + 1, z)!)) return false; this.mossPatch(x, y + 1, z); this.quiet = true; return true; } // BonemealableFeaturePlacerBlock: сверху воздух
    if (n === 'short_dry_grass') { this.set(x, y, z, 'minecraft:tall_dry_grass'); return true; }
    if (/^(bush|firefly_bush|tall_dry_grass)$/.test(n)) { // BonemealableBlock.findSpreadableNeighbourPos: такой же — в случайную соседнюю клетку
      const to = n === 'tall_dry_grass' ? 'short_dry_grass' : n, fits = ([a, c]: number[]) => !this.get(x + a, y, z + c) && survives('minecraft:' + to, (i, j, k) => this.get(x + a + i, y + j, z + c + k), y - this.min), l = [[0, -1], [1, 0], [0, 1], [-1, 0]]; if (!l.some(fits)) return false;
      for (let i = 4; i > 1; i--) { const j = this.rI(i); [l[i - 1], l[j]] = [l[j], l[i - 1]]; } const q = l.find(fits)!; this.set(x + q[0], y, z + q[1], 'minecraft:' + to); return true; }
    if (n === 'pitcher_crop') return pitcher(this.ager, x, y, z, s);
    if (n === 'sweet_berry_bush') { if (age >= 3) return false; this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return true; }
    if (n === 'cocoa') { if (age >= 2) return false; this.set(x, y, z, str(n, { ...p, age: String(age + 1) })); return true; }
    if (n === 'bamboo_sapling') { if (this.get(x, y + 1, z)) return false; this.set(x, y + 1, z, 'minecraft:bamboo[age=0,leaves=small,stage=0]'); this.set(x, y, z, 'minecraft:bamboo[age=0,leaves=none,stage=0]'); return true; }
    if (n === 'bamboo') {
      let above = 0; while (above < 16 && this.isBamboo(x, y + above + 1, z)) above++;
      let below = 0; while (below < 16 && this.isBamboo(x, y - below - 1, z)) below++;
      let total = above + below + 1; const top = () => parse(this.get(x, y + above, z)!).props.stage;
      if (total >= 16 || top() === '1' || this.get(x, y + above + 1, z)) return false;
      for (let i = 1 + this.int(2); i > 0; i--) { if (total >= 16 || top() === '1' || this.get(x, y + above + 1, z)) break; this.bamboo(x, y + above, z, total); above++; total++; }
      return true;
    }
    if (n === 'cave_vines' || n === 'cave_vines_plant') { if (p.berries === 'true') return false; this.set(x, y, z, str(n, { ...p, berries: 'true' })); return true; }
    { const body = /^(kelp|weeping_vines|twisting_vines)_plant$/.exec(n), head = body ? body[1] : n in HEADS ? n : null; // стебель — растит голову
      if (head) {
        const dy = HEADS[head][0]; let hy = y; if (body) { while (parse(this.get(x, hy, z) || 'minecraft:air').name === n) hy += dy; if (parse(this.get(x, hy, z) || 'minecraft:air').name !== head) return false; }
        const can = (q: string | undefined) => head === 'kelp' ? !!q && parse(q).name === 'water' : !q;
        if (!can(this.get(x, hy + dy, z))) return false;
        const hp = parse(this.get(x, hy, z)!).props; let na = Math.min((+hp.age || 0) + 1, 25), fy = hy + dy;
        let cnt = 1; if (head === 'weeping_vines' || head === 'twisting_vines') { cnt = 0; for (let pr = 1; this.rF() < pr; cnt++) pr *= .826; }
        for (let i = 0; i < cnt && can(this.get(x, fy, z)); i++) { this.set(x, fy - dy, z, 'minecraft:' + head + '_plant'); this.set(x, fy, z, str(head, { ...hp, age: String(na) })); fy += dy; na = Math.min(na + 1, 25); }
        return true;
      } }
    return false;
  }
  /** VegetationPatchFeature (moss_patch_bonemeal): радиус 2…3 по x и z; углы — нет, края — с шансом 75 %; в каждом столбце ищет пол (вниз
   *  до 5 по воздуху, потом вверх до 5 по блокам), пол с целой верхней гранью из moss_replaceable — в мох; потом на каждом мху (в порядке
   *  HashSet игры) с шансом 60 % растение: трава 50, ковёр 25, высокая трава 10, азалия 7, цветущая азалия 4 (из 96), если оно там выживет */
  private mossPatch(ox: number, oy: number, oz: number) {
    const air = (a: number, b: number, c: number) => { const q = this.get(a, b, c); return !q || AIRS.test(q); };
    const xR = this.rI(2) + 1 + 1, zR = this.rI(2) + 1 + 1, surface: [number, number, number][] = [];
    for (let dx = -xR; dx <= xR; dx++) for (let dz = -zR; dz <= zR; dz++) {
      const ex = dx === -xR || dx === xR, ez = dz === -zR || dz === zR, corner = ex && ez, edge = (ex || ez) && !corner;
      if (corner || edge && this.rF() > .75) continue;
      const x = ox + dx, z = oz + dz; let y = oy;
      for (let o = 0; air(x, y, z) && o < 5; o++) y--;
      for (let o = 0; !air(x, y, z) && o < 5; o++) y++;
      const below = this.get(x, y - 1, z);
      if (!this.get(x, y, z) && below && sturdyUp(below)) { // isEmptyBlock + isFaceSturdy(UP)
        const bn = parse(below).name;
        if (bn === 'moss_block') surface.push([x, y - 1, z]);
        else if (MOSS_REP.has(bn)) { this.set(x, y - 1, z, 'minecraft:moss_block'); surface.push([x, y - 1, z]); }
      }
    }
    for (const [x, y, z] of javaHashOrder(surface)) {
      if (!(this.rF() < .6)) continue;
      const r = this.rI(96), pick = r < 4 ? 'flowering_azalea' : r < 11 ? 'azalea' : r < 36 ? 'moss_carpet' : r < 86 ? 'short_grass' : 'tall_grass';
      const below = parse(this.get(x, y, z) || 'minecraft:air').name, py = y + 1;
      const ok = pick === 'moss_carpet' ? below !== 'air' : pick.endsWith('azalea') ? AZALEA_ON.test(below) : VEG_ON.test(below);
      if (!ok) continue;
      if (pick === 'tall_grass') { if (this.get(x, py + 1, z) && !AIRS.test(this.get(x, py + 1, z)!)) continue;
        this.set(x, py, z, 'minecraft:tall_grass[half=lower]'); this.set(x, py + 1, z, 'minecraft:tall_grass[half=upper]'); }
      else this.set(x, py, z, 'minecraft:' + pick);
    }
  }
  /** CactusBlock.canSurvive: рядом по сторонам ничего твёрдого и лавы, снизу кактус или песок, сверху не жидкость */
  private cactusOk(x: number, y: number, z: number) {
    for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const s = this.get(x + a, y, z + c); if (s && !/^minecraft:(air|water)\b/.test(s)) return false; }
    const b = parse(this.get(x, y - 1, z) || 'minecraft:air').name; return b === 'cactus' || SAND.test(b);
  }
}
