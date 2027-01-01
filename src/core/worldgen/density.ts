// Формула плотности (DensityFunction): дерево узлов из файлов игры (worldgen/density_function, noise) → числа сразу на целый объём клеток.
// Больше нуля — камень. Все числа — float, округление после каждого действия, как в игре: иначе край пещеры сдвинется (docs/worldgen.md, раздел 2).
// Одинаковые части считаются один раз на объём; то, что не зависит от высоты, — один слой на весь столбик. Сверка — tests/worldgen-density.test.ts
import { dotFast } from './rust.ts';
import { fbm, perlin, type Octave } from '../structure/endTerrain.ts';
import { XoroRandom } from '../structure/random.ts';
import { GameRandom } from '../random.ts';
import { md5 } from './md5.ts';
import { Islands } from './end.ts';
import { hash, oldPlaces, OldRandom } from './random.ts';
import { addFast, alloc, flags, ours, release, start, W } from './fast.ts';

const f = Math.fround, WRAP = 33554432, HALF = 16777216;
const wrap = (v: number) => v >= -HALF && v < HALF ? v : v - Math.floor(v / WRAP + .5) * WRAP;
const smooth = (x: number) => f(f(f(x * x) * x) * f(f(x * f(f(x * 6) - 15)) + 10));
const GX = Float32Array.of(1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, 0, -1, 0), GY = Float32Array.of(1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, -1, 1, -1), GZ = Float32Array.of(0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 1, 0, -1);

/** объём клеток (DensityVolume): число клеток, первая, шаг. Порядок чисел: z, потом x, потом y подряд */
export type Volume = { nx: number, ny: number, nz: number, x: number, y: number, z: number, sx: number, sy: number, sz: number };
export const volume = (nx: number, ny: number, nz: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): Volume => ({ nx, ny, nz, x, y, z, sx, sy, sz });
const size = (v: Volume) => v.nx * v.ny * v.nz, mod = (a: number, b: number) => (a % b + b) % b;

/** клеток в чанке */ const FULL = 16 * 16 * 384;
/** место под числа: буферы живут, пока считается один чанк, потом идут в дело снова */
export class Arena {
  private free = new Map<number, Float32Array[]>(); private used: Float32Array[] = []; private cut = new Map<Float32Array, Float32Array>(); /** посчитанное: узел → объём → числа */ done = new Map<Node, [Volume, Float32Array][]>();
  take(n: number) { // размеры — с запасом: большие — полный чанк, прочие — вверх до четверти степени двойки. Иначе у каждой высоты был бы свой запас и память росла бы всю игру
    const step = 1 << Math.max(0, 29 - Math.clz32(n)), all = n > 16384 ? Math.max(n, FULL) : Math.ceil(n / step) * step, a = this.free.get(all)?.pop() ?? alloc(all); this.used.push(a); if (all === n) return a; let v = this.cut.get(a); if (v?.length !== n) this.cut.set(a, v = a.subarray(0, n)); return v; // длины повторяются от чанка к чанку: новый взгляд на тот же буфер почти никогда не нужен
  }
  reset() { for (const a of this.used) { let l = this.free.get(a.length); if (!l) this.free.set(a.length, l = []); l.push(a); } this.used = []; this.done.clear(); }
}
/** посчитанное у последних чанков: у соседей общие края, второй раз их не считаем. Числа от этого не меняются — они зависят только от места */
export class Rims<T extends Float32Array | Uint8Array = Float32Array> {
  private m = new Map<string, T>();
  /** чанк — side×side столбиков по ny чисел (z, x, y), с соседом общие lap рядов; part считает столбики nx×nz от (x, z) */
  fill(cx: number, cz: number, by: string, side: number, lap: number, ny: number, make: () => T, part: (x: number, z: number, nx: number, nz: number) => T): T {
    const { m } = this, key = by + cx + ',' + cz; let out = m.get(key); if (out) return out;
    if (m.size >= 64) { const old = m.keys().next().value!; out = m.get(old)!; m.delete(old); if (out.length !== side * side * ny) { release(out); out = undefined; } } out ??= make(); // буфер самого старого — до поиска соседей: он мог быть соседом
    const near = (dx: number, dz: number) => m.get(by + (cx + dx) + ',' + (cz + dz)), w = near(-1, 0), e = near(1, 0), n = near(0, -1), s = near(0, 1), far = side - lap;
    const row = (from: ArrayLike<number> & T, fx: number, fz: number, sx: number, x: number, z: number, k: number) => { const a = (fz * sx + fx) * ny; out!.set(from.subarray(a, a + k * ny), (z * side + x) * ny); };
    for (let z = 0; z < side; z++) { if (w) row(w, far, z, side, 0, z, lap); if (e) row(e, 0, z, side, far, z, lap); } for (let z = 0; z < lap; z++) { if (n) row(n, 0, far + z, side, 0, z, side); if (s) row(s, 0, z, side, 0, far + z, side); }
    const x = w ? lap : 0, z = n ? lap : 0, nx = (e ? far : side) - x, nz = (s ? far : side) - z, p = part(x, z, nx, nz); for (let c = 0; c < nz; c++) row(p, 0, c, nx, x, z + c, nx);
    m.set(key, out); return out;
  }
}
type Fill = (v: Volume, a: Arena, out: Float32Array) => void;
/** узел: const — постоянная; tall — зависит от высоты; uses — сколько раз на него ссылаются */
class Node { fill: Fill; tall: boolean; k: number | undefined; uses = 0; constructor(fill: Fill, tall: boolean, k?: number) { this.fill = fill; this.tall = tall; this.k = k; } }
const same = (a: Volume, b: Volume) => a.x === b.x && a.y === b.y && a.z === b.z && a.nx === b.nx && a.ny === b.ny && a.nz === b.nz && a.sx === b.sx && a.sy === b.sy && a.sz === b.sz;

