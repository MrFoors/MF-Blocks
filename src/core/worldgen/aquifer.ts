// Вода и лава под землёй (Aquifer): мир поделён на ячейки 16×12×16, у каждой случайный центр и свой уровень жидкости — море, свой водоём, лава или сухо.
// Клетку решают три ближайших центра: на границе разных уровней встаёт каменная перегородка. Решение — и для пустот формулы, и для туннелей (плотность 0)
import { cells, type Cells } from './random.ts';
import { volume, type Density } from './density.ts';
import { lay, own, owner, R, type Asked } from './rust.ts';

/** что в клетке: камень остаётся, пусто, вода, лава */
export const STONE = 0, AIR = 1, WATER = 2, LAVA = 3;
/** уровень ячейки: ниже level — жидкость type */
type Fluid = { level: number, type: number };
const NEVER = -32512, FAR = 2147483647, DEEP_LAVA = -54, FLOW = 1 - 44 / 25, RIGHT = 5;
const near = (a: number, b: number) => 1 - (b - a) / 25, same = (a: Fluid, b: Fluid) => a.level === b.level && a.type === b.type, at = (s: Fluid, y: number) => y < s.level ? s.type : AIR;
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v, map = (v: number, a: number, b: number, c: number, d: number) => c + (v - a) / (b - a) * (d - c);
/** куда смотрит ячейка, проверяя, не близко ли поверхность, — в чанках */
const AROUND = [[0, 0], [-2, -1], [-1, -1], [0, -1], [1, -1], [-3, 0], [-2, 0], [-1, 0], [1, 0], [-2, 1], [-1, 1], [0, 1], [1, 1]];

export type AquiferRules = { barrier: any, exclusion: any, fluid_level_floodedness: any, fluid_level_spread: any, lava: any, surface_level: any };
/** общее для всех чанков мира: примерная высота земли считается плитками 16×16 и помнится */
export class AquiferWorld {
  readonly d: Density; readonly rules: AquiferRules; readonly random: Cells; readonly sea: number; private tiles = new Map<number, Int16Array>(); private last = NaN; private tile: Int16Array | undefined; private flood: Fluid; private lava: Fluid = { level: DEEP_LAVA, type: LAVA };
  constructor(d: Density, rules: AquiferRules, sea: number) { this.d = d; this.rules = rules; this.sea = sea; this.random = cells(d.named('aquifer').positional()); this.flood = { level: sea, type: WATER }; }
  surface(x: number, z: number) {
    const cx = x >> 4, cz = z >> 4, k = cx * 4194304 + cz; let t = k === this.last ? this.tile : this.tiles.get(k);
    if (!t) { if (this.tiles.size > 4096) this.tiles.clear(); this.tiles.set(k, t = Int16Array.from(this.d.sample(this.rules.surface_level, volume(4, 1, 4, cx * 16, 0, cz * 16, 4, 1, 4)), Math.floor)); } this.last = k; this.tile = t;
    return t[(z >> 2 & 3) << 2 | x >> 2 & 3];
  }
  /** решённые ячейки: одну и ту же спрашивают до девяти чанков вокруг, а решение зависит только от места */ private wells = new Map<number, Fluid>();
  well(x: number, y: number, z: number, decide: () => Fluid) { const k = ((x >> 4 & 2097151) * 2097152 + (z >> 4 & 2097151)) * 128 + Math.floor(y / 12) + 32; let v = this.wells.get(k); if (!v) { if (this.wells.size > 32768) this.wells.clear(); this.wells.set(k, v = decide()); } return v; }
  /** жидкость «вообще»: внизу лава, выше — море */
  global(y: number): Fluid { return y < DEEP_LAVA ? this.lava : this.flood; }
}

