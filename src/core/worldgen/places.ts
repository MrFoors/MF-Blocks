// Где в мире постройки (ChunkGenerator.createStructures): сетка из файлов игры (structure_set) → чанк → подходит ли биом и высота → части постройки.
// Решается заранее, по одному числу мира: ни земли чанка, ни соседей не нужно — высоту даёт та же формула, что и земле, без травы и туннелей.
import { GameRandom } from '../random.ts';
import { BEHIND, KINDS, assemble, assembleSlow, gather, hull, type Files as Parts } from '../structure/list.ts';
import type { Piece } from '../structure/piece.ts';
import { startRandom } from '../structure/random.ts';
import type { Box, Land } from '../structure/site.ts';
import { cold } from '../world/cold.ts';
import { AIR, LAVA, STONE } from './aquifer.ts';
import { mansionFloor } from '../structure/mansion.ts';
import type { WorldOpts } from '../world/opts.ts';
import { Climate } from './climate.ts';
import { FlatTerrain, type Ground } from './flat.ts';
import { OneBiome, planOf } from './plan.ts';
import { climateTable } from './climateTable.ts';
import { DIMS, ownClimate, type Dim, type OwnClimate } from './dims.ts';
import { REACH, type Beard } from './beard.ts';
import type { Files } from './density.ts';
import { SITES, spend, timed } from '../tally.ts';
import type { Fossil } from '../structure/netherFossil.ts';
import { Part } from '../structure/jigsaw.ts';
import type { Warm } from './surface.ts';
import { Terrain } from './terrain.ts';

/** файл игры: json — разобранный, .nbt — байты */
export type AnyFile = (path: string) => Promise<any>;
type Spread = { salt: number, spacing: number, separation: number, triangle: boolean, frequency: number, how: string, /** не ближе стольких чанков к местам другого набора */ away?: { at: Spread, chunks: number }, /** не сеткой, а кольцами вокруг начала мира */ rings?: Ring[] };
/** место на кольце: чанк до поиска биома, число для поиска, к каким биомам тянется; spot — чанк, когда найден */
type Ring = { x: number, z: number, seed: bigint, near: Set<string>, spot?: [number, number] };
type Group = { /** место в списке: в таком порядке отвечает at */ nth: number, /** подгоняет под себя землю: собрана пазлом или крепость. Без таких толщу не начать, остальные ищем, пока её считают */ bends: boolean, at: Spread, list: { kind: string, weight: number }[] };
export type Start = { /** Group.nth */ nth: number, kind: string, cx: number, cz: number, pieces: Piece[], /** собрать такие же части заново: постановка их меняет */ again: () => Piece[], box: Box, /** земля засыпает её со всех сторон (крепость, руины троп) */ bury: boolean, /** собрана пазлом: часть чанка ставится, когда он украшается */ fit: boolean, /** какие чанки задевает: x, z — от и до */ area: [number, number, number, number] };

/** собраны пазлом, но землю под себя не подгоняют */ const LOOSE = new Set(['bastion_remnant']);
/** какая земля вокруг частей, если не насыпь */ const HOW: Record<string, 'cave' | 'wrap'> = { ancient_city: 'cave', trial_chambers: 'wrap' };
const bare = (s: string) => s.replace('minecraft:', '');
/** какие наборы ставим: новый набор — новая версия генерации */
const SETS = (gen: number, dim: Dim) => dim === 'the_end' ? ['end_cities'] : dim === 'the_nether' ? ['nether_complexes', 'nether_fossils', 'ruined_portals'] : [...gen < 16 ? [] : ['woodland_mansions'], ...gen < 15 ? [] : ['ocean_monuments'], ...gen < 14 ? [] : ['trial_chambers'], ...gen < 13 ? [] : ['ancient_cities'], ...gen < 12 ? [] : ['trail_ruins'], ...gen < 11 ? [] : ['abandoned_camp'], ...gen < 9 ? [] : ['strongholds'], ...gen < 6 ? [] : ['pillager_outposts'], ...gen < 7 ? [] : ['villages'], 'buried_treasures', 'desert_pyramids', 'igloos', 'jungle_temples', 'mineshafts', 'ocean_ruins', 'ruined_portals', 'shipwrecks', 'swamp_huts'];
/** на чём проверяют биом посередине чанка: дно моря; остальные — верх земли или воды */
const FLOOR = /^(buried_treasure|monument$|ocean_ruin_|shipwreck$)/;
/** моря и реки (required_ocean_monument_surrounding) */ const WATERY = /(^|_)(ocean|river)$/;
/** не строить, если хоть один угол ниже моря: ширина и глубина */
const DRY: Record<string, [number, number]> = { desert_pyramid: [21, 21], jungle_pyramid: [12, 15] };

