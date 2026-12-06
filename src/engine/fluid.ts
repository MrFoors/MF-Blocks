// Вода и лава как в Minecraft Java (FlowingFluid, WaterFluid, LavaFluid, LiquidBlock):
// · течёт по тикам (20 в секунду): вода — раз в 5 тиков, на 7 клеток от источника; лава (верхний мир) — раз в 30 тиков
//   (иногда в 4 раза медленнее), на 3 клетки; вниз — столбом без убывания;
// · растекается в сторону ближайшей ямки (вода ищет её в 4 клетках, лава — в 2), если ямки нет — во все стороны;
// · бесконечный источник: клетка воды между двумя (и больше) источниками над твёрдым блоком или над источником — сама источник;
// · убрали источник — течение высыхает так же по тикам;
// · лава у воды: источник — обсидиан, течение — булыжник; лава, стекающая в воду, — камень; на почве душ у синего льда — базальт;
// · течение смывает траву, цветы, саженцы, посевы, факелы, редстоун, паутину, снег; в двери, таблички, лестницы, тростник не заходит;
//   в блок, который можно залить (ступеньки, плиты…), течение не входит — его заливает только источник;
// · сухой бетон, которого коснулась вода, застывает.
// Высота поверхности и направление течения — для отрисовки (как LiquidBlockRenderer) и для игрока (вода сносит).
// Без интерфейса — проверка: npm test (tests/fluid.test.ts). Клетки — целые x,y,z; ниже y = 0 — пол (твёрдый).

export type Get = (x: number, y: number, z: number) => string | undefined;
export type Fl = { t: 'water' | 'lava', a: number, fall: boolean, src: boolean, box: boolean }; // a — количество 1…8; box — блок, залитый водой (ступенька…, ламинария)

const nm = (s: string) => s.replace(/^minecraft:/, '').replace(/\[.*$/, '');
const lvl = (s: string) => { const m = /[[,]level=(\d+)/.exec(s); return m ? +m[1] : 0; };
const AQUA = /^(kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)$/; // в игре это вода-источник, в которой растение
/** жидкость в клетке (null — нет) */
export function fluidOf(s: string | undefined): Fl | null {
  if (!s) return null;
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

// смывает: то, что не мешает ходить и не заливается водой (в игре — !blocksMotion и не LiquidBlockContainer)
const WASH = /^(fire|soul_fire|short_grass|grass|tall_grass|fern|large_fern|dead_bush|bush|firefly_bush|short_dry_grass|tall_dry_grass|vine|[a-z_]+_sapling|dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z]+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|rose_bush|peony|pitcher_plant|pink_petals|wildflowers|leaf_litter|cactus_flower|open_eyeblossom|closed_eyeblossom|brown_mushroom|red_mushroom|crimson_fungus|warped_fungus|crimson_roots|warped_roots|nether_sprouts|wheat|carrots|potatoes|beetroots|melon_stem|pumpkin_stem|attached_melon_stem|attached_pumpkin_stem|torchflower_crop|pitcher_crop|nether_wart|sweet_berry_bush|torch|wall_torch|soul_torch|soul_wall_torch|redstone_torch|redstone_wall_torch|copper_torch|copper_wall_torch|redstone_wire|repeater|comparator|tripwire|cobweb|snow|cave_vines|cave_vines_plant|twisting_vines|twisting_vines_plant|weeping_vines|weeping_vines_plant|spore_blossom|air|cave_air|void_air)$/;
// не мешают ходить, но жидкость в них не заходит (в игре — двери, таблички, лестница, тростник, пузыри, порталы)
const STOP = /(_door|_sign|_hanging_sign|^ladder|^sugar_cane|^bubble_column|_portal|^end_gateway|^structure_void)$/;
const box = (s: string) => /waterlogged=/.test(s) || AQUA.test(nm(s)); // LiquidBlockContainer
/** твёрдый (isSolid / blocksMotion): на нём стоит вода, сквозь него не течёт */
export const solid = (s: string | undefined) => !!s && !fluidOf(s) && !WASH.test(nm(s)) && !/^(water|lava)$/.test(nm(s));

const DIRS: [string, number, number][] = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]]; // порядок как Direction.Plane.HORIZONTAL
const OPP: Record<string, string> = { north: 'south', south: 'north', east: 'west', west: 'east' };
export const DROP = { water: 1, lava: 2 }, SLOPE = { water: 4, lava: 2 }, DELAY = { water: 5, lava: 30 };
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z;