/** числа узла на объёме — только для чтения: буфер может быть общим */
function get(n: Node, v: Volume, a: Arena): Float32Array {
  if (!n.tall && v.ny > 1) { // SliceFunction: слой — на весь столбик
    const flat = get(n, { ...v, ny: 1, y: 0, sy: 1 }, a), out = a.take(size(v)); if (ours(flat, out)) W.tall(flat.byteOffset, out.byteOffset, flat.length, v.ny); else for (let i = 0, j = 0; i < flat.length; i++, j += v.ny) out.fill(flat[i], j, j + v.ny); return out;
  }
  let l = n.uses > 1 ? a.done.get(n) : undefined; if (l) for (const [q, r] of l) if (same(q, v)) return r;
  const out = a.take(size(v)); if (n.k !== undefined) out.fill(n.k); else n.fill(v, a, out);
  if (n.uses > 1) { if (!l) a.done.set(n, l = []); l.push([v, out]); } return out;
}

// ─── шум ───
type Layer = Octave & { /** ступеньками (SmearedPerlinNoise) */ smear: boolean, /** та же октава с частотой 1 — для точки */ unit?: Layer };
/** слои по высоте для add(): клетка шума, доля в ней и плавность — у всех столбиков одни */ let FY = new Int32Array(512), KY = new Float32Array(512), UY = new Float32Array(512);
/** addToVolume: прибавить шум во всех клетках объёма. По высоте углы клетки шума меняются редко — считаются заново только тогда.
 *  need — где число понадобится (не 0); в остальных клетках остаётся что было: у шума земли из двух наборов по 16 октав почти везде нужен один */
function add(o: Layer, out: Float32Array, v: Volume, xz: number, yy: number, need?: Uint8Array) {
  if (addFast(o, out, v, xz, yy, need)) return;
  const { p, amp, fudge, smear } = o, { nx, ny, nz, x: vx, z: vz, sx, sz } = v; xz *= o.freq; yy *= o.freq; let i = 0;
  if (ny > FY.length) { FY = new Int32Array(ny); KY = new Float32Array(ny); UY = new Float32Array(ny); } const fys = FY, kys = KY, us = UY;
  for (let h = 0; h < ny; h++) { const Y = (v.y + h * v.sy) * yy, y = wrap(Y) + o.y, fy = Math.floor(y), dy = y - fy; fys[h] = fy; kys[h] = smooth(f(dy)); us[h] = smear ? dy - Math.floor((Y >= 0 && Y < dy ? Y : dy) / fudge + 1.0000000116860974e-7) * fudge : dy; }
  for (let c = 0; c < nz; c++) {
    const z = wrap((vz + c * sz) * xz) + o.z, fz = Math.floor(z), rz = f(z - fz), rz1 = f(rz - 1), kz = smooth(rz);
    for (let b = 0; b < nx; b++) {
      const x = wrap((vx + b * sx) * xz) + o.x, fx = Math.floor(x), rx = f(x - fx), rx1 = f(rx - 1), kx = smooth(rx), x0 = p[fx & 255], x1 = p[fx + 1 & 255];
      for (let h = 0; h < ny;) {
        if (need && !need[i]) { h++; i++; continue; }
        const fy = fys[h], q0 = p[x0 + fy & 255] + fz, q1 = p[x0 + fy + 1 & 255] + fz, q2 = p[x1 + fy & 255] + fz, q3 = p[x1 + fy + 1 & 255] + fz;
        let g = p[q0 & 255] & 15; const a0 = f(f(GX[g] * rx) + f(GZ[g] * rz)), g0 = GY[g]; g = p[q2 & 255] & 15; const a1 = f(f(GX[g] * rx1) + f(GZ[g] * rz)), g1 = GY[g];
        g = p[q1 & 255] & 15; const a2 = f(f(GX[g] * rx) + f(GZ[g] * rz)), g2 = GY[g]; g = p[q3 & 255] & 15; const a3 = f(f(GX[g] * rx1) + f(GZ[g] * rz)), g3 = GY[g];
        g = p[q0 + 1 & 255] & 15; const a4 = f(f(GX[g] * rx) + f(GZ[g] * rz1)), g4 = GY[g]; g = p[q2 + 1 & 255] & 15; const a5 = f(f(GX[g] * rx1) + f(GZ[g] * rz1)), g5 = GY[g];
        g = p[q1 + 1 & 255] & 15; const a6 = f(f(GX[g] * rx) + f(GZ[g] * rz1)), g6 = GY[g]; g = p[q3 + 1 & 255] & 15; const a7 = f(f(GX[g] * rx1) + f(GZ[g] * rz1)), g7 = GY[g];
        do {
          const u = us[h], w = f(u - 1), ky = kys[h];
          const b0 = f(a0 + f(g0 * u)), b2 = f(a2 + f(g2 * w)), b4 = f(a4 + f(g4 * u)), b6 = f(a6 + f(g6 * w));
          const c0 = f(b0 + f(kx * f(f(a1 + f(g1 * u)) - b0))), c1 = f(b2 + f(kx * f(f(a3 + f(g3 * w)) - b2))), c2 = f(b4 + f(kx * f(f(a5 + f(g5 * u)) - b4))), c3 = f(b6 + f(kx * f(f(a7 + f(g7 * w)) - b6))), d0 = f(c0 + f(ky * f(c1 - c0))), d1 = f(c2 + f(ky * f(c3 - c2)));
          out[i] = f(out[i] + f(amp * f(d0 + f(kz * f(d1 - d0))))); i++; h++;
        } while (h < ny && fys[h] === fy && (!need || need[i]));
      }
    }
  }
}
let ONE: Float32Array = new Float32Array(1); const DOT = volume(1, 1, 1, 0, 0, 0);
/** шум в одной точке со своим сдвигом (Noise.get) */
export function at(l: Layer[], x: number, y: number, z: number) { const v = dotFast(l, x, y, z); if (v === v) return v; ONE[0] = 0; for (const o of l) { DOT.x = x * o.freq; DOT.y = y * o.freq; DOT.z = z * o.freq; add(o.freq === 1 ? o : o.unit ??= { ...o, freq: 1 }, ONE, DOT, 1, 1); } return ONE[0]; }

