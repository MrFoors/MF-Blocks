// Случайное генерации — быстро, без BigInt: на чанк уходят десятки тысяч чисел. Числа те же, что у структур (structure/random.ts, сверено с игрой);
// откуда берётся зерно — там же, раздел «Случайность» в docs/worldgen.md.
import { GameRandom } from '../random.ts';
import { posSeed } from '../structure/random.ts';

const M64 = (1n << 64n) - 1n, GOLD = 0x9e3779b97f4a7c15n, SILVER = 0x6a09e667f3bcc909n;
const mix = (z: bigint) => { z = (z ^ z >> 30n) * 0xbf58476d1ce4e5b9n & M64; z = (z ^ z >> 27n) * 0x94d049bb133111ebn & M64; return z ^ z >> 31n; };
const F = Math.fround(5.9604645e-8), DB = Math.fround(1.110223e-16);

/** WorldgenRandom поверх Xoroshiro128++: 64-битные половины — парами int32 */
export class WorldRandom extends GameRandom {
  private declare al: number; private declare ah: number; private declare bl: number; private declare bh: number;
  /** запасное нормальное число переживает новое зерно: в игре оно одно на все украшения чанка */ private spare: number | null = null;
  override gauss() { if (this.spare !== null) { const v = this.spare; this.spare = null; return v; } let x, y, q; do { x = 2 * this.double() - 1; y = 2 * this.double() - 1; q = x * x + y * y; } while (q >= 1 || q === 0); const m = Math.sqrt(-2 * Math.log(q) / q); this.spare = y * m; return x * m; }
  override seed(v: bigint) {
    super.seed(v); const lo = (v ^ SILVER) & M64; let a = mix(lo), b = mix(lo + GOLD & M64); if (!(a | b)) { a = GOLD; b = SILVER; }
    this.al = Number(a & 0xffffffffn) | 0; this.ah = Number(a >> 32n) | 0; this.bl = Number(b & 0xffffffffn) | 0; this.bh = Number(b >> 32n) | 0;
  }
  /** состояние — в память модуля и обратно (decorFast.ts) */ save(o: Int32Array) { o[0] = this.al; o[1] = this.ah; o[2] = this.bl; o[3] = this.bh; } load(o: Int32Array) { this.al = o[0]; this.ah = o[1]; this.bl = o[2]; this.bh = o[3]; }
  /** верхние bits бит следующего числа */
  protected override next(bits: number) {
    const al = this.al, ah = this.ah, bl = this.bl, bh = this.bh;
    // верх = rotl(a + b, 17) + a
    const sl = (al >>> 0) + (bl >>> 0), sh = ah + bh + (sl > 0xffffffff ? 1 : 0) | 0, s = sl | 0, rl = s << 17 | sh >>> 15, rh = sh << 17 | s >>> 15;
    const ol = (rl >>> 0) + (al >>> 0), out = rh + ah + (ol > 0xffffffff ? 1 : 0) | 0;
    const xl = al ^ bl, xh = ah ^ bh; // a = rotl(a, 49) ^ x ^ x << 21; b = rotl(x, 28)
    this.al = (al >>> 15 | ah << 17) ^ xl ^ xl << 21; this.ah = (ah >>> 15 | al << 17) ^ xh ^ (xh << 21 | xl >>> 11);
    this.bl = xl << 28 | xh >>> 4; this.bh = xh << 28 | xl >>> 4;
    return out >>> 32 - bits;
  }
  override float() { return Math.fround(this.next(24) * F); }
  override double() { const a = this.next(26); return (a * 134217728 + this.next(27)) * DB; }
  override int(n: number) { return below(n, () => this.next(31)); }
}
/** старшие 32 бита произведения двух беззнаковых */
const high = (a: number, b: number) => { const a0 = a & 65535, a1 = a >>> 16, b0 = b & 65535, b1 = b >>> 16, t = a1 * b0 + (a0 * b0 >>> 16), q = a0 * b1 + (t & 65535); return a1 * b1 + (t >>> 16) + (q >>> 16) | 0; };
/** своё случайное клетки (positional().at) — те же числа, но без BigInt и без объекта на клетку: на чанк их тысячи (бедрок, сланец, жилы). Годится до следующего at() */
export class Spot {
  private sl: number; private sh: number; private al = 0; private ah = 0; private bl = 0; private bh = 0; private kl: number; private kh: number; private low = 0;
  constructor(p: { lo: bigint, hi: bigint }) { const w = (v: bigint) => Number(BigInt.asIntN(32, v)); this.sl = w(p.lo); this.sh = w(p.lo >> 32n); this.kl = w(p.hi); this.kh = w(p.hi >> 32n); }
  at(x: number, y: number, z: number) { // posSeed: s = x·k ^ z·k ^ y; (s·s·42317861 + s·11) >> 16
    const X = Math.imul(x, 3129871), l = X ^ Math.imul(z, 116129781) ^ y, h = X >> 31 ^ (high(z, 116129781) + Math.imul(z >> 31, 116129781)) ^ y >> 31;
    const m = Math.imul(l, 42317861), n = high(l, 42317861) + Math.imul(h, 42317861) | 0, q = m + 11 | 0, r = n + ((m >>> 0) + 11 > 0xffffffff ? 1 : 0) | 0, lo = Math.imul(l, q), hi = high(l, q) + Math.imul(l, r) + Math.imul(h, q) | 0;
    this.al = (lo >>> 16 | hi << 16) ^ this.sl; this.ah = hi >> 16 ^ this.sh; this.bl = this.kl; this.bh = this.kh; return this;
  }
  /** следующее число: старшая половина, младшая — в low */
  private next() {
    const { al, ah, bl, bh } = this, t = (al >>> 0) + (bl >>> 0), sh = ah + bh + (t > 0xffffffff ? 1 : 0) | 0, s = t | 0, rl = s << 17 | sh >>> 15, rh = sh << 17 | s >>> 15, o = (rl >>> 0) + (al >>> 0), xl = al ^ bl, xh = ah ^ bh;
    this.al = (al >>> 15 | ah << 17) ^ xl ^ xl << 21; this.ah = (ah >>> 15 | al << 17) ^ xh ^ (xh << 21 | xl >>> 11); this.bl = xl << 28 | xh >>> 4; this.bh = xh << 28 | xl >>> 4; this.low = o >>> 0; return rh + ah + (o > 0xffffffff ? 1 : 0) >>> 0;
  }
  float() { return Math.fround((this.next() >>> 8) * F); }
  double() { const h = this.next(); return (h * 2097152 + (this.low >>> 11)) * DB; }
  int(n: number) { for (;;) { this.next(); const v = this.low * n, rest = v % 4294967296; if (rest >= n || rest >= (4294967296 - n) % n) return Math.floor(v / 4294967296); } }
}
/** String.hashCode */ export const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = h * 31 + s.charCodeAt(i) | 0; return BigInt(h); };
/** старое случайное мира (LegacyRandomSource): им по-прежнему считается Незер */
export class OldRandom extends GameRandom { positional() { return oldPlaces(this.long()); } }
export const oldPlaces = (old: bigint) => ({ old, at: (x: number, y: number, z: number) => new OldRandom(posSeed(x, y, z) ^ old), named: (name: string) => new OldRandom(hash(name) ^ old) });
/** случайное клетки: у обычного мира — быстрый Spot */ export type Cells = { at(x: number, y: number, z: number): { float(): number, double(): number, int(n: number): number } };
export const cells = (p: { lo: bigint, hi: bigint } | ReturnType<typeof oldPlaces>): Cells => 'old' in p ? p : new Spot(p);
/** nextInt из 31 бита: 0…n−1 */
function below(n: number, bits: () => number) { if ((n & n - 1) === 0) return Math.floor(n * bits() / 2147483648); for (;;) { const v = bits(), m = v % n; if (v - m + n - 1 < 2147483648) return m; } }