export class Fluids {
  time = 0;
  private due = new Map<string, number>(); private q = new Map<number, string[]>();
  changed = new Set<string>(); // что поменяла жидкость с прошлого забора (take)
  get: Get; put: (x: number, y: number, z: number, s: string | null) => void; rnd: () => number;
  constructor(get: Get, put: (x: number, y: number, z: number, s: string | null) => void, rnd = Math.random) { this.get = get; this.put = put; this.rnd = rnd; }
  private g(x: number, y: number, z: number) { return y < 0 ? 'minecraft:bedrock' : this.get(x, y, z); } // ниже нуля — пол
  get busy() { return this.due.size > 0; }
  take() { const c = [...this.changed]; this.changed.clear(); return c; }
  clear() { this.due.clear(); this.q.clear(); }

  /** клетки поменяли снаружи (правка, отмена): они и соседи — как neighborChanged в игре */
  touch(keys: Iterable<string>) { for (const k of keys) { const [x, y, z] = k.split(',').map(Number); this.update(x, y, z); } }

  /** один тик мира: выполнить запланированное на этот тик */
  step(limit = 65536) {
    this.time++;
    const list = this.q.get(this.time); if (!list) return;
    this.q.delete(this.time);
    let n = 0;
    for (const k of list) {
      if (this.due.get(k) !== this.time) continue; this.due.delete(k);
      if (n++ >= limit) { this.schedule(k, 1); continue; } // слишком много за тик — остаток на следующий
      const [x, y, z] = k.split(',').map(Number); this.tick(x, y, z);
    }
  }

  private schedule(k: string, d: number) { if (this.due.has(k)) return; const t = this.time + d; this.due.set(k, t); let l = this.q.get(t); if (!l) this.q.set(t, l = []); l.push(k); }

  private set(x: number, y: number, z: number, s: string | null) { if (y < 0) return; this.put(x, y, z, s); this.changed.add(K(x, y, z)); this.update(x, y, z); }

