// Биом клетки по сетке 4×4×4 (BiomeManager.getBiome): граница размыта — у каждого узла сетки своё смещение, берётся ближайший из восьми.
// Спрашивают это десятки раз на столбик, поэтому 64-битный счёт — на половинках по 32 бита (BigInt был раз в десять медленнее), а посчитанные узлы — в таблице без ключей-строк
import { zoomSeed } from './random.ts';

const MH = 0x5851F42D, ML = 0x4C957F2D, AH = 0x14057B7E, AL = 0xF767814F, HALF = 65536; // 6364136223846793005 и 1442695040888963407 половинками
/** старшие 32 бита произведения двух чисел по 32 бита */
const high = (a: number, b: number) => { const a0 = a & 65535, a1 = a >>> 16, b0 = b & 65535, b1 = b >>> 16, m = a1 * b0 + (a0 * b0 >>> 16), n = a0 * b1 + (m % HALF); return a1 * b1 + Math.floor(m / HALF) + Math.floor(n / HALF); };
let rh = 0, rl = 0;
/** r = r · (r · M + A) + c; c — две половинки */
const next = (ch: number, cl: number) => {
  let l = (Math.imul(rl, ML) >>> 0) + AL, h = high(rl, ML) + Math.imul(rh, ML) + Math.imul(rl, MH) + AH + (l >= 4294967296 ? 1 : 0) >>> 0; l >>>= 0;
  const h2 = high(rl, l) + Math.imul(rh, l) + Math.imul(rl, h); l = (Math.imul(rl, l) >>> 0) + (cl >>> 0); rh = h2 + ch + (l >= 4294967296 ? 1 : 0) >>> 0; rl = l >>> 0;
};
const fiddle = () => ((rl >>> 24 | rh << 8 & 0x300) / 1024 - .5) * .9;
/** ячеек в таблице узлов: 16 × 16 столбиков по 128 */ const CELLS = 32768;
export class Zoom {
  /** для модуля на Rust */ readonly seed: bigint;
  private h: number; private l: number; private key = new Int32Array(CELLS * 3).fill(0x7fffffff); private near = new Float64Array(CELLS * 3);
  constructor(seed: bigint) { const s = BigInt.asUintN(64, zoomSeed(seed)); this.h = Number(s >> 32n); this.l = Number(s & 0xffffffffn); this.seed = BigInt.asIntN(64, s); }
  /** место смещений узла в таблице; чужой узел в этой ячейке — вытесняется */
  private shift(x: number, y: number, z: number) {
    const i = ((x & 15) << 11 | (z & 15) << 7 | y & 127) * 3, { key, near } = this; if (key[i] === x && key[i + 1] === y && key[i + 2] === z) return i; const { h, l } = this;
    rh = h; rl = l; next(x >> 31, x); next(y >> 31, y); next(z >> 31, z); next(x >> 31, x); next(y >> 31, y); next(z >> 31, z);
    near[i] = fiddle(); next(h, l); near[i + 1] = fiddle(); next(h, l); near[i + 2] = fiddle(); key[i] = x; key[i + 1] = y; key[i + 2] = z; return i;
  }
  /** at — биом узла сетки (координаты / 4) */
  biome(x: number, y: number, z: number, at: (qx: number, qy: number, qz: number) => string): string {
    x -= 2; y -= 2; z -= 2; const { near } = this, px = x >> 2, py = y >> 2, pz = z >> 2, fx = (x & 3) / 4, fy = (y & 3) / 4, fz = (z & 3) / 4; let best = Infinity, bi = 0;
    for (let i = 0; i < 8; i++) { const a = i >> 2, b = i >> 1 & 1, c = i & 1, s = this.shift(px + a, py + b, pz + c), p = fz - c + near[s + 2], q = fy - b + near[s + 1], r = fx - a + near[s], d = p * p + q * q + r * r; if (d < best) { best = d; bi = i; } }
    return at(px + (bi >> 2), py + (bi >> 1 & 1), pz + (bi & 1));
  }
}