const salted = (seed: bigint, a: number, b: number, salt: number) => new GameRandom(BigInt.asIntN(64, BigInt(a) * 341873128712n + BigInt(b) * 132897987541n + seed + BigInt(salt)));
/** места кольцами (ConcentricRingsStructurePlacement): в каждом следующем кольце больше, угол и расстояние — случайные */
function rings(p: any, seed: bigint, near: Set<string>): Ring[] {
  const r = new GameRandom(seed), out: Ring[] = []; let { spread } = p, angle = r.double() * Math.PI * 2, circle = 0, n = 0;
  for (let i = 0; i < p.count; i++) {
    const far = 4 * p.distance + p.distance * circle * 6 + (r.double() - .5) * (p.distance * 2.5); out.push({ x: Math.round(Math.cos(angle) * far), z: Math.round(Math.sin(angle) * far), seed: r.long(), near });
    angle += Math.PI * 2 / spread; if (++n === spread) { circle++; n = 0; spread = Math.min(spread + Math.trunc(2 * spread / (circle + 1)), p.count - i); angle += r.double() * Math.PI * 2; }
  }
  return out;
}
/** редкие постройки: какие чанки сетки пропустить (FrequencyReductionMethod) */
function lucky(p: Spread, seed: bigint, x: number, z: number) {
  if (p.frequency >= 1) return true; const f = Math.fround(p.frequency);
  switch (p.how) {
    case 'legacy_type_1': { const r = new GameRandom(BigInt((x >> 4) ^ (z >> 4) << 4) ^ seed); r.int(2 ** 31 - 1 | 0); return r.int(Math.trunc(Math.fround(1 / f))) === 0; }
    case 'legacy_type_2': return salted(seed, x, z, 10387320).float() < f;
    case 'legacy_type_3': return startRandom(seed, x, z).double() < f;
  }
  return salted(seed, p.salt, x, z).float() < f;
}