  // клетка и её соседи после перемены: лава у воды застывает, сухой бетон у воды — тоже; жидкость — тик через свою задержку
  private update(x: number, y: number, z: number) {
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const X = x + dx, Y = y + dy, Z = z + dz; if (Y < 0) continue;
      const s = this.get(X, Y, Z); if (!s) continue;
      if (/_concrete_powder$/.test(nm(s))) { if (this.wet(X, Y, Z)) this.set(X, Y, Z, s.replace(/_concrete_powder\b/, '_concrete')); continue; }
      const f = fluidOf(s); if (!f) continue;
      if (f.t === 'lava' && this.react(X, Y, Z, f)) continue;
      this.schedule(K(X, Y, Z), DELAY[f.t]);
    }
  }
  private wet(x: number, y: number, z: number) { return [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].some(([dx, dy, dz]) => fluidOf(this.get(x + dx, y + dy, z + dz))?.t === 'water'); }
  // LiquidBlock.shouldSpreadLiquid: вода сверху или сбоку — обсидиан (источник) или булыжник; почва душ снизу и синий лёд рядом — базальт
  private react(x: number, y: number, z: number, f: Fl) {
    const soul = nm(this.g(x, y - 1, z) || '') === 'soul_soil';
    for (const [dx, dy, dz] of [[0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]) {
      const n = this.get(x + dx, y + dy, z + dz);
      if (fluidOf(n)?.t === 'water') { this.set(x, y, z, f.src ? 'minecraft:obsidian' : 'minecraft:cobblestone'); return true; }
      if (soul && n && nm(n) === 'blue_ice') { this.set(x, y, z, 'minecraft:basalt[axis=y]'); return true; }
    }
    return false;
  }

  private tick(x: number, y: number, z: number) {
    const s = this.get(x, y, z); let f = fluidOf(s); if (!f) return;
    if (!f.src) {
      const nf = this.newLiquid(x, y, z, f.t);
      if (!nf) { this.set(x, y, z, null); return; }
      if (!same(nf, f)) { this.schedule(K(x, y, z), this.spreadDelay(f, nf)); this.set(x, y, z, stateOf(nf)); f = nf; }
    }
    this.spread(x, y, z, f);
  }
  // LavaFluid.getSpreadDelay: лава, которая поднимается, — чаще всего вчетверо медленнее
  private spreadDelay(cur: Fl, next: Fl) { let d = DELAY[cur.t]; if (cur.t === 'lava' && !cur.fall && !next.fall && next.a > cur.a && Math.floor(this.rnd() * 4) !== 0) d *= 4; return d; }

  // FlowingFluid.getNewLiquid: какой жидкость должна стать в клетке по соседям
  newLiquid(x: number, y: number, z: number, t: Fl['t']): Fl | null {
    let max = 0, srcs = 0;
    for (const [, dx, dz] of DIRS) { const n = fluidOf(this.get(x + dx, y, z + dz)); if (n && n.t === t) { if (n.src) srcs++; max = Math.max(max, n.a); } }
    if (srcs >= 2 && t === 'water') { const b = this.g(x, y - 1, z), bf = fluidOf(b); if (solid(b) || bf && bf.t === t && bf.src) return source(t); }
    const up = fluidOf(this.get(x, y + 1, z)); if (up && up.t === t) return flowing(t, 8, true);
    const k = max - DROP[t]; return k <= 0 ? null : flowing(t, k);
  }
  private canHoldAny(s: string | undefined) { if (!s) return true; if (box(s)) return true; const n = nm(s); if (n === 'water' || n === 'lava') return true; if (STOP.test(n)) return false; return WASH.test(n); }
  private canHoldSpecific(s: string | undefined, f: Fl | null) { return !s || !box(s) ? true : !!f && f.t === 'water' && f.src && /waterlogged=false/.test(s); }
  private canMaybePass(t: Fl['t'], s: string | undefined) { const f = fluidOf(s); return !(f && f.t === t && f.src) && this.canHoldAny(s); }
  private canPass(t: Fl['t'], s: string | undefined) { return this.canMaybePass(t, s) && this.canHoldSpecific(s, flowing(t, 1)); }
  // FluidState.canBeReplacedWith: в пустое — можно; воду заменяет только лава сверху; лаву (не ниже 4/9) — вода
  private replaceable(x: number, y: number, z: number, s: string | undefined, by: Fl['t'], down: boolean) {
    const f = fluidOf(s); if (!f) return true;
    if (f.t === 'water') return down && by !== 'water';
    return this.height(x, y, z, f) >= 4 / 9 && by === 'water';
  }
  /** высота жидкости в клетке (0…1): над ней та же — до верха; иначе количество / 9 */
  height(x: number, y: number, z: number, f = fluidOf(this.get(x, y, z))) { if (!f) return 0; const u = fluidOf(this.get(x, y + 1, z)); return u && u.t === f.t ? 1 : f.a / 9; }
  private hole(t: Fl['t'], x: number, y: number, z: number) { // ямка: под клеткой та же жидкость или туда можно течь
    if (y - 1 < 0) return false; const b = this.get(x, y - 1, z), bf = fluidOf(b);
    return bf && bf.t === t ? true : this.canHoldAny(b) && this.canHoldSpecific(b, flowing(t, 1));
  }

  private spread(x: number, y: number, z: number, f: Fl) {
    const t = f.t, b = this.g(x, y - 1, z);
    if (y - 1 >= 0 && this.canMaybePass(t, b)) {
      const nf = this.newLiquid(x, y - 1, z, t);
      if (nf && this.replaceable(x, y - 1, z, b, nf.t, true) && this.canHoldSpecific(b, nf)) {
        this.spreadTo(x, y - 1, z, true, nf);
        if (this.sources(x, y, z, t) >= 3) this.sides(x, y, z, f);
        return;
      }
    }
    if (f.src || !this.hole(t, x, y, z)) this.sides(x, y, z, f);
  }
  private sources(x: number, y: number, z: number, t: Fl['t']) { let n = 0; for (const [, dx, dz] of DIRS) { const o = fluidOf(this.get(x + dx, y, z + dz)); if (o && o.t === t && o.src) n++; } return n; }
  private sides(x: number, y: number, z: number, f: Fl) {
    const i = f.fall ? 7 : f.a - DROP[f.t]; if (i <= 0) return;
    for (const [dx, dz, nf] of this.getSpread(x, y, z, f.t)) this.spreadTo(x + dx, y, z + dz, false, nf);
  }
  // FlowingFluid.getSpread: в какие стороны течь — к ближайшей ямке (поиск на SLOPE клеток), иначе во все свободные
  private getSpread(x: number, y: number, z: number, t: Fl['t']) {
    let best = 1000; let out: [number, number, Fl | null][] = [];
    for (const [d, dx, dz] of DIRS) {
      const X = x + dx, Z = z + dz, s = this.get(X, y, Z);
      if (!this.canMaybePass(t, s)) continue;
      const nf = this.newLiquid(X, y, Z, t);
      if (!this.canHoldSpecific(s, nf)) continue;
      const j = this.hole(t, X, y, Z) ? 0 : this.slope(t, X, y, Z, 1, OPP[d]);
      if (j < best) out = [];
      if (j <= best) { if (this.replaceable(X, y, Z, s, t, false)) out.push([dx, dz, nf]); best = j; }
    }
    return out;
  }
  private slope(t: Fl['t'], x: number, y: number, z: number, depth: number, from: string): number {
    let best = 1000;
    for (const [d, dx, dz] of DIRS) {
      if (d === from) continue;
      const X = x + dx, Z = z + dz;
      if (!this.canPass(t, this.get(X, y, Z))) continue;
      if (this.hole(t, X, y, Z)) return depth;
      if (depth < SLOPE[t]) best = Math.min(best, this.slope(t, X, y, Z, depth + 1, OPP[d]));
    }
    return best;
  }
  private spreadTo(x: number, y: number, z: number, down: boolean, nf: Fl | null) {
    const s = this.get(x, y, z);
    if (down && nf?.t === 'lava' && fluidOf(s)?.t === 'water') { if (!box(s!)) this.set(x, y, z, 'minecraft:stone'); return; } // лава в воду — камень
    if (s && box(s)) { if (nf && nf.t === 'water' && nf.src && /waterlogged=false/.test(s)) this.set(x, y, z, s.replace('waterlogged=false', 'waterlogged=true')); return; }
    this.set(x, y, z, nf ? stateOf(nf) : null);
  }
}

