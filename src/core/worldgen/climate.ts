// Биом по климату (Climate, MultiNoiseBiomeSource): в клетке 4×4×4 шесть чисел формулы — тепло, влажность, материк, эрозия, глубина, хребты; берётся строка таблицы,
// до которой они ближе всего. Таблица — из игры (docs/worldgen.md, раздел 10). Строк тысячи, поэтому они собраны в дерево коробок: далёкие ветки не смотрим.
// Дерево — той же формы, что в игре: при равном расстоянии решает порядок обхода
import type { Density } from './density.ts';
import { Rims, volume } from './density.ts';

/** строка: [от, до] шести чисел, смещение, номер биома; числа — ×10000, целые */
export type ClimateTable = { biomes: string[], rows: number[][] };
type Node = { box: number[], kids?: Node[], biome: number };
const D = 7, FAN = 19, half = (n: Node, d: number) => Math.trunc((n.box[d * 2] + n.box[d * 2 + 1]) / 2);
const wrap = (kids: Node[]): Node => { const box = [...kids[0].box]; for (const k of kids) for (let d = 0; d < D; d++) { box[d * 2] = Math.min(box[d * 2], k.box[d * 2]); box[d * 2 + 1] = Math.max(box[d * 2 + 1], k.box[d * 2 + 1]); } return { box, kids, biome: -1 }; };
const order = (l: Node[], from: number, abs: boolean) => l.sort((a, b) => { for (let i = 0; i < D; i++) { const d = (from + i) % D, p = half(a, d), q = half(b, d), v = abs ? Math.abs(p) - Math.abs(q) : p - q; if (v) return v; } return 0; });
function build(l: Node[]): Node {
  if (l.length === 1) return l[0]; const far = (n: Node) => { let s = 0; for (let d = 0; d < D; d++) s += Math.abs(half(n, d)); return s; };
  if (l.length <= FAN) return wrap(l.sort((a, b) => far(a) - far(b)));
  const size = FAN ** Math.floor(Math.log(l.length - .01) / Math.log(FAN)); let least = Infinity, by = -1, best: Node[] = [];
  for (let d = 0; d < D; d++) { order(l, d, false); const parts: Node[] = []; for (let i = 0; i < l.length; i += size) parts.push(wrap(l.slice(i, i + size))); let cost = 0; for (const p of parts) for (let e = 0; e < D; e++) cost += p.box[e * 2 + 1] - p.box[e * 2]; if (cost < least) { least = cost; by = d; best = parts; } }
  return wrap(order(best, by, true).map(p => build(p.kids!)));
}