/** отпустить поток: ждавшие сообщения — вперёд. Не setTimeout: его браузер растягивает до 4 мс, а передышек на деревню десятки */
const breath = () => new Promise<void>(ok => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); ok(); }; port2.postMessage(0); });
export class Places {
  private seed: bigint; private groups: Group[]; private allowed: Map<string, Set<string>>; private t: Ground; private climate: Climate | OwnClimate | OneBiome; private dim: typeof DIMS[Dim]; private warm: Record<string, Warm>; private get: AnyFile;
  private parts = new Map<string, Promise<Parts>>(); private columns = new Map<string, Uint8Array>(); private tops = new Map<string, number>(); private known = new Map<string, Promise<Start[]>>();
  private constructor(seed: bigint, groups: Group[], allowed: Map<string, Set<string>>, t: Ground, warm: Record<string, Warm>, get: AnyFile, climate: Places['climate'], dim: Dim, sea: number) { this.climate = climate; this.dim = { ...DIMS[dim], sea }; this.seed = seed; this.groups = groups; this.allowed = allowed; this.t = t; this.warm = warm; this.get = get; }
  static async load(seed: bigint, get: AnyFile, gen = Infinity, dim: Dim = 'overworld', opts?: WorldOpts) { const plan = planOf(opts, dim);
    const tags = new Map<string, Promise<string[]>>(), tag = (n: string): Promise<string[]> => { let p = tags.get(n); if (!p) tags.set(n, p = get(`tags/worldgen/biome/${n}.json`).then(async j => (await Promise.all((j.values as string[]).map(v => v[0] === '#' ? tag(bare(v.slice(1))) : [bare(v)]))).flat())); return p; };
    const allowed = new Map<string, Set<string>>(), spread = async (p: any): Promise<Spread> => ({ salt: p.salt, spacing: p.spacing, separation: p.separation, triangle: bare(p.spread_type ?? '') === 'triangular', frequency: p.frequency ?? 1, how: p.frequency_reduction_method ?? 'default', ...p.count && { rings: rings(p, plan.flat ? 0n : seed, new Set(await tag(bare(p.preferred_biomes.slice(1))))) }, ...p.exclusion_zone && { away: { chunks: p.exclusion_zone.chunk_count, at: await spread((await get(`worldgen/structure_set/${bare(p.exclusion_zone.other_set)}.json`)).placement) } } });
    const groups = await Promise.all((!plan.structures ? [] : plan.flat?.sets ?? SETS(gen, dim)).map(async (n, nth): Promise<Group> => { let bends = false; const { placement: p, structures: l } = await get(`worldgen/structure_set/${n}.json`), list = (l as any[]).map(s => ({ kind: bare(s.structure), weight: s.weight as number }));
      await Promise.all(list.map(async ({ kind }) => { const j = await get(`worldgen/structure/${kind}.json`), b = j.biomes; if (/jigsaw|stronghold/.test(j.type) && !LOOSE.has(kind) || kind === 'nether_fossil') bends = true; allowed.set(kind, new Set((await Promise.all([b].flat().map(async (v: string) => v[0] === '#' ? tag(bare(v.slice(1))) : [bare(v)]))).flat())); }));
      return { nth, bends, list, at: await spread(p) }; }));
    const files: Files = p => get('worldgen/' + p), router = (await files(`noise_settings/${plan.settings}.json`)).noise_router, climate = plan.biome ? new OneBiome(plan.biome) : ownClimate(dim, router) ?? new Climate(climateTable(), router), warm = Object.fromEntries(await Promise.all(climate.biomes.map(async b => { const o = await files(`biome/${b}.json`); return [b, { t: o.temperature, patches: o.temperature_modifier === 'frozen' }] as [string, Warm]; })));
    return new Places(seed, groups, allowed, plan.flat ? new FlatTerrain(plan.flat) : await Terrain.load(seed, files, climate.parts, [], plan.settings), warm, get, climate, dim, plan.sea);
  }

  /** чанк клетки сетки, где может быть постройка (getPotentialStructureChunk) */
  private spot(p: Spread, x: number, z: number): [number, number] {
    if (p.spacing === 1) return [x, z]; const a = Math.floor(x / p.spacing), b = Math.floor(z / p.spacing), r = salted(this.seed, a, b, p.salt), n = p.spacing - p.separation, one = () => p.triangle ? Math.trunc((r.int(n) + r.int(n)) / 2) : r.int(n), dx = one();
    return [a * p.spacing + dx, b * p.spacing + one()];
  }
  /** чанк места на кольце: случайная клетка подходящего биома не дальше 112 блоков (findBiomeHorizontal) */
  private ring(r: Ring): [number, number] {
    if (r.spot) return r.spot; const x = r.x * 4 + 2 - 28, z = r.z * 4 + 2 - 28, l = this.climate.volume(this.t.density, 57, 1, 57, x, 0, z, true), rnd = new GameRandom(r.seed); let at = [r.x * 4, r.z * 4], n = 0; this.t.density.reset();
    l.forEach((b, i) => { if (r.near.has(this.climate.biomes[b]) && (!n++ || rnd.int(n) === 0)) at = [x + i % 57, z + Math.floor(i / 57)]; }); return r.spot = [at[0] >> 2, at[1] >> 2];
  }
  private here(p: Spread, x: number, z: number): boolean {
    if (p.rings) return p.rings.some(r => Math.abs(r.x - x) <= 8 && Math.abs(r.z - z) <= 8 && this.ring(r).join() === x + ',' + z);
    const [a, b] = this.spot(p, x, z), q = p.away; if (a !== x || b !== z || !lucky(p, this.seed, x, z)) return false;
    if (q) for (let i = x - q.chunks; i <= x + q.chunks; i++) for (let j = z - q.chunks; j <= z + q.chunks; j++) if (this.here(q.at, i, j)) return false; return true;
  }

