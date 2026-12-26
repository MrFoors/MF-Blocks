// Случайные числа структур — как в игре (docs/structures.md, раздел 1). Число мира и номер чанка → постройка; сверка — tests/structures.test.ts.
import { GameRandom } from '../random.ts';

const M64 = (1n << 64n) - 1n, GOLD = 0x9e3779b97f4a7c15n, SILVER = 0x6a09e667f3bcc909n, S = (v: bigint) => BigInt.asIntN(64, v), i32 = (v: number) => BigInt(v | 0);
const F = Math.fround(5.9604645e-8), DB = Math.fround(1.110223e-16);

/** ядро Xoroshiro128++ */
class Xoro {
  private lo: bigint; private hi: bigint;
  constructor(lo: bigint, hi: bigint) { this.lo = lo & M64; this.hi = hi & M64; if (!(this.lo | this.hi)) { this.lo = GOLD; this.hi = SILVER; } }
  long() {
    const a = this.lo, b = this.hi ^ a, rot = (v: bigint, n: bigint) => (v << n | v >> (64n - n)) & M64;
    const r = rot(a + this.hi & M64, 17n) + a & M64; this.lo = rot(a, 49n) ^ b ^ (b << 21n & M64); this.hi = rot(b, 28n); return r;
  }
}
/** 64 бита зерна → 128 (перемешивание Стаффорда) */
const mix = (z: bigint) => { z = (z ^ z >> 30n) * 0xbf58476d1ce4e5b9n & M64; z = (z ^ z >> 27n) * 0x94d049bb133111ebn & M64; return z ^ z >> 31n; };
const upgrade = (seed: bigint) => { const lo = (seed ^ SILVER) & M64; return new Xoro(mix(lo), mix(lo + GOLD & M64)); };

/** XoroshiroRandomSource */
export class XoroRandom {
  private g: Xoro; private spare: number | null = null;
  constructor(seed: bigint | Xoro) { this.g = typeof seed === 'bigint' ? upgrade(seed) : seed; }
  long() { return S(this.g.long()); }
  int(n: number) {
    const b = BigInt(n); let v = (this.g.long() & 0xffffffffn) * b, f = v & 0xffffffffn;
    if (f < b) { const low = ((1n << 32n) - b) % b; while (f < low) { v = (this.g.long() & 0xffffffffn) * b; f = v & 0xffffffffn; } }
    return Number(v >> 32n);
  }
  bool() { return (this.g.long() & 1n) !== 0n; }
  float() { return Math.fround(Number(this.g.long() >> 40n) * F); }
  double() { return Number(this.g.long() >> 11n) * DB; }
  gauss() { if (this.spare !== null) { const v = this.spare; this.spare = null; return v; } let x, y, q; do { x = 2 * this.double() - 1; y = 2 * this.double() - 1; q = x * x + y * y; } while (q >= 1 || q === 0); const m = Math.sqrt(-2 * Math.log(q) / q); this.spare = y * m; return x * m; }
  /** forkPositional: своё случайное у каждой клетки */
  positional() { const lo = this.g.long(), hi = this.g.long(); return { /** зерно — для Spot (worldgen/random.ts) */ lo, hi, at: (x: number, y: number, z: number) => new XoroRandom(new Xoro(BigInt.asUintN(64, posSeed(x, y, z)) ^ lo, hi)),
    /** fromHashOf: половинки MD5 имени */ named: (a: bigint, b: bigint) => new XoroRandom(new Xoro(a ^ lo, b ^ hi)) }; }
}

/** Mth.getSeed: число клетки */
export function posSeed(x: number, y: number, z: number) {
  const s = BigInt(Math.imul(x, 3129871)) ^ S(BigInt(z) * 116129781n) ^ BigInt(y);
  return S(s * s * 42317861n + s * 11n) >> 16n;
}
/** LegacyPositionalRandomFactory.at: seed — nextLong источника (0 — просто по клетке, как у обработчиков шаблона) */
export const legacyAt = (seed: bigint, x: number, y: number, z: number) => new GameRandom(posSeed(x, y, z) ^ seed);

/** WorldgenRandom поверх Xoroshiro: числа берутся по bits, как у старого генератора, а биты — из нового */
class XoroBits extends GameRandom {
  private declare x: Xoro;
  override seed(v: bigint) { super.seed(v); this.x = upgrade(v); }
  protected override next(bits: number) { return Number(this.x.long() >> BigInt(64 - bits)); }
}

/** случайное сборки структуры: число мира и чанк (setLargeFeatureSeed) */
export function startRandom(seed: bigint, cx: number, cz: number) {
  const r = new GameRandom(seed), a = r.long(), b = r.long();
  r.seed(S(i32(cx) * a ^ i32(cz) * b ^ seed)); return r;
}
/** случайное постановки в чанке: число мира, чанк, шаг и место структуры в очереди шага (setDecorationSeed, setFeatureSeed) */
export function chunkRandom(seed: bigint, cx: number, cz: number, step: number, index: number): GameRandom {
  const r = new XoroBits(seed), a = r.long() | 1n, b = r.long() | 1n;
  r.seed(S((BigInt(cx * 16) * a + BigInt(cz * 16) * b ^ seed) + BigInt(index + 10000 * step))); return r;
}
/** случайное «самого мира» в чанке (WorldGenRegion.getRandom); числа — MD5 от minecraft:worldgen_region_random */
export const regionRandom = (seed: bigint, cx: number, cz: number) => new XoroRandom(seed).positional().named(0x801bc97bf768dab0n, 0x48c569aa46fb5065n).positional().at(cx * 16, 0, cz * 16);
/** BlockPos.asLong */
export const longPos = (x: number, y: number, z: number) => S(BigInt.asUintN(26, BigInt(x)) << 38n | BigInt.asUintN(26, BigInt(z)) << 12n | BigInt.asUintN(12, BigInt(y)));
