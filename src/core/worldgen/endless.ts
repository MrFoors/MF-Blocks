// Бесконечный мир: любой кусок 64×64 по числу мира, в любом порядке — один и тот же. Без браузера: файлы игры и толщу даёт хозяин.
// В игре соседние чанки украшаются по очереди, и стык зависит от того, как шёл игрок. Здесь очередь твёрдая (RANK): чанк видит всё, что уже поставили соседи раньше него,
// поэтому гриб не вырастет в чужом дереве. Его правки запоминаются отдельно; готовый чанк — толща плюс правки девяти соседей по очереди.
// До версии 18 каждый украшал чистую толщу, будто он первый, а правки сводились в порядке украшений (сначала жеоды, потом породы, руды…)
import { DECOR, spend, spent } from '../tally.ts';
import type { Area, Dump } from '../world/world.ts';
import { runs } from '../world/mend.ts';
import type { Data, Mob } from '../structure/site.ts';
import { KINDS } from '../structure/list.ts';
import { BLOCKS } from '../world/blocks.ts';
import { slotsOf } from '../world/containers.ts';
import type { Zone } from '../world/world.ts';
import type { Beard } from './beard.ts';
import { built, lay, type Built } from './built.ts';
import { Places, type Start } from './places.ts';
import { Carvers } from './carver.ts';
import { Chunk, Palette, Region } from './chunk.ts';
import { DIMS, HELL, ownClimate, type Dim, type OwnClimate } from './dims.ts';
import { END } from './end.ts';
import { ORDER_END, ORDER_NETHER } from './gen/order.ts';
import type { Files } from './density.ts';
import { CAVES, DARK, Decorator, GROVE, PLANTS, UNDER, WOODS, YARD } from './features.ts';
import { Terrain } from './terrain.ts';
import { Climate } from './climate.ts';
import { landFor, thin } from './flat.ts';
import { OneBiome, orderOf, planOf } from './plan.ts';
import { shuffled } from './trees.ts';
import { sturdyTop } from '../world/shapes.ts';
import { GameRandom } from '../random.ts';
import { climateTable } from './climateTable.ts';
import { Surface, loadRules, type Warm } from './surface.ts';
import { Zoom } from './zoom.ts';
import { holds, soft as replaceable } from './blocks.ts';
import { needsSupport, survives } from '../world/support.ts';
import { GEN } from './gen.ts';
import type { WorldOpts } from '../world/opts.ts';
export { GEN };

const SEA_WATER = 'minecraft:water[level=0]';
/** правило материала первой версии: без поверхности */
export const BARE = { type: 'sequence', sequence: ['bedrock_floor', 'overworld/copper_ore_vein', 'overworld/iron_ore_vein', 'overworld/underground'] };
export const TILE = 4; const PLAIN = 'plains', CH = 64;
/** какой по счёту украшается чанк — по месту в участке 4×4 (ряды — z): у любых двух соседей, и по диагонали, числа разные. Порядок подобран так, чтобы участок тянул за собой меньше чужих чанков: 7 сверх прежних 36.
 *  ponytail: чанки через один друг друга не видят: достают один до другого только концом ветки; свести — правила yields */
const RANK = [1, 7, 10, 4, 3, 12, 13, 6, 9, 14, 15, 11, 0, 5, 2, 8], rank = (cx: number, cz: number) => RANK[(cz & 3) << 2 | cx & 3];
const AROUND = Array.from({ length: 9 }, (_, i): [number, number] => [i % 3 - 1, Math.floor(i / 3) - 1]);
/** чьи украшения нужны участку (от его угла) и чья толща: сам с каймой, а для очереди — ещё и те, кто украсился раньше их */
function needs(turns: boolean) {
  const deco: [number, number][] = [], land: [number, number][] = [], seen = new Set<string>(), add = (l: [number, number][], what: string, x: number, z: number) => { const k = what + x + ',' + z; if (!seen.has(k)) { seen.add(k); l.push([x, z]); } };
  for (let z = -1; z <= TILE; z++) for (let x = -1; x <= TILE; x++) add(deco, 'd', x, z); if (turns) for (const [x, z] of deco) for (const [a, b] of AROUND) if (rank(x + a, z + b) < rank(x, z)) add(deco, 'd', x + a, z + b); // список растёт на ходу
  for (const [x, z] of deco) for (const [a, b] of AROUND) add(land, 'l', x + a, z + b); return { deco, land, lo: Math.min(...land.flat()), side: Math.max(...land.flat()) - Math.min(...land.flat()) + 1 };
}
const ALONE = needs(false), TURNS = needs(true);
/** готовый кусок 64×64: блоки (вид — как в World.dump), сундуки и рассадники, где жидкость потечёт */
export type Tile = { pal: string[], data: Dump['c'][number], bes: [string, Data][], flow: string[], area?: Area, /** жильцы построек — родятся, когда игрок придёт сюда впервые */ mobs?: Mob[], /** зоны построек, что начинаются здесь: имя и зона */ zones?: [string, Zone][] };

