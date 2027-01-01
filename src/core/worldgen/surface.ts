// Материал земли (MaterialSystem, шаг А2): правила — из файлов игры (worldgen/material_rule, material_condition), разбираются при запуске.
// Столбик идёт сверху вниз; для каждого камня известно, сколько камня над ним и под ним и где вода. Первое подошедшее правило даёт блок, ни одного — остаётся камень
import type { Chunk } from './chunk.ts';
import { cold, warmth } from '../world/cold.ts';
import { volume, type Density, type Files } from './density.ts';
import { full } from './ore.ts';
import { cells, type Cells } from './random.ts';
import { ground, lay, R } from './rust.ts';

const M = 'minecraft:', bare = (s: string) => s.replace(M, ''), f = Math.fround, DRY = -Infinity;
/** шумы, которые система берёт сама, без правил */
const OWN = ['surface', 'surface_secondary', 'clay_bands_offset', 'badlands_pillar', 'badlands_pillar_roof', 'badlands_surface', 'iceberg_pillar', 'iceberg_pillar_roof', 'iceberg_surface'];
/** температура биома: холод решает снег */ export type Warm = { t: number, patches: boolean };
/** зерно обычного мира: модуль на Rust считает только его */ type Xoro = { lo: bigint, hi: bigint }; type Test = () => boolean; type Rule = (() => number) & { /** работает только от lo до hi (hi — уже нет) */ lo?: number, hi?: number, /** только у поверхности */ up?: boolean, /** жила: коробка, x, y и z — от и до */ box?: number[], /** смотрит, сколько камня над и под клеткой и где вода */ asks?: boolean, /** правило — просто блок; не выше sure он будет наверняка */ id?: number, sure?: number, /** правила по порядку */ list?: Rule[] }; // номер состояния; −1 — правило молчит
/** правила, прочитанные из файлов: всё, на что они ссылаются, уже здесь */
export type Rules = { json: Map<string, any>, noises: string[], parts: string[] };

/** прочитать правила мира; files — файлы игры из папки worldgen */
export async function loadRules(files: Files, root = 'overworld'): Promise<Rules> {
  const json = new Map<string, any>(), noises = new Set(OWN), parts = new Set<string>(), wait: Promise<void>[] = [];
  const read = (kind: string, v: any) => { if (typeof v !== 'string') return walk(v); const k = kind + '/' + bare(v); if (json.has(k)) return; json.set(k, null); wait.push(files(k + '.json').then(j => { json.set(k, j); walk(j); })); };
  const walk = (o: any) => { if (o.sequence) o.sequence.forEach((q: any) => read('material_rule', q)); if (o.then_run) read('material_rule', o.then_run); for (const k of ['if_true', 'invert']) if (o[k]) read('material_condition', o[k]); if (o.noise) noises.add(bare(o.noise)); for (const k of ['density', 'richness', 'filler_gap']) if (o[k] !== undefined) parts.add(o[k]); };
  read('material_rule', root); while (wait.length) await wait.pop(); return { json, noises: [...noises], parts: [...parts] };
}

/** «какой верх в этой клетке»; module — чанк ещё лежит в памяти модуля на Rust */ export type Look = ((x: number, y: number, z: number, under: boolean) => number) & { module?: boolean };

export class Surface {
  private d: Density; private spot: Cells; private rules: Rules; private sea: number; private level: any; private bands: string[]; private warm: Record<string, Warm>; private root: any;
  // где сейчас идём
  private c!: Chunk; private x = 0; private y = 0; private z = 0; private above = 0; private asks = false; private wet = DRY; private depth = 0; private gx = 0; private gz = 0; private column = 0; private cell = 0;
  private who: string | null = null; private set = new Set<string>(); private floors: Float32Array | null = null;
  /** settings — noise_settings мира; warm — температура биомов */
  constructor(d: Density, rules: Rules, settings: any, warm: Record<string, Warm>, root: any = 'overworld') { this.d = d; this.spot = cells(d.random); this.rules = rules; this.sea = settings.sea_level; this.level = settings.noise_router.chunk_surface_level; this.warm = warm; this.root = root; this.bands = this.stripes(); }