/** без водоёмов (Aquifer.createDisabled): ниже моря — жидкость мира, выше — пусто, и ничего не течёт */
export const still = (sea: number, fluid: number) => ({ flows: false, cell: (_x: number, y: number, _z: number, density: number) => density > 0 ? STONE : y < sea ? fluid : AIR });
/** расчёт для одного чанка */
export class Aquifer implements Asked {
  /** после cell(): жидкость здесь должна потечь, когда чанк готов */ flows = false;
  private w: AquiferWorld; private x0: number; private y0: number; private z0: number; private at3: Int32Array; private status: (Fluid | undefined)[]; private known: Uint8Array; /** выше — только «вообще»: воздух или море */ readonly high: number;
  constructor(w: AquiferWorld, cx: number, cz: number, min: number, height: number) {
    this.w = w; this.x0 = cx * 16 - RIGHT >> 4; this.z0 = cz * 16 - RIGHT >> 4; this.y0 = Math.floor((min + 1) / 12) - 1; const n = 9 * (Math.floor((min + height) / 12) + 1 - this.y0 + 1); // по x и z — по три ячейки
    this.at3 = new Int32Array(n * 3); this.known = new Uint8Array(n); this.status = Array(n);
    let top = -Infinity; for (let x = this.x0 * 16; x <= (this.x0 + 2) * 16 + 9; x += 4) for (let z = this.z0 * 16; z <= (this.z0 + 2) * 16 + 9; z += 4) top = Math.max(top, w.surface(x, z)); this.high = (Math.floor((top + 8 + 12) / 12) + 1) * 12 + 10;
  }
  /** чанк — модулю land.rs: дальше и cell() спрашивает его. Прежний код ниже — тот же счёт, если модуля нет */
  fast(r: NonNullable<typeof R>) { own(this); const b = this.w.rules.barrier, l = b.type === 'minecraft:noise' && !b.shift_x && !b.shift_y && !b.shift_z ? this.w.d.noise(b.noise) : null, i = l ? lay(l) : -1; r.barrier(i, i < 0 ? 0 : l!.length, b.xz_scale ?? 1, b.y_scale ?? 1); r.water(this.x0, this.y0, this.z0, this.high, this.w.sea); }
  place3(gx: number, gy: number, gz: number, out: Int32Array, o: number) { const r = this.w.random.at(gx, gy, gz); out[o] = gx * 16 + r.int(10); out[o + 1] = gy * 12 + r.int(9); out[o + 2] = gz * 16 + r.int(10); }
  level3(x: number, y: number, z: number) { return this.w.well(x, y, z, () => this.decide(x, y, z)); }
  wall3(x: number, y: number, z: number) { return this.w.d.value(this.w.rules.barrier, x, y, z); }
  cell(x: number, y: number, z: number, density: number): number {
    if (R && owner() === this) { const r = R.one(x, y, z, density); this.flows = r > 3; return r & 3; }
    this.flows = false; if (density > 0) return STONE; const w = this.w, all = w.global(y); if (y > this.high) return at(all, y); if (at(all, y) === LAVA) return LAVA;
    const gx = (x - RIGHT >> 4) - this.x0, gy = Math.floor((y + 1) / 12) - this.y0, gz = (z - RIGHT >> 4) - this.z0, P = this.at3, L = this.twelve, g = (gy * 3 + gz) * 3 + gx; let d1 = FAR, d2 = FAR, d3 = FAR, d4 = FAR, i1 = 0, i2 = 0, i3 = 0, i4 = 0;
    if (g !== this.group) { this.group = g; let n = 0; for (let a = 0; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = 0; c <= 1; c++) { const i = ((gy + b) * 3 + gz + c) * 3 + gx + a; if (!this.known[i]) this.place(i, gx + a + this.x0, gy + b + this.y0, gz + c + this.z0); L[n++] = i; } } // двенадцать ячеек вокруг: у клеток столбика подряд — одни и те же
    for (let n = 0; n < 12; n++) {
      const i = L[n], o = i * 3, dx = P[o] - x, dy = P[o + 1] - y, dz = P[o + 2] - z, q = dx * dx + dy * dy + dz * dz; if (q > d4) continue;
      if (d1 >= q) { i4 = i3; i3 = i2; i2 = i1; i1 = i; d4 = d3; d3 = d2; d2 = d1; d1 = q; } else if (d2 >= q) { i4 = i3; i3 = i2; i2 = i; d4 = d3; d3 = d2; d2 = q; } else if (d3 >= q) { i4 = i3; i3 = i; d4 = d3; d3 = q; } else { i4 = i; d4 = q; }
    }
    const s1 = this.fluid(i1), n12 = near(d1, d2), here = at(s1, y);
    if (n12 <= 0) { this.flows = n12 >= FLOW && !same(s1, this.fluid(i2)); return here; }
    if (here === WATER && at(w.global(y - 1), y - 1) === LAVA) { this.flows = true; return here; }
    this.wall = NaN; const s2 = this.fluid(i2); if (density + n12 * this.pressure(x, y, z, s1, s2) > 0) return STONE;
    const s3 = this.fluid(i3), n13 = near(d1, d3), n23 = near(d2, d3); if (n13 > 0 && density + n12 * n13 * this.pressure(x, y, z, s1, s3) > 0) return STONE; if (n23 > 0 && density + n12 * n23 * this.pressure(x, y, z, s2, s3) > 0) return STONE;
    this.flows = !same(s1, s2) || n23 >= FLOW && !same(s2, s3) || n13 >= FLOW && !same(s1, s3) || n13 >= FLOW && near(d1, d4) >= FLOW && !same(s1, this.fluid(i4)); return here;
  }
  private wall = NaN; private group = -1; private twelve = new Int32Array(12);
  private place(i: number, gx: number, gy: number, gz: number) { this.known[i] = 1; this.place3(gx, gy, gz, this.at3, i * 3); }
  /** сколько камня между двумя водоёмами: больше всего — посередине между уровнями */
  private pressure(x: number, y: number, z: number, a: Fluid, b: Fluid) {
    const p = at(a, y), q = at(b, y); if (p === LAVA && q === WATER || p === WATER && q === LAVA) return 2; const gap = Math.abs(a.level - b.level); if (!gap) return 0;
    const above = y + .5 - .5 * (a.level + b.level), in1 = gap / 2 - Math.abs(above), c = above > 0 ? in1 : 3 + in1, g = above > 0 ? c > 0 ? c / 1.5 : c / 2.5 : c > 0 ? c / 3 : c / 10;
    if (g < -2 || g > 2) return 2 * g; if (Number.isNaN(this.wall)) this.wall = this.w.d.value(this.w.rules.barrier, x, y, z); return 2 * (this.wall + g);
  }
  private fluid(i: number): Fluid { return this.status[i] ??= this.level3(this.at3[i * 3], this.at3[i * 3 + 1], this.at3[i * 3 + 2]); }
  private decide(x: number, y: number, z: number): Fluid {
    const { w } = this, all = w.global(y), { d, rules } = w; let low = FAR, sunk = false;
    for (const [a, b] of AROUND) { const top = w.surface(x + a * 16, z + b * 16), up = top + 8, own = !a && !b; if (own && y - 12 > up) return all; const pokes = y + 12 > up;
      if (pokes || own) { const g = w.global(up); if (at(g, up) !== AIR) { if (own) sunk = true; if (pokes) return g; } } low = Math.min(low, top); }
    let level = NEVER;
    if (!(d.value(rules.exclusion, x, y, z) > 0)) { const k = sunk ? map(clamp((low + 8 - y) / 64, 0, 1), 0, 1, 1, 0) : 0, n = clamp(d.value(rules.fluid_level_floodedness, x, y, z), -1, 1);
      if (n - map(k, 1, 0, -.3, .8) > 0) level = all.level;
      else if (n - map(k, 1, 0, -.8, .4) > 0) { const s = Math.fround(d.value(rules.fluid_level_spread, Math.floor(x / 16), Math.floor(y / 40), Math.floor(z / 16)) * 10); level = Math.min(low, Math.floor(y / 40) * 40 + 20 + Math.floor(s / 3) * 3); } }
    let type = all.type; if (level <= -10 && level !== NEVER && type !== LAVA && Math.abs(d.value(rules.lava, Math.floor(x / 64), Math.floor(y / 40), Math.floor(z / 64))) > .3) type = LAVA; return { level, type };
  }
}