/** на сколько умножить октавы, чтобы разброс вышел заданным */ function strength(amps: number[]) { let total = 0, spread = 0; for (const v of amps) { total += Math.abs(v); const d = .2702247831245211 * Math.abs(v); spread += d * d; } return spread ? total * .3333333333333333 / (Math.sqrt(spread) * Math.sqrt(2)) : 0; }
/** тепло и влажность Незера (createForLegacyNetherBiome): октавы берут случайное подряд, начиная с нулевой, а ненужные пропускают его; сначала весь первый набор, потом второй */
function netherNoise(p: { base_octave: number, octave_count: number, base_amplitude: number }, r: GameRandom): Layer[] {
  const n = p.octave_count, top = 2 ** (n - 1) / (2 ** n - 1), k = f(strength(Array.from({ length: n }, (_, i) => p.base_amplitude * top / 2 ** i)) * p.base_amplitude);
  return [1, 1.0181268882175227].flatMap(q => { const l: Layer[] = []; perlin(r); for (let i = -p.base_octave - 1; i >= 0; i--) { if (i >= n) { for (let j = 0; j < 262; j++) r.bool(); continue; } l[i] = { ...perlin(r), amp: f(f(top / 2 ** i) * k), fudge: 1, smear: false, freq: 2 ** (p.base_octave + i) * q }; } return l; });
}
/** NormalNoise: два набора октав, у второго частота чуть больше. Множитель — чтобы разброс вышел заданным */
export function normalNoise(p: { base_octave: number, octave_count?: number, base_amplitude?: number, normalize?: boolean, amplitude_modifiers?: number[] }, r: XoroRandom, old?: (octave: string) => [any, any]): Layer[] { // old — случайное октав прежнего вида (LegacyRandomSource): цветы
  const n = p.octave_count ?? 1, m = (i: number) => p.amplitude_modifiers?.length ? p.amplitude_modifiers[i] : 1; let amp = p.base_amplitude ?? 1, freq = 2 ** p.base_octave; if (p.normalize !== false) amp *= 2 ** (n - 1) / (2 ** n - 1);
  const oct: [number, number, number][] = []; for (let i = 0; i < n; i++, freq *= 2, amp *= .5) if (m(i)) oct.push([p.base_octave + i, freq, amp * m(i)]);
  const k = strength(oct.map(o => o[2]));
  const a = old ? null! : r.positional(), b = old ? null! : r.positional(), out: Layer[] = [];
  for (const [i, q, v] of oct) { const h = md5('octave_' + i), [A, B] = old ? old('octave_' + i) : [a.named(...h), b.named(...h)], o = { amp: f(k * v), fudge: 1, smear: false }; out.push({ ...perlin(A), ...o, freq: q }, { ...perlin(B), ...o, freq: q * 1.0181268882175227 }); }
  return out;
}