  /** полосы глины бедленда: 192 слоя, повторяются по высоте */
  private stripes() {
    const r = this.d.named('clay_bands'), T = M + 'terracotta', col = (n: string) => `${M}${n}_terracotta`, b: string[] = Array(192).fill(T), span = (a: number, c: number) => r.int(c - a + 1) + a;
    for (let i = 0; i < 192; i++) { i += r.int(5) + 1; if (i < 192) b[i] = col('orange'); }
    for (const [w, n] of [[1, 'yellow'], [2, 'brown'], [1, 'red']] as const) for (let k = span(6, 15); k > 0; k--) { const wide = w + r.int(3), at = r.int(192); for (let p = 0; at + p < 192 && p < wide; p++) b[at + p] = col(n); }
    for (let k = span(9, 15), at = 0; k > 0 && at < 192; k--, at += r.int(16) + 4) { b[at] = col('white'); if (at > 1 && r.bool()) b[at - 1] = col('light_gray'); if (at + 1 < 192 && r.bool()) b[at + 1] = col('light_gray'); }
    return b;
  }
  private noise(n: string, k = 1) { return this.d.point(n, this.x * k, 0, this.z * k); }
  private get biome() { return this.who ??= this.set.size === 1 ? [...this.set][0] : this.c.biome(this.x, this.y, this.z); }
  /** выше этого — «у поверхности»: здесь работают правила поверхности */
  private get floor() { this.floors ??= this.d.sample(this.level, volume(16, 1, 16, this.c.cx * 16, 0, this.c.cz * 16)); return Math.floor(this.floors[(this.z & 15) * 16 + (this.x & 15)]) + this.depth - 8; }

