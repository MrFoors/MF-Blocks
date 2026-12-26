/** LegacyRandomSource: случайное игры по зерну (48 бит, как java.util.Random) — для сверки со сценами, где зерно известно */
const MASK = (1n << 48n) - 1n, MUL = 25214903917n, F = Math.fround(5.9604645e-8), DB = Math.fround(1.110223e-16);
export class GameRandom {
  private s = 0n; private g: number | null = null;
  constructor(seed: bigint) { this.seed(seed); }
  seed(v: bigint) { this.s = (v ^ MUL) & MASK; this.g = null; }
  protected next(bits: number) { this.s = this.s * MUL + 11n & MASK; return Number(this.s >> BigInt(48 - bits)); }
  float() { return Math.fround(this.next(24) * F); }
  bool() { return this.next(1) !== 0; }
  double() { const a = this.next(26); return (a * 2 ** 27 + this.next(27)) * DB; }
  /** nextInt без границы: 32 бита */ int32() { return this.next(32) | 0; }
  /** nextLong: 64 бита со знаком */
  long() { return BigInt.asIntN(64, (BigInt(this.next(32)) << 32n) + BigInt(this.next(32) | 0)); }
  /** 0…n−1 */
  int(n: number) { if ((n & n - 1) === 0) return Number(BigInt(n) * BigInt(this.next(31)) >> 31n); for (;;) { const v = this.next(31), m = v % n; if (v - m + n - 1 < 2 ** 31) return m; } }
  /** nextGaussian (MarsagliaPolarGaussian): считает по два, второе — в запас */
  gauss() { if (this.g !== null) { const v = this.g; this.g = null; return v; } let x, y, q; do { x = 2 * this.double() - 1; y = 2 * this.double() - 1; q = x * x + y * y; } while (q >= 1 || q === 0); const m = Math.sqrt(-2 * Math.log(q) / q); this.g = y * m; return x * m; }
  /** RandomSource.triangle(double, double) */
  tri(mean: number, spread: number) { return mean + spread * (this.double() - this.double()); }
}