// ─── узлы ───
type Json = any; const bare = (s: string) => s.replace('minecraft:', '');
type Point = { at: number, value: Curve, slope: number }; type Curve = number | { by: number, points: Point[] };
/** сплайн в клетке i; coords — числа координат */
function curve(c: Curve, coords: Float32Array[], i: number): number {
  if (typeof c === 'number') return c; const v = coords[c.by][i], p = c.points, end = p.length - 1; let s = -1; while (s < end && v >= p[s + 1].at) s++;
  if (s < 0 || s === end) { const e = p[Math.max(0, s)], y = curve(e.value, coords, i); return e.slope === 0 ? y : f(y + f(e.slope * f(v - e.at))); }
  const l = p[s], r = p[s + 1], w = f(r.at - l.at), t = f(f(v - l.at) / w), y1 = curve(l.value, coords, i), y2 = curve(r.value, coords, i), d = f(y2 - y1), a = f(f(l.slope * w) - d), b = f(f(-r.slope * w) + d);
  return f(f(y1 + f(t * d)) + f(f(t * f(1 - t)) * f(a + f(t * f(b - a)))));
}
/** действия над числами — каждое своим циклом: вызов функции на клетку оборачивает число в объект, на чанк набиралось 34 МБ мусора */
const UNARY: Record<string, (p: Float32Array, o: Float32Array) => void> = {
  abs: (p, o) => { for (let i = 0; i < o.length; i++) o[i] = Math.abs(p[i]); }, square: (p, o) => { for (let i = 0; i < o.length; i++) o[i] = p[i] * p[i]; }, cube: (p, o) => { for (let i = 0; i < o.length; i++) o[i] = f(p[i] * p[i]) * p[i]; },
  sqrt: (p, o) => { for (let i = 0; i < o.length; i++) o[i] = Math.sqrt(p[i]); }, reciprocal: (p, o) => { for (let i = 0; i < o.length; i++) o[i] = 1 / p[i]; }, negate: (p, o) => { for (let i = 0; i < o.length; i++) o[i] = -p[i]; },
  half_negative: (p, o) => { for (let i = 0; i < o.length; i++) { const v = p[i]; o[i] = v > 0 ? v : v * .5; } }, quarter_negative: (p, o) => { for (let i = 0; i < o.length; i++) { const v = p[i]; o[i] = v > 0 ? v : v * .25; } },
  squeeze: (p, o) => { for (let i = 0; i < o.length; i++) { const q = p[i], v = q < -1 ? -1 : q > 1 ? 1 : q; o[i] = f(v / 2) - f(f(f(v * v) * v) / 24); } },
};
const BINARY: Record<string, (p: Float32Array, q: Float32Array, o: Float32Array) => void> = {
  add: (p, q, o) => { for (let i = 0; i < o.length; i++) o[i] = p[i] + q[i]; }, sub: (p, q, o) => { for (let i = 0; i < o.length; i++) o[i] = p[i] - q[i]; }, mul: (p, q, o) => { for (let i = 0; i < o.length; i++) o[i] = p[i] * q[i]; }, div: (p, q, o) => { for (let i = 0; i < o.length; i++) o[i] = p[i] / q[i]; },
  min: (p, q, o) => { for (let i = 0; i < o.length; i++) { const a = p[i], b = q[i]; o[i] = b < a ? b : a; } }, max: (p, q, o) => { for (let i = 0; i < o.length; i++) { const a = p[i], b = q[i]; o[i] = b > a ? b : a; } },
};