  // ─── земля по формуле ───
  /** столбик: что в каждой клетке, снизу вверх */
  private column(x: number, z: number) { const k = x + ',' + z; let c = this.columns.get(k); if (!c) { if (this.columns.size > 4096) this.columns.clear(); this.columns.set(k, c = this.t.column(x, z, this.dim.min, this.dim.deep)); } return c; }
  /** первый сверху свободный y; floor — без воды */
  private height(x: number, z: number, floor = false) { const k = (floor ? '~' : '') + x + ',' + z; let h = this.tops.get(k); if (h === undefined) { if (this.tops.size > 65536) this.tops.clear(); this.tops.set(k, h = this.t.top(x, z, this.dim.min, this.dim.deep, floor)); } return h; }
  cold(biome: string, x: number, y: number, z: number) { const w = this.warm[biome]; return cold(w.t, w.patches, x, y, z, this.dim.sea); }
  /** что постройкам нужно знать о мире (Land) */ get world() { const { min, sea } = this.dim; return { min: min + 1, empty: min, sea, ...(this.t instanceof FlatTerrain ? { low: 1 } : {}) }; }
  /** биом клетки 4×4×4 — без размытой границы */
  private biome(x: number, y: number, z: number) { const n = this.climate.one(this.t.density, x >> 2, y >> 2, z >> 2); this.t.density.reset(); return this.climate.biomes[n]; }
  private get land(): Land { const { min, deep } = this.dim; return { ...this.world, top: (x, z) => this.height(x, z) - 1, at: (x, y, z) => { const v = y < min || y >= min + deep ? AIR : this.column(x, z)[y - min]; return v === AIR ? undefined : v === STONE ? this.t.stone : v === LAVA ? 'minecraft:lava[level=0]' : 'minecraft:water[level=0]'; },
    cold: (x, y, z) => this.cold(this.biome(x, y, z), x, y, z) }; }