/** кто считает толщу: сам (Lands) или потоки (pool.ts) */
export type LandSource = { pal: Palette, chunk: (cx: number, cz: number, beard?: Beard) => Chunk | Promise<Chunk>, spawn: () => [number, number] | Promise<[number, number]> };
/** толща чанка: заливка, материал, туннели. Чанки друг от друга не зависят — считать можно в нескольких потоках */
export class Lands implements LandSource {
  readonly pal: Palette; readonly seed: bigint; private t: Terrain; private k: Carvers; private s: Surface; private climate: Climate | OwnClimate | OneBiome | null; private zoom: Zoom; private dim: Dim;
  private constructor(seed: bigint, t: Terrain, k: Carvers, s: Surface, climate: Lands['climate'], pal: Palette, dim: Dim) { this.dim = dim; this.seed = seed; this.t = t; this.k = k; this.s = s; this.climate = climate; this.zoom = new Zoom(seed); this.pal = pal; }
  /** gen — версия генерации этого мира */
  static async load(seed: bigint, get: Files, gen = GEN, pal = new Palette(), dim: Dim = 'overworld', opts?: WorldOpts) {
    if (!Object.keys(BLOCKS).length) throw new Error('нет таблицы блоков'); // без неё у блоков нет свойств «по умолчанию»: потоку её передают при запуске
    const files: Files = p => get('worldgen/' + p), { settings } = DIMS[dim], plan = planOf(opts, dim), router = (await files(`noise_settings/${plan.settings}.json`)).noise_router, climate = plan.biome ? new OneBiome(plan.biome) : ownClimate(dim, router) ?? (gen < 2 ? null : new Climate(climateTable(), router));
    const rules = await loadRules(files, settings), names = climate?.biomes ?? [PLAIN], warm = Object.fromEntries(await Promise.all(names.map(async b => { const o = await files(`biome/${b}.json`); return [b, { t: o.temperature, patches: o.temperature_modifier === 'frozen' }] as [string, Warm]; })));
    const t = await Terrain.load(seed, files, [...rules.parts, ...climate?.parts ?? []], rules.noises, plan.settings); return new Lands(seed, t, await Carvers.load([names[0]], get), new Surface(t.density, rules, t.settings, warm, climate ? settings : BARE), climate, pal, dim);
  }
  /** где появиться: по климату, как в игре; первая версия — ближайшая к началу суша */
  spawn(): [number, number] {
    if (this.dim !== 'overworld') return [8, 8]; // сюда приходят порталом
    if (this.climate) { const [x, z] = Climate.spawn(this.t.density, this.t.settings.spawn_target); return [(x >> 4) * 16 + 8, (z >> 4) * 16 + 8]; }
    for (let r = 0; r < 64; r++) for (let a = -r; a <= r; a++) for (const [x, z] of [[a, -r], [a, r], [-r, a], [r, a]]) if (this.t.surface(x * 16 + 8, z * 16 + 8) >= 64) return [x * 16 + 8, z * 16 + 8]; return [8, 8];
  }
  chunk(cx: number, cz: number, beard?: Beard, look?: (name: string, c: Chunk) => void) {
    let at = performance.now(); const step = (name: string, what: string, c: Chunk) => { const t = performance.now(); spend(what, t - at); look?.(name, c); at = performance.now(); };
    const { t, climate: k } = this, { min, height, deep } = DIMS[this.dim], c = new Chunk(cx, cz, this.pal, min, height, undefined, deep); if (k) c.zones = { ids: k.chunk(t.density, cx, cz, c.min >> 2, c.height >> 2), names: k.biomes, zoom: this.zoom }; step('biomes', 'биомы', c);
    const water = t.fill(c, beard); step('fill', 'камень, пещеры, вода', c); const top = this.s.build(c, t.stone); step('surface', 'поверхность', c); t.carve(c, this.k.mask(this.seed, cx, cz, this.k.same, -1, min, deep), water, k ? top : undefined); step('carve', 'туннели', c); c.freeze(); return c; // ponytail: туннели во всех биомах одного измерения одни и те же
  }
}
/** правки одного украшающего чанка в одном из девяти вокруг: порядок украшения, клетки [место, было, стало] */
type Part = { order: number, from: number, /** правки с a до b */ log: Uint16Array, a: number, b: number, /** постройка: встаёт поверх всего, что было раньше */ must?: boolean }; type Mark = [number, number, number];
/** журнал правок для памяти — по 6 байт на клетку вместо 12, и один массив на соседа, а не по одному на каждое украшение: таких журналов помним до тысячи чанков. Место в чанке — 17 бит, старший лежит у «было»: номеров блоков в мире меньше 32768 */
function squeeze(l: Int32Array) { const o = new Uint16Array(l.length); for (let i = 0; i < l.length; i += 3) { o[i] = l[i] & 65535; o[i + 1] = l[i + 1] | l[i] >> 16 << 15; o[i + 2] = l[i + 2]; } return o; }
const place = (l: Uint16Array, i: number) => l[i] | l[i + 1] >> 15 << 16, before = (l: Uint16Array, i: number) => l[i + 1] & 32767;
type Deco = { parts: Part[], data: [string, Data, /** блок, чьи это данные */ id: number][], marks: Mark[] }[] & { /** жильцы: деревня */ mobs?: Mob[] };
/** таблицы, где лежит карта сокровищ */ const MAPS = /shipwreck_map|underwater_ruin/;
const key = (x: number, z: number) => x + ',' + z;
/** помнит последние n: старое — вон */
class Recent<T> { private m = new Map<string, T>(); private n: number; constructor(n: number) { this.n = n; }
  get(k: string, make: () => T): T { let v = this.m.get(k); if (v !== undefined) this.m.delete(k); else v = make(); this.m.set(k, v); if (v instanceof Promise) v.catch(() => this.m.delete(k)); // не вышло — в следующий раз заново
    if (this.m.size > this.n) this.m.delete(this.m.keys().next().value!); return v; } }