  private rule(o: any): Rule {
    if (typeof o === 'string') o = this.rules.json.get('material_rule/' + bare(o));
    switch (bare(o.type)) {
      case 'sequence': { const l = (o.sequence as any[]).flatMap(q => { const was = this.asks; this.asks = false; const r = this.rule(q), a = r.list ?? [r]; for (const k of a) if (k !== SILENT) k.asks ||= this.asks; this.asks ||= was; return a; }).filter(r => r !== SILENT); if (!l.length) return SILENT; // вложенные списки — подряд, молчащие — вон: первое подошедшее то же самое
        if (!l.some(r => r.hi !== undefined)) { const run: Rule = () => { for (const r of l) { const v = r(); if (v >= 0) return v; } return -1; }; run.list = l; return run; }
        // бедрок, сланец и жилы работают не на всякой высоте: у каждой — свой список, чтобы не спрашивать лишнее в каждой клетке толщи
        const { min, height } = this.c, at: Rule[][] = Array.from({ length: height + 1 }, (_, h) => l.filter(r => h + min >= (r.lo ?? -Infinity) && h + min < (r.hi ?? Infinity))), run: Rule = () => { for (const r of at[this.y - min]) { const v = r(); if (v >= 0) return v; } return -1; }; run.list = l; return run; }
      case 'condition': { const t = this.test(o.if_true); if (t === NEVER) return SILENT; const r = this.rule(o.then_run); if (r === SILENT) return SILENT; if (t === ALWAYS) return r; const q: Rule = () => t() ? r() : -1, y = (a: any) => a.absolute ?? (a.above_bottom !== undefined ? this.c.min + a.above_bottom : undefined), i = o.if_true; if (i.false_at_and_above) { q.hi = y(i.false_at_and_above); if (r.id !== undefined) { q.id = r.id; q.sure = y(i.true_at_and_below); } } if (i.type && bare(i.type) === 'above_preliminary_surface') q.up = true; return q; }
      case 'block': { const id = this.c.pal.id(full(o.result_state)), q: Rule = () => id; q.id = id; return q; }
      case 'bandlands': { const id = this.bands.map(b => this.c.pal.id(b)), off = this.lazy2(() => Math.round(f(this.noise('clay_bands_offset') * 4))); return () => id[(this.y + off() + 192) % 192]; }
      case 'ore_vein': return this.vein(o);
    }
    throw new Error('правило материала ' + o.type);
  }
  /** рудная жила: медь в граните, железо в туфе (OreVeinRule) */
  private vein(o: any): Rule {
    // жила бывает, только где общий для обеих шум дальше 0,4 от нуля: медь — выше, железо — ниже. Это видно уже по узлам сетки 4×8×4: между ними число плавное и дальше узлов не уходит. Три шума на клетку считаем только в коробке из таких ячеек (в трёх чанках из четырёх её нет вовсе)
    const { c } = this, sign = o.density.includes('copper') ? 1 : -1, g = this.d.sample('overworld/ore_vein/toggle', volume(5, 17, 5, c.cx * 16, c.min, c.cz * 16, 4, 8, 4)), span = this.d.heights(o.density) ?? [c.min, 56]; let ax = 4, bx = 0, ay = 16, by = 0, az = 4, bz = 0;
    for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) for (let y = Math.max(0, span[0] - c.min >> 3), e = Math.min(15, span[1] - 1 - c.min >> 3); y <= e; y++) { let near = false; for (let k = 0; k < 8 && !near; k++) near = g[((z + (k >> 2)) * 5 + x + (k >> 1 & 1)) * 17 + y + (k & 1)] * sign >= .39; if (!near) continue;
      ax = Math.min(ax, x); bx = Math.max(bx, x + 1); ay = Math.min(ay, y); by = Math.max(by, y + 1); az = Math.min(az, z); bz = Math.max(bz, z + 1); }
    if (!bx) return SILENT; const X = c.cx * 16 + ax * 4, Y = c.min + ay * 8, Z = c.cz * 16 + az * 4, W = (bx - ax) * 4, H = (by - ay) * 8, D = (bz - az) * 4, box = volume(W, H, D, X, Y, Z), part = (p: string) => this.d.sample(p, box), d = part(o.density);
    let lo = H, hi = 0; for (let i = 0; i < d.length; i++) if (d[i] > 0) { const h = i % H; if (h < lo) lo = h; if (h >= hi) hi = h + 1; } if (!hi) return SILENT;
    const rich = part(o.richness), gaps: Float32Array[] = [], gap = (i: number) => (gaps[i / H | 0] ??= this.d.sample(o.filler_gap, volume(1, H, 1, this.x, Y, this.z)))[i % H], rnd = cells(this.d.named('ore').positional()), [ore, raw, fill] = [o.ore_block, o.raw_ore_block, o.filler_block].map(s => c.pal.id(full(s))), chance = f(o.raw_ore_chance);
    const q: Rule = () => { const x = this.x - X, y = this.y - Y, z = this.z - Z; if (y < 0 || y >= H || x < 0 || x >= W || z < 0 || z >= D) return -1; const i = (z * W + x) * H + y; if (!(d[i] > 0)) return -1; const r = rnd.at(this.x, this.y, this.z); if (r.float() > d[i]) return -1; return r.float() < rich[i] && gap(i) < 0 ? r.float() < chance ? raw : ore : fill; }; q.lo = lo + Y; q.hi = hi + Y; q.box = [X, X + W, q.lo, q.hi, Z, Z + D]; return q;
  }
  /** число шума в клетке или столбике — одно на все условия чанка: полосы серных пещер спрашивали одно и то же три раза */ private points = new Map<string, () => number>();
  private test(o: any): Test {
    if (typeof o === 'string') o = this.rules.json.get('material_condition/' + bare(o)); const k = o.surface_depth_multiplier ?? 0, add = !!o.add_stone_depth, off = o.offset ?? 0, { c } = this, at = (a: any) => a.absolute ?? (a.above_bottom !== undefined ? c.min + a.above_bottom : c.min + c.height - 1 - a.below_top);
    switch (bare(o.type)) {
      case 'biome': { const l = new Set([o.biome_is].flat().map(bare)), has = [...this.set].filter(b => l.has(b)).length; if (!has) return NEVER; return has === this.set.size ? ALWAYS : this.lazy3(() => l.has(this.biome)); }
      case 'not': { const t = this.test(o.invert); return t === NEVER ? ALWAYS : t === ALWAYS ? NEVER : () => !t(); }
      case 'above_preliminary_surface': { const lo = this.lazy2(() => this.floor); return () => this.y >= lo(); }
      case 'hole': return () => this.depth <= 0;
      case 'steep': return () => this.gx <= -4 || this.gz >= 4;
      case 'temperature': return () => { const w = this.warm[this.biome]; return cold(w.t, w.patches, this.x, this.y, this.z, this.sea); };
      case 'stone_depth': { this.asks = true; const roof = o.surface_type === 'ceiling', wide = o.secondary_depth_range ?? 0, more = wide ? this.lazy2(() => Math.trunc((this.noise('surface_secondary') + 1) / 2 * wide)) : () => 0; return () => (roof ? this.below() : this.above) <= 1 + off + (o.add_surface_depth ? this.depth : 0) + more(); }
      case 'water': this.asks = true; return () => this.wet === DRY || this.y + (add ? this.above : 0) >= this.wet + off + this.depth * k;
      case 'y_above': { if (add) this.asks = true; const y = at(o.anchor); return () => this.y + (add ? this.above : 0) >= y + this.depth * k; }
      case 'noise_threshold': { const n = bare(o.noise), lo = o.min_threshold, hi = o.max_threshold, key = n + (o.is_3d ? ' 3d' : ''), v = this.points.get(key) ?? (o.is_3d ? this.lazy3(() => this.d.point(n, this.x, this.y, this.z)) : this.lazy2(() => this.noise(n))); this.points.set(key, v); return () => { const q = v(); return q >= lo && q <= hi; }; }
      case 'vertical_gradient': { const lo = at(o.true_at_and_below), hi = at(o.false_at_and_above), r = cells(this.d.named(o.random_name).positional()); return this.lazy3(() => this.y <= lo || this.y < hi && r.at(this.x, this.y, this.z).float() < 1 - (this.y - lo) / (hi - lo)); }
    }
    throw new Error('условие материала ' + o.type);
  }
  /** посчитать раз на столбик */ private lazy2<T>(g: () => T) { let at = -1, v: T; return () => { if (at !== this.column) { at = this.column; v = g(); } return v; }; }
  /** посчитать раз на клетку */ private lazy3<T>(g: () => T) { let at = -1, v: T; return () => { if (at !== this.cell) { at = this.cell; v = g(); } return v; }; }
  private go(x: number, z: number) { this.x = x; this.z = z; this.column++; this.cell++; this.depth = Math.trunc(this.noise('surface') * 2.75 + 3 + this.spot.at(x, 0, z).double() * .25); }
  /** сколько камня под клеткой (с ней самой). Спрашивают его только у потолков пещер, поэтому считается по просьбе; bed — низ этого камня, помнится на столбик */
  private bed = Infinity; private below() {
    const { c } = this, h = this.y - c.min, q = (this.z & 15) << 4 | this.x & 15; if (this.solo) return 1;
    if (this.bed > h) { let k = h - 1; for (; k >= 0; k--) { const b = c.ids[k << 8 | q]; if (b < 2 || b === this.liquid[0] || b === this.liquid[1]) break; } this.bed = k + 1; } return h - this.bed + 1;
  }
  private liquid: number[] = []; /** спросили про одну клетку, а не про столбик */ private solo = false;
  private at(y: number, above: number, wet: number) { this.y = y; this.above = above; this.wet = wet; this.cell++; this.who = null; }
  private slope(x: number, z: number) { const { c } = this, h = (a: number, b: number) => c.top('WORLD_SURFACE_WG', a, b); x &= 15; z &= 15; this.gx = h(Math.min(x + 1, 15), z) - h(Math.max(x - 1, 0), z); this.gz = h(x, Math.min(z + 1, 15)) - h(x, Math.max(z - 1, 0)); }
  private start(c: Chunk) { this.c = c; this.set = c.around; this.floors = null; this.who = null; this.points.clear(); return this.rule(this.root); }

  /** весь чанк. Возвращает «какой верх в этой клетке» — туннелям: под срезанной травой земля снова становится травой (topMaterial). Звать до следующего fill() */
  build(c: Chunk, stone: string): Look {
    const fast = this.fast(c); if (fast) return fast;
    const run = this.start(c), { pal, ids, min } = c, low = this.low(run, pal), S = pal.id(stone), water = pal.id(M + 'water[level=0]'), liquid = [water, pal.id(M + 'lava[level=0]')], air = (v: number) => v < 2, X = c.cx * 16, Z = c.cz * 16; this.liquid = liquid; this.solo = false; const badlands = this.set.has('eroded_badlands'), ice = this.set.has('frozen_ocean') || this.set.has('deep_frozen_ocean');
    for (let x = X; x < X + 16; x++) for (let z = Z; z < Z + 16; z++) { // порядок столбиков важен: столб бедленда меняет высоту — и уклон у следующего
      const q = (z & 15) << 4 | x & 15, start = c.top('WORLD_SURFACE_WG', x, z), top = badlands || ice ? c.biome(x, start, z) : ''; if (top === 'eroded_badlands') this.pillar(x, z, start, S, water);
      this.slope(x, z); this.go(x, z); this.bed = Infinity; let above = 0, wet = DRY, h = c.top('WORLD_SURFACE_WG', x, z) - min; const deep = low ? Math.max(0, Math.min(h + 1, this.floor - min)) : 0; // ниже — правила поверхности молчат
      for (; h >= deep; h--) {
        const v = h < c.height ? ids[h << 8 | q] : 0; if (air(v)) { above = 0; wet = DRY; continue; } if (v === liquid[0] || v === liquid[1]) { if (wet === DRY) wet = h + min + 1; continue; }
        above++; this.at(h + min, above, wet); const s = run(); if (s >= 0) c.paint(h << 8 | q, s, x, h + min, z);
      }
      if (low) for (; h >= 0; h--) { // толща: где правил нет — пропускаем, где правило одно и наверняка — кладём, не спрашивая
        const l = low.at[h]; if (!l.length) { h = low.next[h] + 1; continue; } const i = h << 8 | q, v = ids[i]; if (v < 2 || v === liquid[0] || v === liquid[1]) continue; const sure = low.sure[h]; if (sure) { ids[i] = sure; continue; }
        this.at(h + min, 0, DRY); for (const r of l) { const s = r(); if (s >= 0) { c.paint(i, s, x, h + min, z); break; } }
      }
      if (top === 'frozen_ocean' || top === 'deep_frozen_ocean') this.iceberg(x, z, start, this.floor, top, water);
    }
    return (x: number, y: number, z: number, under: boolean) => { this.solo = true; this.slope(x, z); this.go(x, z); this.at(y, 1, under ? y + 1 : DRY); return run(); };
  }
  // ─── НА RUST (surface.rs) ───
  private ready = new Map<string, Program | null>(); private pal: Chunk['pal'] | null = null; private slots: string[] = []; private loaded: Program | null = null;
  /** то же, что build(), но модулем; null — считать прежним кодом */
  private fast(c: Chunk) {
    const z = c.zones; if (!R || !z || c.height !== 384 || z.names.length > 128 || SPECIAL.some(b => c.around.has(b))) return null; if (this.pal !== c.pal) { this.ready.clear(); this.pal = c.pal; this.loaded = null; }
    this.c = c; this.set = c.around; this.floors = null; const key = [...this.set].sort().join(); let p = this.ready.get(key); if (p === undefined) this.ready.set(key, p = this.compile(z.names)); if (!p) return null;
    const { T } = R, { min, height, pal } = c, X = c.cx * 16, Z = c.cz * 16, i32 = (t: number, n: number) => new Int32Array(T[t].buffer, T[t].byteOffset, n); if (this.loaded !== p) { T[0].set(p.code); T[1].set(p.masks); this.loaded = p; }
    // общее на весь мир: зёрна, полосы бедленда, где лежат шумы
    new BigInt64Array(T[2].buffer, T[2].byteOffset, 32).set(this.seeds); i32(4, 192).set(this.bands.map(b => pal.id(b))); const s = i32(3, 256); this.slots.forEach((n, k) => { const l = this.d.noise(n.replace(' 3d', '')); s[k * 4] = lay(l); s[k * 4 + 1] = l.length; s[k * 4 + 2] = -1; });
    const floors = this.d.sample(this.level, volume(16, 1, 16, X, 0, Z)), F = i32(5, 256); for (let i = 0; i < 256; i++) F[i] = Math.floor(floors[i]);
    const rows = height >> 2, ids = T[7]; ids.set(z.ids); const veins = p.veins.map(o => this.vein(o)); i32(6, 24).fill(0); veins.forEach((v, k) => v.box && i32(6, 24).set(v.box, k * 6));
    ground.vein = (k, x, y, z) => { this.x = x; this.y = y; this.z = z; return veins[k](); }; ground.cold = (b, x, y, q) => { const w = this.warm[z.names[b]]; return cold(w.t, w.patches, x, y, q, this.sea); };
    const water = pal.id(M + 'water[level=0]'), lava = pal.id(M + 'lava[level=0]'); R.IDS.set(c.ids);
    const n = R.surface(X, min, Z, water, lava, rows, z.zoom.seed, p.deep); c.land(R.IDS); for (let i = 0; i < n; i++) { const m = R.MARKS[i]; c.marks.push([X + (m & 15), min + (m >> 8), Z + (m >> 4 & 15)]); }
    const look: Look = (x: number, y: number, z: number, under: boolean) => { this.slope(x, z); return R!.solo(x, y, z, +under, this.gx, this.gz); }; look.module = true; return look;
  }
  private seeds: bigint[] = [];
  /** правила — в команды для surface.rs; биомы, которых в чанке нет, выброшены. null — есть шум, который в память модуля не вошёл */
  private compile(names: string[]): Program | null {
    const { c, rules } = this, code: number[][] = [], masks: number[] = [], veins: any[] = [], { min, height, pal } = c, at = (a: any) => a.absolute ?? (a.above_bottom !== undefined ? min + a.above_bottom : min + height - 1 - a.below_top); let asks = false;
    const slot = (n: string) => { let k = this.slots.indexOf(n = bare(n)); if (k < 0) k = this.slots.push(n) - 1; return k; }, seed = (p: { lo: bigint, hi: bigint }) => { let k = 0; while (k < this.seeds.length && (this.seeds[k] !== p.lo || this.seeds[k + 1] !== p.hi)) k += 2; if (k === this.seeds.length) this.seeds.push(p.lo, p.hi); return k / 2; }; slot('surface'); seed(this.d.random as Xoro);
    const rule = (o: any) => typeof o === 'string' ? rules.json.get('material_rule/' + bare(o)) : o, cond = (o: any) => typeof o === 'string' ? rules.json.get('material_condition/' + bare(o)) : o;
    /** проверка: true и false — ответ известен заранее, иначе [номер, a, b, c, u, v] и «наоборот» */
    const test = (o: any): boolean | { q: number[], neg: boolean } => { o = cond(o); const k = o.surface_depth_multiplier ?? 0, add = +!!o.add_stone_depth, off = o.offset ?? 0, is = (...q: number[]) => ({ q, neg: false });
      switch (bare(o.type)) {
        case 'biome': { const l = new Set([o.biome_is].flat().map(bare)), has = [...this.set].filter(b => l.has(b)).length; if (!has || has === this.set.size) return !!has; const m = masks.length / 128; masks.push(...Array.from({ length: 128 }, (_, i) => +l.has(names[i]))); return is(1, m); }
        case 'not': { const t = test(o.invert); return typeof t === 'boolean' ? !t : { q: t.q, neg: !t.neg }; }
        case 'above_preliminary_surface': return is(2); case 'hole': return is(3); case 'steep': return is(4); case 'temperature': return is(5);
        case 'stone_depth': { asks = true; const wide = o.secondary_depth_range ?? 0; return is(6, +(o.surface_type === 'ceiling') | +!!o.add_surface_depth << 1, off, wide ? slot('surface_secondary') : -1, wide); }
        case 'water': asks = true; return is(7, add, 0, 0, off, k); case 'y_above': if (add) asks = true; return is(8, add, 0, 0, at(o.anchor), k);
        case 'noise_threshold': return is(o.is_3d ? 10 : 9, slot(o.noise + (o.is_3d ? ' 3d' : '')), 0, 0, o.min_threshold, o.max_threshold);
        case 'vertical_gradient': return is(11, seed(this.d.named(o.random_name).positional() as Xoro), at(o.true_at_and_below), at(o.false_at_and_above));
      }
      throw new Error('условие материала ' + o.type); };
    const emit = (q: number[], neg = false) => code.push([q[0], +neg, 0, q[1] ?? 0, q[2] ?? 0, q[3] ?? 0, q[4] ?? 0, q[5] ?? 0]) - 1;
    const write = (o: any) => { o = rule(o); switch (bare(o.type)) {
      case 'sequence': return void o.sequence.forEach(write);
      case 'condition': { const t = test(o.if_true); if (t === false) return; if (t === true) return write(o.then_run); const i = emit(t.q, t.neg); write(o.then_run); if (code.length === i + 1) code.pop(); else code[i][2] = code.length; return; }
      case 'block': { const s = full(o.result_state); return void emit([0, pal.id(s) | +/^minecraft:(water|lava)\b/.test(s) << 16]); }
      case 'bandlands': return void emit([13, slot('clay_bands_offset')]);
      case 'ore_vein': { let k = veins.indexOf(o); if (k < 0) k = veins.push(o) - 1; return void emit([12, k]); } }
      throw new Error('правило материала ' + o.type); };
    const flat = (o: any): any[] => { o = rule(o); if (bare(o.type) === 'sequence') return o.sequence.flatMap(flat); if (bare(o.type) === 'condition') { const t = test(o.if_true); return t === false ? [] : t === true ? flat(o.then_run) : [o]; } return [o]; };
    write(this.root); emit([14]); const low = flat(this.root).filter(o => o.if_true === undefined || bare(cond(o.if_true).type) !== 'above_preliminary_surface'); asks = false; let deep = code.length; low.forEach(write); emit([14]); if (asks) deep = -1;
    if (code.length > 2048 || masks.length > 128 * 128 || veins.length > 4 || this.slots.length > 64 || this.seeds.length > 32 || this.slots.some(n => lay(this.d.noise(n.replace(' 3d', ''))) < 0)) return null;
    const b = new ArrayBuffer(code.length * 40), v = new DataView(b); code.forEach((q, i) => { for (let k = 0; k < 6; k++) v.setInt32(i * 40 + k * 4, q[k], true); v.setFloat64(i * 40 + 24, q[6], true); v.setFloat64(i * 40 + 32, q[7], true); }); return { code: new Uint8Array(b), masks: Uint8Array.from(masks), veins, deep };
  }
  /** правила толщи — ниже поверхности: at — по высоте, next — ближайшая высота ниже, где они есть, sure — блок, который будет наверняка (0 — неизвестно). null — кому-то из них нужно знать, сколько камня вокруг: идём обычным путём */
  private low(run: Rule, pal: Chunk['pal']) {
    const l = (run.list ?? [run]).filter(r => !r.up && r !== SILENT); if (!run.list || l.some(r => r.asks)) return null; const { min, height } = this.c, at = Array.from({ length: height }, (_, h) => l.filter(r => h + min >= (r.lo ?? -Infinity) && h + min < (r.hi ?? Infinity))), next = new Int16Array(height), sure = new Uint16Array(height);
    for (let h = 0, last = -1; h < height; h++) { next[h] = last; if (at[h].length) last = h; const r = at[h][0]; if (r?.sure !== undefined && h + min <= r.sure && !/^minecraft:(water|lava)\b/.test(pal.list[r.id!])) sure[h] = r.id!; } return { at, next, sure };
  }
  /** каменный столб выветренного бедленда */
  private pillar(x: number, z: number, height: number, stone: number, water: number) {
    const { c } = this; this.x = x; this.z = z; const k = Math.min(Math.abs(this.noise('badlands_surface') * 8.25), f(this.noise('badlands_pillar', .2) * 15)); if (!(k > 0)) return;
    const roof = Math.abs(this.noise('badlands_pillar_roof', .75) * 1.5), top = Math.floor(64 + Math.min(k * k * 2.5, Math.ceil(roof * 50) + 24)); if (height > top) return;
    for (let y = top; y >= c.min; y--) { const v = c.idAt(x, y, z); if (v === stone) break; if (v === water) return; } for (let y = top; y >= c.min && c.idAt(x, y, z) < 2; y--) c.paint(c.index(x, y, z), stone, x, y, z);
  }
  /** айсберг замёрзшего океана */
  private iceberg(x: number, z: number, height: number, low: number, biome: string, water: number) {
    const { c, sea } = this, k = Math.min(Math.abs(this.noise('iceberg_surface') * 8.25), f(this.noise('iceberg_pillar', 1.28) * 15)); if (k <= 1.8) return;
    const roof = Math.abs(this.noise('iceberg_pillar_roof', 1.17) * 1.5); let top = Math.min(k * k * 1.2, Math.ceil(roof * 40) + 14); const w = this.warm[biome]; if (warmth(w.t, w.patches, x, sea, z, sea) > f(.1)) top -= 2; if (top <= 2) return;
    const bottom = sea - top - 7; top += sea; const r = this.spot.at(x, 0, z), deep = 2 + r.int(4), from = sea + 18 + r.int(10), snow = c.pal.id(M + 'snow_block'), ice = c.pal.id(M + 'packed_ice'); let n = 0;
    for (let y = Math.max(height, Math.trunc(top) + 1); y >= low; y--) { const v = c.idAt(x, y, z);
      if (v < 2 && y < Math.trunc(top) && r.double() > .01 || v === water && y > Math.trunc(bottom) && y < sea && r.double() > .15) { const s = n <= deep && y > from; if (s) n++; const i = c.index(x, y, z); if (i >= 0) c.paint(i, s ? snow : ice, x, y, z); } }
  }
}
/** программа правил для одного набора биомов */ type Program = { code: Uint8Array, masks: Uint8Array, veins: any[], /** с какой команды — толща; −1 — идти обычным путём */ deep: number };
/** столбы и айсберги считает прежний код */ const SPECIAL = ['eroded_badlands', 'frozen_ocean', 'deep_frozen_ocean'];
const NEVER: Test = () => false, ALWAYS: Test = () => true, SILENT: Rule = () => -1;
