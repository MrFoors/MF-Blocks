/** LegacyRandomSource: случайное игры по зерну (48 бит, как java.util.Random) — для сверки со сценами, где зерно известно */
const HALF = 16777216, HI = 1502, LO = 15525485, F = Math.fround(5.9604645e-8), DB = Math.fround(1.110223e-16);
export class GameRandom {
  /** 48 бит двумя половинами по 24: на BigInt то же самое вчетверо медленнее, а бросков на чанк — тысячи */ private hi = 0; private lo = 0; private g: number | null = null;
  constructor(seed: bigint) { this.seed(seed); }
  seed(v: bigint) { this.lo = Number(BigInt.asUintN(24, v)) ^ LO; this.hi = Number(BigInt.asUintN(24, v >> 24n)) ^ HI; this.g = null; }
  protected next(bits: number) { const l = this.lo * LO + 11, h = this.hi * LO + this.lo * HI + Math.floor(l / HALF); this.lo = l % HALF; this.hi = h % HALF; return bits <= 24 ? this.hi >>> 24 - bits : this.hi * 2 ** (bits - 24) + (this.lo >>> 48 - bits); } // всё меньше 2^53 — точно
  float() { return Math.fround(this.next(24) * F); }
  bool() { return this.next(1) !== 0; }
  double() { const a = this.next(26); return (a * 2 ** 27 + this.next(27)) * DB; }
  /** nextInt без границы: 32 бита */ int32() { return this.next(32) | 0; }
  /** nextLong: 64 бита со знаком */
  long() { return BigInt.asIntN(64, (BigInt(this.next(32)) << 32n) + BigInt(this.next(32) | 0)); }
  /** 0…n−1 */
  int(n: number) { if ((n & n - 1) === 0) return Math.floor(n * this.next(31) / 2147483648); for (;;) { const v = this.next(31), m = v % n; if (v - m + n - 1 < 2 ** 31) return m; } }
  /** nextGaussian (MarsagliaPolarGaussian): считает по два, второе — в запас */
  gauss() { if (this.g !== null) { const v = this.g; this.g = null; return v; } let x, y, q; do { x = 2 * this.double() - 1; y = 2 * this.double() - 1; q = x * x + y * y; } while (q >= 1 || q === 0); const m = Math.sqrt(-2 * Math.log(q) / q); this.g = y * m; return x * m; }
  /** RandomSource.triangle(double, double) */
  tri(mean: number, spread: number) { return mean + spread * (this.double() - this.double()); }
}