const PARTS = ['temperature', 'vegetation', 'continents', 'erosion', 'depth', 'ridges'].map(p => 'minecraft:overworld/' + p), f = Math.fround, whole = (v: number) => Math.trunc(f(v * 10000)) + 0;
export class Climate {
  readonly biomes: string[]; /** какие части формулы нужны — для Terrain.load */ static readonly parts = PARTS;
  // дерево одним списком чисел: дети узла лежат подряд (first, count; 0 — строка таблицы), у узла — шесть пар «от, до». Смещение у обычного мира всегда 0, в счёт не идёт
  private box: Int32Array; private first: Int32Array; private count: Uint8Array; private biome: Int16Array; private at = new Int32Array(6); private best = 0; private least = 0;
  constructor(t: ClimateTable) {
    this.biomes = t.biomes; if (t.rows.some(r => r[12])) throw new Error('климат: смещение'); const all = [build(t.rows.map(r => ({ box: [...r.slice(0, 12), r[12], r[12]], biome: r[13] })))]; for (let i = 0; i < all.length; i++) for (const k of all[i].kids ?? []) all.push(k);
    const n = all.length; this.box = new Int32Array(n * 12); this.first = new Int32Array(n); this.count = new Uint8Array(n); this.biome = new Int16Array(n); let next = 1; all.forEach((q, i) => { this.box.set(q.box.slice(0, 12), i * 12); this.biome[i] = q.biome; this.first[i] = next; this.count[i] = q.kids?.length ?? 0; next += this.count[i]; });
  }
  /** квадрат расстояния до коробки; не ближе max — дальше не считаем */
  private far(n: number, max: number) { const { at, box } = this; let s = 0; for (let d = 0, b = n * 12; d < 6; d++, b += 2) { const v = at[d], lo = box[b], hi = box[b + 1], o = v > hi ? v - hi : v < lo ? lo - v : 0; if (o) { s += o * o; if (s >= max) return s; } } return s; }
  private search(n: number) { for (let k = this.first[n], e = k + this.count[n]; k < e; k++) { const d = this.far(k, this.least); if (d >= this.least) continue; if (this.count[k]) this.search(k); else { this.least = d; this.best = k; } } }
  /** номер биома по шести целым. Начинаем с прошлой находки: дальше неё не смотрим. На ответ это не влияет — при равном расстоянии всё равно решает порядок дерева */
  find(t: number, h: number, c: number, e: number, d: number, w: number, /** при равном расстоянии остаться на прошлом ответе, как игра */ keep = false) { const a = this.at; a[0] = t; a[1] = h; a[2] = c; a[3] = e; a[4] = d; a[5] = w; this.least = this.count[this.best] ? Infinity : this.far(this.best, Infinity) + (keep ? 0 : 1); this.search(0); return this.biome[this.best]; }
  /** шесть чисел в клетке 4×4×4 */
  numbers(f: Density, qx: number, qy: number, qz: number) { return PARTS.map(p => whole(f.value(p, qx * 4, qy * 4, qz * 4))); }
  /** биомы объёма клеток 4×4×4 от (qx, qy, qz): порядок z, x, y */
  volume(f: Density, nx: number, ny: number, nz: number, qx: number, qy: number, qz: number, keep = false): Uint8Array {
    const v = volume(nx, ny, nz, qx * 4, qy * 4, qz * 4, 4, 4, 4), p = PARTS.map(k => f.sample(k, v)), out = new Uint8Array(nx * ny * nz), n = [NaN, 0, 0, 0, 0, 0]; let biome = 0; if (keep) this.best = 0; // начало поиска не зависит от того, что искали раньше
    for (let i = 0; i < out.length; i++) { let same = true; for (let d = 0; d < 6; d++) { const v = whole(p[d][i]); if (v !== n[d]) { n[d] = v; same = false; } } if (!same) biome = this.find(n[0], n[1], n[2], n[3], n[4], n[5], keep); out[i] = biome; } return out;
  }
  private rims = new Rims<Uint8Array>();
  /** биомы чанка с каймой в клетку: 6×6 столбиков, по два ряда — общие с соседями. Своя копия */
  chunk(f: Density, cx: number, cz: number, lo: number, ny: number) { return this.rims.fill(cx, cz, lo + ':', 6, 2, ny, () => new Uint8Array(36 * ny), (x, z, nx, nz) => this.volume(f, nx, ny, nz, cx * 4 - 1 + x, lo, cz * 4 - 1 + z)).slice(); }
  /** точка появления (NoiseSpawnFinder): кругами от начала мира ищет место, чей климат ближе всего к нужному; далеко от начала — хуже. targets — spawn_target из настроек */
  static spawn(den: Density, targets: Record<string, [number, number] | number>[]): [number, number] {
    const want = targets.map(t => Object.entries(t).map(([k, v]) => [k, ...(typeof v === 'number' ? [v, v] : v).map(q => whole(f(q)))] as [string, number, number]));
    const bad = (x: number, z: number) => { let least = Infinity; for (const t of want) { let s = 0; for (const [k, lo, hi] of t) { const q = whole(den.value(k, x >> 2 << 2, 0, z >> 2 << 2)), o = q > hi ? q - hi : q < lo ? lo - q : 0; s += o * o; } least = Math.min(least, s); } den.reset(); return BigInt(least) * 4194304n + BigInt(x * x + z * z); };
    let best: [number, number] = [0, 0], least = bad(0, 0);
    for (const [max, step] of [[2048, 512], [512, 32]]) { let a = 0, r = step; const [ox, oz] = best; while (r <= max) { const x = ox + Math.trunc(Math.sin(a) * r), z = oz + Math.trunc(Math.cos(a) * r), v = bad(x, z); if (v < least) { least = v; best = [x, z]; } a = f(a + f(step / r)); if (a > Math.PI * 2) { a = 0; r += step; } } }
    return best;
  }
}