export type Files = (path: string) => Promise<Json>;
/** формула одного мира. files — «density_function/overworld/depth.json», «noise/offset.json» */
export class Density {
  readonly random: ReturnType<XoroRandom['positional']> | ReturnType<typeof oldPlaces>; private seed: bigint; /** случайное старого вида (legacy_random_source) — Незер */ private old: boolean; readonly arena = new Arena();
  private json: Map<string, Json>; private nodes = new Map<string, Node>(); private noises = new Map<string, Layer[]>();
  private constructor(seed: bigint, json: Map<string, Json>, old: boolean) { start(); if (!ours(ONE)) ONE = alloc(1); this.seed = seed; this.old = old; this.random = (old ? new OldRandom(seed) : new XoroRandom(seed)).positional(); this.json = json; }
  /** прочитать файлы частей roots («overworld/final_density» или сам узел) и всего, на что они ссылаются */
  static async files(roots: Json[], files: Files, noises: string[] = []): Promise<Map<string, Json>> {
    const out = new Map<string, Json>(), wait: Promise<void>[] = [];
    const read = (path: string) => { if (out.has(path)) return; out.set(path, null); wait.push(files(path + '.json').then(j => { out.set(path, j); if (path.startsWith('density')) walk(j); })); };
    const walk = (o: Json) => { if (typeof o === 'string') read('density_function/' + bare(o)); else if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === 'type' || k === 'axis' || k === 'tiling' || k === 'metric') continue; if (k === 'noise' && typeof v === 'string') read('noise/' + bare(v)); else walk(v); } };
    roots.forEach(walk); for (const n of noises) read('noise/' + bare(n)); while (wait.length) await wait.pop(); return out;
  }
  /** noises — шумы сами по себе (point) */
  static async load(seed: bigint, roots: Json[], files: Files, noises: string[] = [], old = false) { return new Density(seed, await Density.files(roots, files, noises), old); }
  /** зерно именованного случайного (RandomState.getOrCreateRandomFactory и createRandom) */
  named(name: string) { const s = 'minecraft:' + bare(name), r = this.random; return 'old' in r ? r.named(s) : r.named(...md5(s)); }
  noise(name: string) { let n = this.noises.get(name = bare(name)); if (!n) this.noises.set(name, n = this.make1(name)); return n; }
  private make1(name: string) {
    const p = this.json.get('noise/' + name), r = this.named(name); if (!(r instanceof OldRandom)) return normalNoise(p, r); const own = ['nether/temperature', 'nether/vegetation'].indexOf(name); if (own >= 0) return netherNoise(p, new GameRandom(this.seed + BigInt(own)));
    const a = r.long(), b = r.long(); return normalNoise(p, null!, o => [new GameRandom(hash(o) ^ a), new GameRandom(hash(o) ^ b)]);
  }

  /** шум по имени в одной точке */ point(name: string, x: number, y: number, z: number) { return at(this.noise(name), x, y, z); }

  /** посчитать часть формулы на объёме. Числа живут до reset() */
  sample(root: Json, v: Volume) { let n = this.tops.get(root); if (!n) { n = this.node(root); n.uses++; /* спросят ещё: числа помнить */ this.tops.set(root, n); } return get(n, v, this.arena); }
  /** части, которые спрашивают снаружи: ключ — сам объект, а не его текст */ private tops = new Map<Json, Node>();
  /** часть — выбор по высоте: от и до (не включая); нет — null */ heights(part: string): [number, number] | null { const o = this.json.get('density_function/' + bare(part)); return o?.type && bare(o.type) === 'range_choice' && typeof o.input === 'string' && bare(o.input) === 'y' ? [o.min_inclusive, o.max_exclusive] : null; }
  value(root: Json, x: number, y: number, z: number) { return this.sample(root, volume(1, 1, 1, x, y, z))[0]; }
  /** чанк посчитан: память — следующему */
  reset() { this.arena.reset(); }

  private node(j: Json): Node { const key = typeof j === 'string' ? bare(j) : JSON.stringify(j); let n = this.nodes.get(key); if (!n) { n = this.make(j); this.nodes.set(key, n); } n.uses++; return n; }
  private make(j: Json): Node {
    if (typeof j === 'number') return new Node(() => { }, false, f(j));
    if (typeof j === 'string') { const o = this.json.get('density_function/' + bare(j)); if (o === undefined || o === null) throw new Error('нет части формулы ' + j); return this.node(o); }
    const type = bare(j.type), un = UNARY[type], bin = BINARY[type];
    if (un) { const a = this.node(j.input); return new Node((v, m, out) => { const p = get(a, v, m), w = W?.['u_' + type]; if (w && ours(p, out)) w(p.byteOffset, out.byteOffset, out.length); else un(p, out); }, a.tall); }
    if (bin) { const a = this.node(j.left), b = this.node(j.right); const tall = a.tall || b.tall; return new Node((v, m, out) => pair(type, bin, a, b, v, m, out), tall); }
    switch (type) {
      case 'constant': return this.node(j.value ?? j.argument);
      case 'cache': case 'blend_density': return this.node(j.input); // повторы и так считаются раз; старых чанков, с которыми сглаживать, нет
      case 'blend_alpha': return this.node(1); case 'blend_offset': case 'beardifier': return this.node(0); // землю под постройки добавляет Terrain.fill (beard.ts)
      case 'clamp': { const a = this.node(j.input), lo = f(j.min), hi = f(j.max); return new Node((v, m, out) => { const p = get(a, v, m); if (ours(p, out)) W.clamp(p.byteOffset, lo, hi, out.byteOffset, out.length); else for (let i = 0; i < out.length; i++) { const q = p[i]; out[i] = q < lo ? lo : q > hi ? hi : q; } }, a.tall); }
      case 'lerp': { const k = this.node(j.alpha), a = this.node(j.first), b = this.node(j.second); return new Node((v, m, out) => mix(get(k, v, m), get(a, v, m), get(b, v, m), out), k.tall || a.tall || b.tall); }
      case 'range_choice': { const s = this.node(j.input), a = this.node(j.when_in_range), b = this.node(j.when_out_of_range), lo = f(j.min_inclusive), hi = f(j.max_exclusive);
        return new Node((v, m, out) => choose([b, a], get(s, v, m), [lo, hi], true, v, m, out), s.tall || a.tall || b.tall); }
      case 'interval_select': { const s = this.node(j.input), l = (j.functions as Json[]).map(q => this.node(q)), t = (j.thresholds as number[]).map(f); return new Node((v, m, out) => choose(l, get(s, v, m), t, false, v, m, out), s.tall || l.some(q => q.tall)); }
      case 'gradient': { if (j.tiling && j.tiling !== 'clamp_to_edge') throw new Error('gradient: ' + j.tiling); const a = j.from_coordinate, b = j.to_coordinate, from = f(j.from_value), k = f(f(f(j.to_value) - from) / (b - a)), lo = Math.min(a, b), hi = Math.max(a, b), val = (c: number) => f(from + f((Math.max(lo, Math.min(hi, c)) - a) * k));
        if (j.axis !== 'y') throw new Error('gradient: ось ' + j.axis); return new Node((v, _m, out) => { for (let h = 0; h < v.ny; h++) { const q = val(v.y + h * v.sy); for (let i = h; i < out.length; i += v.ny) out[i] = q; } }, true); }
      case 'slice': { if (j.axis !== 'y') throw new Error('slice: ось ' + j.axis); const a = this.node(j.input); return new Node((v, m, out) => out.set(get(a, { ...v, ny: 1, y: j.coordinate, sy: 1 }, m)), false); }
      case 'distance_to_point': { const [x, y, z] = j.point; if (j.metric !== 'euclidean') throw new Error('distance_to_point: ' + j.metric); return new Node((v, _m, out) => { let i = 0; for (let c = 0; c < v.nz; c++) for (let b = 0; b < v.nx; b++) for (let h = 0; h < v.ny; h++) out[i++] = f(Math.sqrt(f(f(f((v.x + b * v.sx - x) ** 2) + f((v.y + h * v.sy - y) ** 2)) + f((v.z + c * v.sz - z) ** 2)))); }, true); }
      case 'end_outer_islands': { const s = new Islands(this.seed); return new Node((v, _m, out) => { let i = 0; for (let c = 0; c < v.nz; c++) for (let b = 0; b < v.nx; b++) out[i++] = s.at(v.x + b * v.sx, v.z + c * v.sz); }, false); }
      case 'noise': { const l = this.noise(j.noise), xz = j.xz_scale ?? 1, yy = j.y_scale ?? 1, X = j.shift_x, Z = j.shift_z; if (j.shift_y) throw new Error('noise: shift_y');
        if (!X && !Z) return new Node((v, _m, out) => { if (out.length === 1) { out[0] = at(l, v.x * xz, v.y * yy, v.z * xz); return; } out.fill(0); for (const o of l) add(o, out, v, xz, yy); }, yy !== 0);
        const a = this.node(X ?? 0), b = this.node(Z ?? 0); return new Node((v, m, out) => { const p = get(a, v, m), q = get(b, v, m); let i = 0; for (let z = 0; z < v.nz; z++) for (let x = 0; x < v.nx; x++) for (let y = 0; y < v.ny; y++, i++) out[i] = at(l, (v.x + x * v.sx) * xz + p[i], (v.y + y * v.sy) * yy, (v.z + z * v.sz) * xz + q[i]); }, yy !== 0 || a.tall || b.tall); }
      case 'shift_a': { const l = this.noise(j.noise); return new Node((v, _m, out) => { out.fill(0); for (const o of l) add(o, out, v, .25, 0); for (let i = 0; i < out.length; i++) out[i] = f(out[i] * 4); }, false); }
      case 'shift_b': { const l = this.noise(j.noise).map(o => ({ ...o, amp: f(4 * o.amp) })); return new Node((v, m, out) => { const t = m.take(v.nz * v.nx); t.fill(0); const q = volume(v.nz, v.nx, 1, v.z, v.x, 0, v.sz, v.sx, 1); for (const o of l) add(o, t, q, .25, .25); for (let z = 0; z < v.nz; z++) for (let x = 0; x < v.nx; x++) out.fill(t[x + z * v.nx], (x + z * v.nx) * v.ny, (x + z * v.nx + 1) * v.ny); }, false); }
      case 'old_blended_noise': { const r = this.old ? new GameRandom(this.seed) : this.named('terrain'), xz = 684.412 * j.xz_scale, yy = 684.412 * j.y_scale, s = yy * j.smear_scale_multiplier, lay = (l: Octave[]): Layer[] => l.map(o => ({ ...o, smear: true })), lo = lay(fbm(r, -15, s, f(.99998474))), hi = lay(fbm(r, -15, s, f(.99998474))), main = lay(fbm(r, -7, s / j.y_factor, 12.75)); let needLo: Uint8Array = new Uint8Array(0), needHi = needLo;
        return new Node((v, m, out) => { const n = out.length, k = m.take(n), a = m.take(n), b = m.take(n); k.fill(0); for (const o of main) add(o, k, v, xz / j.xz_factor, yy / j.y_factor); if (needLo.length < n) { needLo = flags(n); needHi = flags(n); } let low = false, high = false;
          if (ours(k) && needLo.buffer === k.buffer && needHi.buffer === k.buffer) { const u = W.share(k.byteOffset, needLo.byteOffset, needHi.byteOffset, n); low = !!(u & 1); high = !!(u & 2); }
          else for (let i = 0; i < n; i++) { const q = f(k[i] + .5); k[i] = q < 0 ? 0 : q > 1 ? 1 : q; if (needLo[i] = +(k[i] < 1)) low = true; if (needHi[i] = +(k[i] > 0)) high = true; } if (low) { a.fill(0); for (const o of lo) add(o, a, v, xz, yy, needLo); } if (high) { b.fill(0); for (const o of hi) add(o, b, v, xz, yy, needHi); } mix(k, a, b, out); }, true); }
      case 'spline': { const by: Node[] = [], keys = new Map<string, number>(), read = (s: Json): Curve => { if (typeof s === 'number') return f(s); const k = JSON.stringify(s.coordinate); let i = keys.get(k); if (i === undefined) { keys.set(k, i = by.length); by.push(this.node(s.coordinate)); } return { by: i, points: s.points.map((p: Json) => ({ at: f(p.location), value: read(p.value), slope: f(p.derivative) })) }; }, c = read(j.spline);
        return new Node((v, m, out) => { const l = by.map(n => get(n, v, m)); for (let i = 0; i < out.length; i++) out[i] = curve(c, l, i); }, by.some(n => n.tall)); }
      case 'interpolated': { const a = this.node(j.input), w = j.cell_size_xz, h = j.cell_size_y, rims = new Rims(); return new Node((v, m, out) => blend(a, w, h, v, m, rims, out), a.tall); }
      case 'find_top_surface': { const d = this.node(j.density), top = this.node(j.upper_bound), h = j.cell_height, lo = j.lower_bound; return new Node((v, m, out) => surface(d, get(top, v, m), h, lo, v, m, out), false); }
    }
    throw new Error('узел формулы ' + j.type);
  }
}
/** действие над двумя частями; с постоянным числом складываем и умножаем без второго буфера */
function pair(type: string, act: (p: Float32Array, q: Float32Array, o: Float32Array) => void, a: Node, b: Node, v: Volume, m: Arena, out: Float32Array) {
  const k = a.k ?? b.k; if (k !== undefined && (type === 'add' || type === 'mul')) { const p = get(a.k !== undefined ? b : a, v, m); if (ours(p, out)) (type === 'add' ? W.k_add : W.k_mul)(p.byteOffset, k, out.byteOffset, out.length); else if (type === 'add') for (let i = 0; i < out.length; i++) out[i] = p[i] + k; else for (let i = 0; i < out.length; i++) out[i] = p[i] * k; return; }
  const p = get(a, v, m), q = get(b, v, m), w = W?.['b_' + type]; if (w && ours(p, q, out)) w(p.byteOffset, q.byteOffset, out.byteOffset, out.length); else act(p, q, out);
}
function mix(k: Float32Array, a: Float32Array, b: Float32Array, out: Float32Array) { if (ours(k, a, b) && ours(out)) return W.mix(k.byteOffset, a.byteOffset, b.byteOffset, out.byteOffset, out.length); for (let i = 0; i < out.length; i++) { const q = k[i]; out[i] = q === 0 ? a[i] : q === 1 ? b[i] : f(a[i] + f(q * f(b[i] - a[i]))); } }
/** выбор по числу: ветка, которая нигде не нужна, не считается. range — номер 1, если число от t[0] до t[1], иначе 0; без него — сколько порогов t пройдено */
function choose(l: Node[], by: Float32Array, t: number[], range: boolean, v: Volume, m: Arena, out: Float32Array) {
  const n = out.length, lo = t[0], hi = t[1], which = m.take(n); let used = 0;
  let at = 0; /* 0 — порогам не хватило места в памяти модуля: считаем сами */
  if (ours(by, which, out) && (at = range ? 1 : place(t))) { // то же, что ниже, но на Rust (noise.rs)
    used = range ? W.within(by.byteOffset, lo, hi, which.byteOffset, n) : W.steps(by.byteOffset, at, t.length, which.byteOffset, n);
    for (let k = 0; k < l.length; k++) if (used >> k & 1) { const p = get(l[k], v, m); if (used === 1 << k) out.set(p); else if (ours(p)) W.merge(p.byteOffset, which.byteOffset, k, out.byteOffset, n); else { const w = new Int32Array(which.buffer, which.byteOffset, n); for (let i = 0; i < n; i++) if (w[i] === k) out[i] = p[i]; } } return; }
  if (range) for (let i = 0; i < n; i++) { const q = by[i], k = q >= lo && q < hi ? 1 : 0; which[i] = k; used |= 1 << k; } else for (let i = 0; i < n; i++) { const q = by[i]; let k = 0; while (k < t.length && !(q < t[k])) k++; which[i] = k; used |= 1 << k; }
  for (let k = 0; k < l.length; k++) if (used >> k & 1) { const p = get(l[k], v, m); if (used === 1 << k) out.set(p); else for (let i = 0; i < n; i++) if (which[i] === k) out[i] = p[i]; }
}
/** пороги выбора — в памяти модуля */ const placed = new WeakMap<number[], Float32Array>(); const place = (t: number[]) => { let a = placed.get(t); if (!a) { placed.set(t, a = alloc(t.length)); a.set(t); } return ours(a) ? a.byteOffset : 0; };
/** find_top_surface: от верхней границы вниз по клеткам, пока плотность не станет больше нуля. Столбик целиком — разом */
function surface(d: Node, top: Float32Array, h: number, lo: number, v: Volume, m: Arena, out: Float32Array) {
  let hi = lo; for (const t of top) hi = Math.max(hi, Math.floor(f(t / h)) * h); if (v.ny !== 1) throw new Error('find_top_surface: ny'); const first = lo + mod(hi - lo, h), ny = (hi - first) / h + 1, p = get(d, { ...v, ny, y: first, sy: h }, m);
  for (let i = 0; i < out.length; i++) { const t = Math.floor(f(top[i] / h)) * h; let y = t; if (t > lo) for (; y >= lo; y -= h) if (p[i * ny + (y - first) / h] > 0) break; out[i] = t <= lo || y < lo ? lo : y; }
}
/** узлы сетки чанка (5×5 столбиков); крайние ряды — общие с соседями, их берём готовыми */
function nodes(n: Node, v: Volume, m: Arena, rims: Rims): Float32Array {
  if (v.nx !== 5 || v.nz !== 5 || v.sx !== 4) return get(n, v, m); const { ny } = v, by = `${v.y},${ny}:`, cx = v.x / 16, cz = v.z / 16;
  return rims.fill(cx, cz, by, 5, 1, ny, () => alloc(25 * ny), (x, z, nx, nz) => get(n, { ...v, nx, nz, x: v.x + x * 4, z: v.z + z * 4 }, m));
}
/** interpolated: числа — в узлах сетки w×h×w, между ними плавно */
function blend(n: Node, w: number, h: number, v: Volume, m: Arena, rims: Rims, out: Float32Array) {
  if ((v.sx === w || v.nx === 1) && (v.sy === h || v.ny === 1) && (v.sz === w || v.nz === 1) && !mod(v.x, w) && !mod(v.y, h) && !mod(v.z, w)) { out.set(get(n, v, m)); return; }
  if (v.sx !== 1 || v.sy !== 1 || v.sz !== 1) { // шаг крупнее клетки: посчитать подряд и взять нужное
    const b = volume(v.nx * v.sx, v.ny * v.sy, v.nz * v.sz, v.x, v.y, v.z), t = m.take(size(b)); blend(n, w, h, b, m, rims, t); let i = 0; for (let z = 0; z < v.nz; z++) for (let x = 0; x < v.nx; x++) for (let y = 0; y < v.ny; y++) out[i++] = t[y * v.sy + (x * v.sx + z * v.sz * b.nx) * b.ny]; return; }
  const span = (a: number, c: number, s: number) => { const e = a + c - 1, lo = Math.floor(a / s), cells = Math.floor(e / s) - lo + 1; return [lo, cells, mod(e, s) ? cells + 1 : cells]; }, [cx, , nx] = span(v.x, v.nx, w), [cy, Y, ny] = span(v.y, v.ny, h), [cz, , nz] = span(v.z, v.nz, w);
  const p = nodes(n, volume(nx, ny, nz, cx * w, cy * h, cz * w, w, h, w), m, rims), kw = f(1 / w), kh = f(1 / h), L = m.take(ny * nx);
  if (ours(p, L, out)) { W.blend(p.byteOffset, L.byteOffset, out.byteOffset, nx, ny, nz, Y, cx, cy, cz, w, h, v.x, v.y, v.z, v.nx, v.ny, v.nz); return; }
  for (let z = 0; z < v.nz; z++) { const wz = v.z + z, qz = Math.floor(wz / w) - cz, kz = f((wz - (qz + cz) * w) * kw), r0 = Math.min(qz, nz - 1) * nx * ny, r1 = Math.min(qz + 1, nz - 1) * nx * ny;
    for (let i = 0; i < L.length; i++) { const a = p[r0 + i], b = p[r1 + i]; L[i] = a + f(kz * f(b - a)); } // стенка узлов на этом z — одна на все x
    for (let x = 0; x < v.nx; x++) { const wx = v.x + x, qx = Math.floor(wx / w) - cx, kx = f((wx - (qx + cx) * w) * kw), c0 = Math.min(qx, nx - 1) * ny, c1 = Math.min(qx + 1, nx - 1) * ny, base = (x + z * v.nx) * v.ny; let g = L[c0], a = f(g + f(kx * f(L[c1] - g)));
      for (let q = 0; q < Y; q++) { const o = Math.min(q + 1, ny - 1); g = L[c0 + o]; const b = f(g + f(kx * f(L[c1 + o] - g))), step = f(f(b - a) * kh), at = (cy + q) * h - v.y, from = Math.max(0, -at), to = Math.min(h, v.ny - at); let val = f(a + f(step * from)); for (let y = from; y < to; y++) { out[base + at + y] = val; val = f(val + step); } a = b; } } }
}