  /** лагерь: какие биомы могут оказаться под серединой шатра — он 6×8 или 8×8, поворот любой. По ним сразу видно, какие из 18 лагерей не подойдут: их шаблоны не читаем */
  private woods(x: number, z: number) {
    const out = new Set<string>(); for (const w of [5, 7]) for (const [a, b] of [[w, 7], [-7, w], [-w, -7], [7, -w]]) { const mx = Math.trunc((2 * x + a) / 2), mz = Math.trunc((2 * z + b) / 2); out.add(this.biome(mx, this.height(mx, mz), mz)); } return out;
  }
  /** подводная крепость: вокруг на 29 блоков, и вверх и вниз от моря, — только океан и река (getBiomesWithin) */
  private deep(x: number, z: number) {
    const q = [x, this.dim.sea, z].map(v => [v - 29 >> 2, (v + 29 >> 2) - (v - 29 >> 2) + 1]), l = this.climate.volume(this.t.density, q[0][1], q[1][1], q[2][1], q[0][0], q[1][0], q[2][0], true); this.t.density.reset(); return l.every(b => WATERY.test(this.climate.biomes[b]));
  }
  private async start(kind: string, cx: number, cz: number): Promise<Start | null> {
    let t = performance.now(); const stop = () => spend(SITES, performance.now() - t), wait = async <T>(p: Promise<T>) => { stop(); try { return await p; } finally { t = performance.now(); } }; // пока ждём файлы, поток занят другим — в счёт не идёт
    try { return await this.begin(kind, cx, cz, wait); } finally { stop(); }
  }
  private async begin(kind: string, cx: number, cz: number, wait: <T>(p: Promise<T>) => Promise<T>): Promise<Start | null> {
    if (!this.climate.biomes.some(b => this.allowed.get(kind)!.has(b))) return null; // портал другого измерения
    const X = cx * 16, Z = cz * 16, ok = (x: number, y: number, z: number) => this.allowed.get(kind)!.has(this.biome(x, y, z)), own = BEHIND.has(kind);
    if (!own) { const d = DRY[kind]; if (!ok(X + 8, this.height(X + 8, Z + 8, FLOOR.test(kind)) - 1, Z + 8) || d && [[0, 0], [0, d[1]], [d[0], 0], d].some(([a, b]) => this.height(X + a, Z + b) - 1 < this.dim.sea)) return null; if (kind === 'monument' && !this.deep(X + 9, Z + 9)) return null; }
    if (kind === 'mansion') { const y = mansionFloor(startRandom(this.seed, cx, cz).int(4), X, Z, this.land); if (y < 60 || !ok(X + 7, y, Z + 7)) return null; } // место ясно до сборки: 72 шаблона не читаем
    const load = (first: boolean) => { const k = kind + (first ? ':' : ''); let p = this.parts.get(k); if (!p) { this.parts.set(k, p = gather(kind, this.get, false, first)); p.catch(() => this.parts.delete(k)); } return p; }; // шаблоны — только когда понадобились
    const middle = ({ box: b, heart }: Part) => ok(Math.trunc((b[0] + b[3]) / 2), heart!, Math.trunc((b[2] + b[5]) / 2));
    if (KINDS[kind].crawl) { const head = assemble(kind, this.seed, cx, cz, await wait(load(true)), this.land, true); if (!head.length || !middle(head[0] as Part)) return null; } // не тот биом — сотню шаблонов не читаем
    const f = await wait(load(false)), fresh = () => assemble(kind, this.seed, cx, cz, f, this.land), pieces = await assembleSlow(() => wait(breath()), kind, this.seed, cx, cz, f, this.land); if (!pieces.length) return null; const b = pieces[0].box, fit = pieces[0] instanceof Part, bends = (fit || kind === 'nether_fossil') && !LOOSE.has(kind), bury = kind === 'stronghold' || kind === 'trail_ruins', again = fit || bury || kind.startsWith('mineshaft') || kind === 'end_city' ? () => pieces : fresh; /* пазл, крепость и шахта постановкой не меняются, а собирать их долго */ // собрана пазлом: землю подгоняет под себя
    if (own && kind !== 'mansion' && !(fit ? middle(pieces[0] as Part) : ok(...(kind === 'nether_fossil' ? (pieces[0] as Fossil).at : kind.startsWith('mineshaft') ? [X + 8, b[1], Z] : [X, kind === 'fortress' ? 64 : b[1], Z]) as [number, number, number]))) return null; // высоту знает только собранная: шахта, портал, пазл
    const h = hull(pieces), box: Box = bends || bury ? [h[0] - REACH, h[1] - REACH, h[2] - REACH, h[3] + REACH, h[4] + REACH, h[5] + REACH] : h, more = kind.startsWith('ruined_portal') ? 1 : 0; // адский камень вокруг портала — и за его коробкой
    return { nth: 0, kind, cx, cz, pieces, again, box, fit, bury, area: [(box[0] >> 4) - more, (box[2] >> 4) - more, (box[3] >> 4) + more, (box[5] >> 4) + more] };
  }
  /** постройки, которые начинаются в этом чанке */
  at(cx: number, cz: number): Promise<Start[]> {
    const a = this.half(cx, cz, true), b = this.half(cx, cz, false); return a === NOTHING ? b : b === NOTHING ? a : Promise.all([a, b]).then(l => l.flat().sort((p, q) => p.nth - q.nth));
  }
  /** только те, что подгоняют землю, или только прочие */
  private half(cx: number, cz: number, bends: boolean): Promise<Start[]> {
    const k = (bends ? '~' : '') + cx + ',' + cz; let p = this.known.get(k); if (p) return p; const hit = timed(SITES, () => this.groups.filter(g => g.bends === bends && this.here(g.at, cx, cz)));
    p = !hit.length ? NOTHING : (async () => { const out: Start[] = []; for (const g of hit) { const list = [...g.list], r = startRandom(this.seed, cx, cz), can = list[0].kind.startsWith('abandoned_camp') ? timed(SITES, () => this.woods(cx * 16, cz * 16)) : null;
      while (list.length) { let i = 0; if (g.list.length > 1) { let c = r.int(list.reduce((a, o) => a + o.weight, 0)); for (; ; i++) { c -= list[i].weight; if (c < 0) break; } } const s = can && ![...can].some(b => this.allowed.get(list[i].kind)!.has(b)) ? null : await this.start(list[i].kind, cx, cz); if (s) { s.nth = g.nth; out.push(s); break; } list.splice(i, 1); } } return out; })();
    p.catch(() => this.known.delete(k)); if (this.known.size > 40000) this.known.clear(); this.known.set(k, p); return p;
  }
  /** постройки, что задевают чанки от x0, z0 до x1, z1: начало — не дальше 8 чанков, как в игре */
  async over(x0: number, z0: number, x1: number, z1: number, /** только те, что подгоняют землю */ bends = false) {
    const l: Promise<Start[]>[] = []; for (let z = z0 - 8; z <= z1 + 8; z++) for (let x = x0 - 8; x <= x1 + 8; x++) { const p = bends ? this.half(x, z, true) : this.at(x, z); if (p !== NOTHING) l.push(p); }
    return (await Promise.all(l)).flat().filter(({ area: a }) => a[2] >= x0 && a[0] <= x1 && a[3] >= z0 && a[1] <= z1);
  }
  /** под что подстроить землю чанка (Beardifier.forStructuresInChunk) */
  async beard(cx: number, cz: number): Promise<Beard | undefined> {
    const X = cx * 16, Z = cz * 16, out: Beard = { boxes: [], joints: [] }, far = (x: number, z: number) => x <= X - REACH || z <= Z - REACH || x >= X + 15 + REACH || z >= Z + 15 + REACH;
    for (const s of await this.over(cx, cz, cx, cz, true)) for (const p of s.pieces) { const b = p.box; if (!(s.bury || s.kind === 'nether_fossil' || p instanceof Part) || b[3] < X - REACH || b[0] > X + 15 + REACH || b[5] < Z - REACH || b[2] > Z + 15 + REACH) continue;
      if (!(p instanceof Part)) { out.boxes.push([b, 0, s.bury ? 'bury' : undefined]); continue; } if (p.e.rigid) out.boxes.push([b, p.floor, s.bury ? 'bury' : HOW[s.kind]]); for (const j of p.joints) if (!far(j[0], j[2])) out.joints.push(j); }
    return out.boxes.length || out.joints.length ? out : undefined;
  }
  /** /locate structure: ближняя из таких построек — по кольцам сетки, до 100 (ChunkGenerator.findNearestMapStructure) */
  async locate(kinds: Set<string>, x: number, z: number): Promise<{ kind: string, at: [number, number] } | null> {
    type Hit = { kind: string, at: [number, number] }; const off = (k: string) => k === 'buried_treasure' ? 9 : 0, X = x >> 4, Z = z >> 4, far = (a: number, b: number) => (a - x) ** 2 + (b - z) ** 2; let best: Hit | null = null, least = Infinity;
    const at = async (cx: number, cz: number): Promise<Hit | null> => { const s = (await this.at(cx, cz)).find(s => kinds.has(s.kind)); return s ? { kind: s.kind, at: [cx * 16 + off(s.kind), cz * 16 + off(s.kind)] } : null; }, groups = this.groups.filter(g => g.list.some(l => kinds.has(l.kind)));
    for (const g of groups) if (g.at.rings) { let near = Infinity, own: Hit | null = null; for (const q of g.at.rings) { const [a, b] = this.ring(q), d = far(a * 16 + 8, b * 16 + 8); if (own && d >= near) continue; const h = await at(a, b); if (h) { own = h; near = d; } } if (own && far(...own.at) < least) { least = far(...own.at); best = own; } }
    const nets = groups.filter(g => !g.at.rings); if (nets.length) for (let R = 0; R <= 100; R++) {
      let some = false; await new Promise(ok => setTimeout(ok)); // между кольцами поток отдаёт землю
      for (const g of nets) { const n = g.at.spacing; let own: Hit | null = null; for (let a = -R; a <= R && !own; a++) for (let b = -R; b <= R && !own; b += Math.abs(a) === R ? 1 : Math.max(1, 2 * R)) { const [cx, cz] = this.spot(g.at, X + n * a, Z + n * b); if (this.here(g.at, cx, cz)) own = await at(cx, cz); }
        if (own) { some = true; if (far(...own.at) < least) { least = far(...own.at); best = own; } } }
      if (some) break;
    } return best;
  }
  /** /locate biome: спиралью через 32 блока до 6400, по высоте — через 64 от игрока вверх и вниз (BiomeSource.findClosestBiome3d) */
  async biomeNear(name: string, x: number, y: number, z: number): Promise<number[] | null> {
    const want = this.climate.biomes.indexOf(name), lo = this.dim.min + 1, hi = this.dim.min + this.dim.height, y0 = Math.max(lo, Math.min(hi, y)), ys = [y0]; if (want < 0) return null; for (let d = 64; y0 + d <= hi || y0 - d >= lo; d += 64) { if (y0 + d <= hi) ys.push(y0 + d); if (y0 - d >= lo) ys.push(y0 - d); }
    const D = [[1, 0], [0, 1], [-1, 0], [0, -1]], f = this.t.density; let cx = 0, cz = 1, leg = -1, size = 0, i = 0, t = performance.now();
    for (; ;) { const [a, b] = D[(leg + 4) % 4]; cx += a; cz += b; if (i >= size) { if (leg >= 800) return null; leg++; i = 0; size = (leg >> 1) + 1; } i++;
      const bx = x + cx * 32, bz = z + cz * 32; for (const v of ys) { const n = this.climate.one(f, bx >> 2, v >> 2, bz >> 2); f.reset(); if (n === want) return [bx, v, bz]; }
      if (performance.now() - t > 30) { await new Promise(ok => setTimeout(ok)); t = performance.now(); } }
  }
  /** клад, на который покажет карта: ближний по кольцам чанков, до 50 (findNearestMapStructure) */
  async treasure(x: number, z: number): Promise<{ x: number, z: number } | null> {
    const X = x >> 4, Z = z >> 4, g = this.groups.find(g => g.list[0].kind === 'buried_treasure'); if (!g) return null;
    for (let r = 0; r <= 50; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : Math.max(1, 2 * r)) if (this.here(g.at, X + a, Z + b) && await this.start('buried_treasure', X + a, Z + b)) return { x: (X + a) * 16 + 9, z: (Z + b) * 16 + 9 };
    return null;
  }
}
const NOTHING: Promise<Start[]> = Promise.resolve([]);