/** держатся сбоку или сверху */ const SIDEWAYS = /^minecraft:(vine|cocoa|shelf_mushroom|mangrove_propagule|chorus_plant|chorus_flower)\b/;
/** в пещерах и в море сбоку — ещё лишайник и кораллы, а сверху висят шипы, лозы, корни и мох */ const WALLS = /^minecraft:(glow_lichen|sculk_vein|\w+_wall_fan)\b/, HANGING = /^minecraft:((pointed_dripstone|sulfur_spike)\b.*direction=down|cave_vines|weeping_vines|pale_hanging_moss|hanging_roots)/, DRIP = /^minecraft:(big|small)_dripleaf/, WET = /waterlogged=true|seagrass|kelp/;
export class Endless {
  private seed: bigint; private dim: typeof DIMS[Dim]; private pal: Palette; private decor: Decorator; private land: LandSource['chunk']; private places: Places | null; private rock = new Map<number, boolean>();
  private lands = new Recent<Promise<Chunk>>(320); private decos = new Recent<Deco>(1024); private whole = new Recent<Promise<Map<string, Built>>>(64); private shafts = new Recent<Promise<Built | undefined>>(512); // чанк толщи — 196 КБ
  private constructor(seed: bigint, pal: Palette, decor: Decorator, land: Endless['land'], spawn: Endless['spawn'], places: Places | null, woods: boolean, caves: boolean, halls: boolean, rails: boolean, turns: boolean, dim: Dim) { this.turns = turns; this.dim = DIMS[dim]; this.halls = halls; this.rails = rails; this.woods = woods; this.caves = caves; this.places = places; this.spawn = spawn; this.seed = seed; this.pal = pal; this.decor = decor; this.land = land; }
  /** land — кто считает толщу (палитра общая); нет — сами, в этом же потоке. get — любой файл игры: json — разобранный, шаблон — байтами */
  /** где появиться: x, z */ readonly spawn: LandSource['spawn'];
  static async load(seed: bigint, get: Files, gen = GEN, land?: LandSource, /** вкладка «Мир» при создании (plan.ts) */ opts?: WorldOpts, dim: Dim = 'overworld') { if (!Object.keys(BLOCKS).length) throw new Error('нет таблицы блоков'); const l = land ?? await landFor(seed, get, gen, dim, opts), plan = planOf(opts, dim), sites = gen < 4 ? null : await Places.load(seed, get, gen, dim, opts); if (dim !== 'overworld') return new Endless(seed, l.pal, await (dim === 'the_end' ? Decorator.load(END, get, ['end_island', 'chorus_plant', 'end_gateway', 'end_spike', 'end_platform'], [], ORDER_END) : Decorator.load(HELL, get, undefined, [], ORDER_NETHER)), (x, z, b) => l.chunk(x, z, b), () => l.spawn(), sites, true, true, true, true, gen >= 18, dim);
    const all = gen < 2 ? [PLAIN] : plan.biome ? [plan.biome] : climateTable().biomes, w = new Endless(seed, l.pal, await Decorator.load(all, get, gen < 3 ? UNDER : gen < 5 ? [...UNDER, ...PLANTS] : gen < 8 ? WOODS : gen < 10 ? CAVES : undefined, gen < 7 ? [] : gen < 11 ? YARD : gen < 13 ? [...YARD, ...GROVE] : [...YARD, ...GROVE, ...DARK], plan.biome ? orderOf(await get(`worldgen/biome/${plan.biome}.json`), plan.flat) : undefined), (x, z, b) => l.chunk(x, z, b), () => l.spawn(), sites, gen >= 5, gen >= 8, gen >= 9, gen >= 17, gen >= 18, dim);
    if (plan.bonus) { const [x, z] = await l.spawn(); w.gift = [x >> 4, z >> 4]; } if (plan.flat) { w.topping = thin(plan.flat); w.decor.low = 0; } return w; }
  /** чанк бонусного сундука */ private gift: [number, number] | null = null; /** слои суперплоского, что ложатся последними: снег, ковёр */ private topping: [number, string][] = [];
  /** после всех украшений: тонкие слои (FillLayerFeature) и сундук с припасами (BonusChestFeature) — в случайном столбике, вокруг факелы */
  private finish(r: Region, own: Chunk, done: (n: number) => void) {
    const { cx, cz } = r, X = cx * 16, Z = cz * 16; for (const [h, s] of this.topping) for (let i = 0; i < 256; i++) { const x = X + (i & 15), z = Z + (i >> 4), y = own.min + h; if (!own.get(x, y, z)) r.set(x, y, z, s); } if (this.topping.length) done(109000);
    if (!this.gift || this.gift[0] !== cx || this.gift[1] !== cz) return; const rnd = new GameRandom(this.seed), line = Array.from({ length: 16 }, (_, i) => i), xs = shuffled(line, rnd), zs = shuffled(line, rnd);
    for (const a of xs) for (const b of zs) { const x = X + a, z = Z + b, y = r.top('MOTION_BLOCKING_NO_LEAVES', x, z), was = r.get(x, y, z); if (was && !replaceable(was) && !needsSupport(was)) continue;
      r.set(x, y, z, 'minecraft:chest[facing=north,type=single,waterlogged=false]'); own.data.set(`${x},${y},${z}`, { id: 'minecraft:chest', LootTable: 'chests/spawn_bonus_chest', LootTableSeed: String(rnd.long()) });
      for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const u = r.get(x + dx, y - 1, z + dz); if (u && sturdyTop(u) && !/^minecraft:(water|lava)/.test(r.get(x + dx, y, z + dz) ?? '')) r.set(x + dx, y, z + dz, 'minecraft:torch'); } done(110000); return; }
  }

  /** чанк видит украшения соседей, что были раньше */ private turns: boolean;
  /** толща чанка, уже подогнанная под постройки рядом */
  private ground = (cx: number, cz: number) => this.lands.get(key(cx, cz), async () => this.land(cx, cz, await this.places?.beard(cx, cz)));
  /** порода, поверх которой ложится руда соседа */
  private soft(id: number) { let v = this.rock.get(id); if (v === undefined) this.rock.set(id, v = (this.dim === DIMS.the_end ? /^minecraft:end_stone\b/ : this.dim === DIMS.the_nether ? /^minecraft:netherrack\b/ : /^minecraft:(stone|granite|diorite|andesite|tuff|deepslate)\b/).test(this.pal.list[id])); return v; }
  /** есть ли в мире деревья; украшения пещер */ private woods: boolean; private caves: boolean; /** в пустоту постройки руда соседнего чанка не ложится: сосед видел там ещё породу */ private halls: boolean; /** и на рельсы, факелы, лестницы у края чанка — тоже: порода ложится только в породу */ private rails: boolean; private ranks = new Map<number, number>();
  /** деревья соседей сходятся: ствол вытесняет листву, листва — траву и лианы, но не наоборот */
  private yields(was: number, now: number) { return this.rank(now) > this.rank(was) && this.rank(was) < 3; }
  private rank(id: number) { let v = this.ranks.get(id); if (v === undefined) { const s = this.pal.list[id]; this.ranks.set(id, v = id < 2 ? 0 : /_leaves\b/.test(s) ? 2 : /_(log|stem|block)\b|mangrove_roots/.test(s) && !/^minecraft:((grass|snow|(pale_)?moss|dripstone|\w+_coral)_block|big_dripleaf)/.test(s) ? 4 : /^minecraft:(water|lava|snow|ice)\b/.test(s) ? 3 : replaceable(s) || needsSupport(s) ? 1 : 3); } return v; }
  private lean = new Map<number, boolean>(); /** нужна ли опора */ private leans(id: number) { if (id < 2) return false; let v = this.lean.get(id); if (v === undefined) this.lean.set(id, v = needsSupport(this.pal.list[id]) || this.caves && DRIP.test(this.pal.list[id])); return v; }
  /** правки соседа — поверх того, что есть: обычно клетка та же, что видел он; если нет, дерево вытесняет листву, а порода не ложится в пустоту постройки */
  private blend({ log, a, b, must }: Part, ids: Uint16Array, put: (at: number, id: number) => void) {
    for (let i = a; i < b; i += 3) { const q = place(log, i), was = before(log, i), v = ids[q]; if (must || v === was || !(this.halls && (v < 2 || this.rails && !this.soft(v)) && this.soft(was)) && (this.soft(v) || this.woods && this.yields(v, log[i + 2]))) put(q, log[i + 2]); }
  }
  /** украсить чанк: на чистой толще, а с очередью — поверх того, что уже поставили соседи (early: где сосед и его правки). Запомнить правки и убрать всё */
  private decorate(cx: number, cz: number, near: Chunk[], put: Built[], live: Start[], early: [number, number, Deco][]): Deco {
    const t0 = performance.now(), cut: number[][] = near.map(() => []), order: number[] = [], mobs: Mob[] = [], own = near[4], marks = near.map(c => c.marks.length); for (const c of near) c.record();
    for (const [a, b, d] of early) AROUND.forEach(([p, q], i) => { const x = a + p, z = b + q; if (x < -1 || x > 1 || z < -1 || z > 1) return; const c = near[(z + 1) * 3 + x + 1], set = (at: number, id: number) => c.put(at, id); for (const part of d[i].parts) this.blend(part, c.ids, set); });
    const from = near.map(c => c.logged);
    const keep = (l: Iterable<[string, Data]>) => { for (const [k, d] of l) own.data.set(k, d); }, todo = [...put.map(b => ({ step: b.step, index: b.index, go: () => { for (const [x, y, z, s] of b.cells) { own.set(x, y, z, s); if (b.kind === 'stronghold' && s === SEA_WATER) own.marks.push([x, y, z]); /* фонтан потечёт */ } keep(b.data); } })),
      ...live.map(s => ({ step: KINDS[s.kind].step, index: KINDS[s.kind].index, go: () => { const w = lay(s, r, this.decor.extra); keep(w.data); mobs.push(...w.mobs); } }))].sort((a, b) => a.step - b.step || a.index - b.index);
    const r: Region = new Region(this.seed, cx, cz, (x, z) => near[(z - cz + 1) * 3 + x - cx + 1]); const done = (n: number) => { order.push(n); near.forEach((c, i) => cut[i].push(c.logged)); };
    this.decor.run(r, r.near, p => done(p.step * 10000 + p.index), step => { while (todo.length && todo[0].step <= step) { const b = todo.shift()!; b.go(); done(b.step * 10000 - .5); } }); this.finish(r, own, done);
    const out: Deco = near.map((c, i) => { const data = [...c.data].map(([k, d]): Deco[number]['data'][number] => { const [x, y, z] = k.split(',').map(Number); return [k, d, c.idAt(x, y, z)]; }), log = squeeze(c.undo().subarray(from[i])), parts: Part[] = []; let a = 0; cut[i].forEach((e, j) => { const b = e - from[i]; if (b > a) parts.push({ order: order[j], from: i, log, a, b, ...order[j] % 1 && i === 4 && { must: true } }); a = b; }); return { parts, data, marks: c.marks.splice(marks[i]) as Mark[] }; }); mobs.push(...own.mobs.splice(0)); out.mobs = mobs; spend(DECOR + 'деревья, руды, постройки', performance.now() - t0); return out;
  }
  /** какие из этих построек держат точку в одной из своих частей */
  async inside(kinds: string[], [x, y, z]: number[]) { const p = this.places, cx = x >> 4, cz = z >> 4; if (!p) return []; return [...new Set((await p.over(cx, cz, cx, cz)).filter(s => kinds.includes(s.kind) && s.pieces.some(({ box: b }) => x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5])).map(s => s.kind))]; }
  /** /locate */ async locate(q: { kinds?: string[], biome?: string, at: number[] }) { const [x, y, z] = q.at, p = this.places; if (!p) return null; if (q.kinds) return p.locate(new Set(q.kinds), x, z); const at = await p.biomeNear(q.biome!, x, y, z); return at && { kind: q.biome!, at }; }
  private next: [number, number][] = []; private busy = false; /** сколько кусков прямо сейчас ждут построек: поиск впрок уступает */ private urgent = 0;
  /** какие куски попросят следом: их постройки ищем сейчас, пока поток ждёт толщу. Собрать деревню — до четверти секунды подряд, и раньше её начинали, когда кусок уже ждали.
   *  Порциями по 4 мс: готовая толща и просьбы страницы — вперёд. Ответы помнит Places, поэтому новый список просто начинаем сначала */
  async soon(l: [number, number][]) {
    this.next = l; const p = this.places; if (this.busy || !p) return; this.busy = true; let t = performance.now();
    try { for (let q: Endless['next'] | null = null; q !== this.next;) { q = this.next; const far = 10; // край участка 2 + 8 чанков до начала постройки
      scan: for (const [x, z] of q) for (let cz = z * TILE - far; cz < (z + 1) * TILE + far; cz++) for (let cx = x * TILE - far; cx < (x + 1) * TILE + far; cx++) { await p.at(cx, cz); if (this.next !== q) break scan; if (performance.now() - t > 4) { do await new Promise(ok => setTimeout(ok)); while (this.urgent); t = performance.now(); } } } }
    catch { /* файл не прочитался — кусок попросит его сам и скажет об ошибке */ } finally { this.busy = false; }
  }
  /** кусок (x, z) — номера 64×64, как у World.chunks */
  async tile(x: number, z: number): Promise<Tile> {
    const { min: MIN_Y, height: HEIGHT } = this.dim; const need = this.turns ? TURNS : ALONE, SIDE = need.side, X = x * TILE + need.lo, Z = z * TILE + need.lo, p = this.places, x0 = X + 1, z0 = Z + 1, x1 = X + SIDE - 2, z1 = Z + SIDE - 2, asked = Promise.all(need.land.map(([a, b]) => this.ground(x * TILE + a, z * TILE + b))), sites = p ? new Promise(ok => setTimeout(ok)).then(() => p.over(x0, z0, x1, z1)) : Promise.resolve([]); sites.catch(() => { }); if (p) { this.urgent++; const done = () => { this.urgent--; }; p.over(x0 - 1, z0 - 1, x1 + 1, z1 + 1, true).then(done, done); } // потоки толщи уже при деле — тем временем ищем порталы, шахты, корабли
    const land: Chunk[] = [], got = await asked, here = await sites, put = new Map<string, Built[]>(), wanted = new Set(need.deco.map(([a, b]) => key(x * TILE + a, z * TILE + b))); need.land.forEach(([a, b], i) => { land[(b - need.lo) * SIDE + a - need.lo] = got[i]; });
    const at = (cx: number, cz: number) => land[(cz - Z) * SIDE + cx - X], around = (cx: number, cz: number) => Array.from({ length: 9 }, (_, i) => at(cx - 1 + i % 3, cz - 1 + Math.floor(i / 3)));
    const live = (cx: number, cz: number) => here.filter(({ fit, area: a }) => fit && cx >= a[0] && cx <= a[2] && cz >= a[1] && cz <= a[3]);
    await Promise.all(here.filter(s => !s.fit).flatMap(s => { const l: Promise<void>[] = [], name = `${s.kind}:${s.cx},${s.cz}`, [bx, bz, ex, ez] = s.area;
      for (let cz = Math.max(z0, bz); cz <= Math.min(z1, ez); cz++) for (let cx = Math.max(x0, bx); cx <= Math.min(x1, ex); cx++) if (wanted.has(key(cx, cz))) l.push(this.shafts.get(name + ':' + key(cx, cz), () => built(p!, s, cx, cz, this.ground, this.seed, make => this.whole.get(name, make))).then(b => { if (b) { const k = key(cx, cz), q = put.get(k); if (q) q.push(b); else put.set(k, [b]); } })); return l; }));
    const first = (cx: number, cz: number) => this.turns ? AROUND.filter(([a, b]) => rank(cx + a, cz + b) < rank(cx, cz)).sort((p, q) => rank(cx + p[0], cz + p[1]) - rank(cx + q[0], cz + q[1])) : [];
    const deco = (cx: number, cz: number): Deco => this.decos.get(key(cx, cz), () => this.decorate(cx, cz, around(cx, cz), put.get(key(cx, cz)) ?? [], live(cx, cz), first(cx, cz).map(([a, b]) => [a, b, deco(cx + a, cz + b)]))), mobs: Mob[] = [];
    const layers: (Uint16Array | undefined)[] = Array(HEIGHT), bes: Tile['bes'] = [], flow: string[] = [], /** лианы на границах чанков */ rim: [number, number, number][] = [], pal = [''], num = new Map<number, number>([[0, 0], [1, 0]]); let area: Area | undefined; const t0 = performance.now(), d0 = spent(DECOR + 'деревья, руды, постройки');
    for (let cz = z * TILE; cz < (z + 1) * TILE; cz++) for (let cx = x * TILE; cx < (x + 1) * TILE; cx++) {
      const c = at(cx, cz), ids = c.ids.slice(), turn = AROUND.map(([a, b]) => rank(cx + a, cz + b)), all = Array.from({ length: 9 }, (_, i) => deco(cx - 1 + i % 3, cz - 1 + Math.floor(i / 3))[8 - i]); // сосед i пишет в нас своей клеткой 8 − i
      const parts = all.flatMap((d, i) => d.parts.map(p => ({ ...p, from: i }))).sort((a, b) => this.turns ? turn[a.from] - turn[b.from] : a.order - b.order || a.from - b.from), write = (at: number, id: number) => { ids[at] = id; };
      for (const part of parts) this.blend(part, ids, write);
      // соседи украшали порознь: под растением могло оказаться не то. Без опоры — убрать, снизу вверх (верх высокого уйдёт вслед за низом)
      const loose: number[] = []; for (const p of parts) if (p.order >= (this.caves ? 70000 : 90000) && !p.must) for (let i = p.a; i < p.b; i += 3) { const q = place(p.log, i); if (ids[q] === p.log[i + 2] && this.leans(p.log[i + 2])) loose.push(q); }
      if (loose.length) { const done = new Chunk(cx, cz, this.pal, c.min, c.height, ids, c.deep), near = around(cx, cz); near[4] = done; const r = new Region(this.seed, cx, cz, (x, z) => near[(z - cz + 1) * 3 + x - cx + 1]); // у соседей — земля без украшений: сбоку растения держатся только за неё
        loose.sort((a, b) => a - b); const side = (s: string) => SIDEWAYS.test(s) || this.caves && WALLS.test(s), hang = this.woods ? loose.filter(q => { const s = this.pal.list[ids[q]]; return side(s) || this.caves && HANGING.test(s); }).reverse() : []; // лианы висят друг на друге — их сверху вниз
        for (const q of hang.length ? [...loose, ...hang] : loose) { const s = this.pal.list[ids[q]], x = cx * 16 + (q & 15), y = (q >> 8) + c.min, z = cz * 16 + (q >> 4 & 15); if (this.woods && side(s) && ((q & 15) % 15 === 0 || (q >> 4 & 15) % 15 === 0)) { rim.push([x & CH - 1, y, z & CH - 1]); continue; } /* держится, может быть, за дерево в соседнем чанке — проверим, когда готов весь кусок */ if (ids[q] && !holds(r, s, x, y, z)) ids[q] = WET.test(s) ? this.pal.id(SEA_WATER) : 0; } }
      const own = new Map<string, Data>(); for (const d of all) for (const [k, v, id] of d.data) { const [a, b, e] = k.split(',').map(Number); if (ids[c.index(a, b, e)] === id) own.set(k, v); } // блок на месте — его данные тоже
      for (const [k, v] of own) { const [a, b, e] = k.split(',').map(Number), n = slotsOf(this.pal.list[ids[c.index(a, b, e)]]), map = v.LootTable && MAPS.test(v.LootTable) && p ? await p.treasure(a, e) : null; bes.push([k, { ...v, ...v.LootTable && n && n !== 27 && { slots: n }, ...v.LootTable?.includes('abandoned_camp') && { biome: c.biome(a, b, e) }, ...map && { treasure: { ...map, map: (map.x >> 4 & 32767) * 65536 + (map.z >> 4 & 65535) } } }]); }
      for (const b of put.get(key(cx, cz)) ?? []) mobs.push(...b.mobs); mobs.push(...deco(cx, cz).mobs!);
      const wet = new Set<string>(); for (const m of [...c.marks, ...all.flatMap(d => d.marks)]) if (/^minecraft:(water|lava)\b/.test(this.pal.list[ids[c.index(...m)]])) wet.add(m.join()); flow.push(...wet);
      if (c.zones) { area ??= { ids: new Uint8Array((HEIGHT >> 2) * 256), names: c.zones.names }; const n = HEIGHT >> 2, a = (cx - x * TILE) * 4, b = (cz - z * TILE) * 4; for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) for (let h = 0; h < n; h++) area.ids[h << 8 | b + p << 4 | a + q] = c.zones.ids[((p + 1) * 6 + q + 1) * n + h]; }
      const ox = (cx - x * TILE) * 16, oz = (cz - z * TILE) * 16;
      for (let h = 0; h < HEIGHT; h++) { let l = layers[h]; for (let i = 0; i < 256; i++) { const v = ids[h << 8 | i]; if (v < 2) continue; let n = num.get(v); if (n === undefined) num.set(v, n = pal.push(this.pal.list[v]) - 1); if (!l) l = layers[h] = new Uint16Array(CH * CH); l[(oz + (i >> 4)) << 6 | ox + (i & 15)] = n; } }
    }
    if (rim.length) { const cell = (a: number, y: number, b: number) => pal[layers[y - MIN_Y]?.[b << 6 | a] ?? 0] || undefined; // за краем куска соседа не видно — там лиана остаётся
      for (const [a, y, b] of rim.sort((p, q) => this.dim === DIMS.the_end ? p[1] - q[1] /* хорус стоит, а не висит */ : q[1] - p[1])) { const s = cell(a, y, b); if (s && a % 63 && b % 63 && (SIDEWAYS.test(s) || this.caves && WALLS.test(s)) && !survives(s, (i, j, k) => cell(a + i, y + j, b + k), y - MIN_Y + 1)) layers[y - MIN_Y]![b << 6 | a] = WET.test(s) ? Math.max(0, pal.indexOf(SEA_WATER)) : 0; } }
    const zones = [...new Map([...put.values()].flat().filter(b => KINDS[b.kind].zone && b.at[0] >> 2 === x && b.at[1] >> 2 === z).map((b): [string, Zone] => [`${b.kind}:${b.at}`, { id: b.kind, seed: String(this.seed), boxes: b.boxes, ...KINDS[b.kind].zone === 'full' && { full: true } }]))];
    for (const s of here) if (s.fit && KINDS[s.kind].zone && s.cx >> 2 === x && s.cz >> 2 === z) zones.push([`${s.kind}:${s.cx},${s.cz}`, { id: s.kind, seed: String(this.seed), boxes: [s.box], full: true }]);
    spend(DECOR + 'сведение участка', performance.now() - t0 - spent(DECOR + 'деревья, руды, постройки') + d0);
    return { pal, data: [x, z, layers.flatMap((l, h) => l ? [[h + MIN_Y, runs(l)]] : [])] as unknown as Tile['data'], bes, flow, ...area && { area }, ...mobs.length && { mobs }, ...zones.length && { zones } };
  }
}
