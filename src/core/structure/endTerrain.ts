// Земля главного острова Края — как её делает игра (worldgen/noise_settings/end, BlendedNoise): плотность в узлах сетки 8×4×8, между узлами — плавно,
// где больше нуля — эндерняк. Число мира то же — остров тот же, блок в блок. Далёкие острова (дальше 1000 блоков) не считаем.
// Все числа — float, как в игре: иначе край острова разойдётся
import { GameRandom } from '../random.ts';

const f = Math.fround, WRAP = 33554432, HALF = 16777216;
const wrap = (v: number) => v >= -HALF && v < HALF ? v : v - Math.floor(v / WRAP + .5) * WRAP;
const lerp = (k: number, a: number, b: number) => f(a + f(k * f(b - a)));
const smooth = (x: number) => f(f(f(x * x) * x) * f(f(x * f(f(x * 6) - 15)) + 10));
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, 0, -1, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, -1, 1, -1], GZ = [0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 1, 0, -1];
export type Octave = { p: Uint8Array, x: number, y: number, z: number, fudge: number, freq: number, amp: number };

/** сдвиг и перестановка одной октавы (GradientNoise) */
export function perlin(r: Pick<GameRandom, 'double' | 'int'>) { const x = r.double() * 256, y = r.double() * 256, z = r.double() * 256, p = Uint8Array.from({ length: 256 }, (_, j) => j); for (let j = 0; j < 256; j++) { const o = r.int(256 - j), t = p[j]; p[j] = p[o + j]; p[o + j] = t; } return { p, x, y, z }; }
/** createFbm: октавы от самой крупной; у каждой свой сдвиг и перестановка */
export function fbm(r: Pick<GameRandom, 'double' | 'int'>, first: number, smear: number, value: number): Octave[] {
  const n = -first + 1, out: Octave[] = []; let k = 1; value /= 2 ** n - 1;
  for (let i = 0; i < n; i++) {
    out.push({ ...perlin(r), fudge: smear * k, freq: k, amp: f(value) }); k /= 2; value *= 2;
  }
  return out;
}
/** SmearedPerlinNoise в точке: по высоте — ступеньками (fudge); fudge огромный — обычный PerlinNoise */
export function noise({ p, x: ox, y: oy, z: oz, fudge }: Octave, X: number, Y: number, Z: number) {
  const x = wrap(X) + ox, y = wrap(Y) + oy, z = wrap(Z) + oz, fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z), rx = f(x - fx), ry = y - fy, rz = f(z - fz), lim = Y >= 0 && Y < ry ? Y : ry, sy = f(ry - Math.floor(lim / fudge + f(1e-7)) * fudge);
  const P = (v: number) => p[v & 255], x0 = P(fx), x1 = P(fx + 1), a = P(x0 + fy), b = P(x0 + fy + 1), c = P(x1 + fy), d = P(x1 + fy + 1), rx1 = f(rx - 1), rz1 = f(rz - 1), sy1 = f(sy - 1);
  const g = (h: number, u: number, v: number, w: number) => { h = P(h) & 15; return f(f(f(GX[h] * u) + f(GZ[h] * w)) + f(GY[h] * v)); }; // dotXz + y — в этом порядке складывает addToVolume
  const kx = smooth(rx), ky = smooth(f(ry)), kz = smooth(rz), two = (k: number, l: number, m: number, n: number) => lerp(ky, lerp(kx, k, l), lerp(kx, m, n));
  return lerp(kz, two(g(a + fz, rx, sy, rz), g(c + fz, rx1, sy, rz), g(b + fz, rx, sy1, rz), g(d + fz, rx1, sy1, rz)), two(g(a + fz + 1, rx, sy, rz1), g(c + fz + 1, rx1, sy, rz1), g(b + fz + 1, rx, sy1, rz1), g(d + fz + 1, rx1, sy1, rz1)));
}
const SCALE = 684.412 * .25, sum = (l: Octave[], x: number, y: number, z: number, xz: number, yy: number) => { let v = 0; for (const o of l) v = f(v + f(o.amp * noise(o, x * (xz * o.freq), y * (yy * o.freq), z * (xz * o.freq)))); return v; };

/** высота земли: с y = 4 до 32 плотность растёт от нуля, выше 56 — убывает; узлов по высоте — 33 (0…128) */
export const TALL = 128, CELL = 8, STEP = 4;
export class EndTerrain {
  private low: Octave[]; private high: Octave[]; private main: Octave[]; private cols = new Map<string, Float32Array>();
  constructor(seed: bigint) { const r = new GameRandom(seed), s = SCALE * 4; this.low = fbm(r, -15, s, f(.99998474)); this.high = fbm(r, -15, s, f(.99998474)); this.main = fbm(r, -7, s / 160, 12.75); }
  /** плотность в узлах столбика (x, z — кратны 8) */
  private nodes(x: number, z: number) {
    const k = x + ',' + z; let c = this.cols.get(k); if (c) return c; this.cols.set(k, c = new Float32Array(TALL / STEP + 1));
    const land = f(f(Math.max(-100, Math.min(80, f(100 - f(Math.sqrt(f(x * x + z * z)))))) - 8) * .0078125);
    for (let i = 0; i < c.length; i++) {
      const y = i * STEP, a = f(Math.max(0, Math.min(28, y - 4)) * f(1 / 28)), b = f(1 + f(Math.max(0, Math.min(256, y - 56)) * f(-1 / 256))); let v = f(-.234375);
      if (a > 0) {
        const m = Math.max(0, Math.min(1, f(sum(this.main, x, y, z, SCALE / 80, SCALE / 160) + .5))), lo = m < 1 ? sum(this.low, x, y, z, SCALE, SCALE) : 0, hi = m > 0 ? sum(this.high, x, y, z, SCALE, SCALE) : 0, n = m === 0 ? lo : m === 1 ? hi : lerp(m, lo, hi);
        let w = f(land + n); w = b === 1 ? w : b === 0 ? -23.4375 : lerp(b, -23.4375, w); v = a === 1 ? w : lerp(a, v, w);
      }
      c[i] = f(v * f(.64));
    }
    return c;
  }
  /** есть ли земля в клетке 8×8 у узла (x, z): по высотам — где твёрдо; f(x, y, z) на каждый блок */
  cell(X: number, Z: number, put: (x: number, y: number, z: number) => void) {
    const A = this.nodes(X, Z), B = this.nodes(X + CELL, Z), C = this.nodes(X, Z + CELL), E = this.nodes(X + CELL, Z + CELL);
    for (let i = 0; i < TALL / STEP; i++) {
      if (Math.max(A[i], B[i], C[i], E[i], A[i + 1], B[i + 1], C[i + 1], E[i + 1]) <= 0) continue;
      for (let z = 0; z < CELL; z++) { const kz = z * .125, a0 = lerp(kz, A[i], C[i]), a1 = lerp(kz, A[i + 1], C[i + 1]), b0 = lerp(kz, B[i], E[i]), b1 = lerp(kz, B[i + 1], E[i + 1]);
        for (let x = 0; x < CELL; x++) { const kx = x * .125; let v = lerp(kx, a0, b0); const step = f(f(lerp(kx, a1, b1) - v) * .25); for (let y = 0; y < STEP; y++) { if (v > 0) put(X + x, i * STEP + y, Z + z); v = f(v + step); } } }
    }
  }
}