/** число украшений чанка (setDecorationSeed); к нему прибавляется номер украшения и 10000 × шаг */
export function decorationSeed(seed: bigint, cx: number, cz: number) {
  const r = new WorldRandom(seed), a = r.long() | 1n, b = r.long() | 1n; return BigInt.asIntN(64, BigInt(cx * 16) * a + BigInt(cz * 16) * b ^ seed);
}

const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
/** SHA-256 числа мира, первые 8 байт (BiomeManager.obfuscateSeed) — число размытых границ биомов */
export function zoomSeed(seed: bigint): bigint {
  const swap = (v: number) => (v << 24 | (v & 0xff00) << 8 | v >>> 8 & 0xff00 | v >>> 24) | 0, H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Int32Array(64), u = BigInt.asUintN(64, seed), rot = (v: number, n: number) => v >>> n | v << 32 - n; w[0] = swap(Number(u & 0xffffffffn)); w[1] = swap(Number(u >> 32n)); w[2] = 0x80000000; w[15] = 64;
  for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ a >>> 3) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ b >>> 10) | 0; }
  let [a, b, c, d, e, f, g, h] = H; for (let i = 0; i < 64; i++) { const t = h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, q = (rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + (a & b ^ a & c ^ b & c) | 0; h = g; g = f; f = e; e = d + t | 0; d = c; c = b; b = a; a = t + q | 0; }
  return BigInt.asIntN(64, BigInt(swap(H[0] + a | 0) >>> 0) | BigInt(swap(H[1] + b | 0) >>> 0) << 32n);
}