// ─── ВЫСОТА И ТЕЧЕНИЕ (LiquidBlockRenderer, FlowingFluid.getFlow) ──────────────────────
// h(x,y,z) для своей жидкости: 1 — над клеткой та же жидкость, иначе количество/9; нет жидкости: 0 — пусто, −1 — твёрдое
/** высоты углов поверхности [северо-запад, северо-восток, юго-запад, юго-восток], 0…1 от низа клетки */
export function corners(h: (x: number, y: number, z: number) => number, x: number, y: number, z: number): number[] {
  const self = h(x, y, z); if (self >= 1) return [1, 1, 1, 1];
  const n = h(x, y, z - 1), s = h(x, y, z + 1), e = h(x + 1, y, z), w = h(x - 1, y, z);
  const avg = (a: number, b: number, dx: number, dz: number) => {
    if (a >= 1 || b >= 1) return 1;
    let sum = 0, wt = 0; const add = (v: number) => { if (v >= .8) { sum += v * 10; wt += 10; } else if (v >= 0) { sum += v; wt++; } };
    if (a > 0 || b > 0) { const d = h(x + dx, y, z + dz); if (d >= 1) return 1; add(d); }
    add(self); add(a); add(b);
    return wt ? sum / wt : 0;
  };
  return [avg(n, w, -1, -1), avg(n, e, 1, -1), avg(s, w, -1, 1), avg(s, e, 1, 1)];
}
/** направление течения (единичное [x, y, z] или нули). own(x,y,z): своя жидкость — количество/9, нет жидкости — 0, другая — −1;
 *  blocks — твёрдое (сквозь не течёт); fall — падающая (у стены тянет вниз) */
export function flowVec(own: (x: number, y: number, z: number) => number, blocks: (x: number, y: number, z: number) => boolean, x: number, y: number, z: number, fall: boolean): number[] {
  const me = own(x, y, z); let vx = 0, vz = 0;
  for (const [, dx, dz] of DIRS) {
    const X = x + dx, Z = z + dz; let f = own(X, y, Z), d = 0; if (f < 0) continue;
    if (f === 0) { if (!blocks(X, y, Z)) { const b = own(X, y - 1, Z); if (b > 0) d = me - (b - .8888889); } }
    else d = me - f;
    if (d !== 0) { vx += dx * d; vz += dz * d; }
  }
  let v = [vx, 0, vz];
  if (fall) for (const [, dx, dz] of DIRS) if (blocks(x + dx, y, z + dz) || blocks(x + dx, y + 1, z + dz)) { const l = Math.hypot(vx, vz); v = l ? [vx / l, -6, vz / l] : [0, -6, 0]; break; }
  const l = Math.hypot(v[0], v[1], v[2]); return l ? v.map(c => c / l) : [0, 0, 0];
}
