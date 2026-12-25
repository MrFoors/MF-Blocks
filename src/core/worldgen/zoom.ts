// Биом клетки по сетке 4×4×4 (BiomeManager.getBiome): граница размыта — у каждого узла сетки своё смещение, берётся ближайший из восьми.
import { zoomSeed } from './random.ts';

const M = 6364136223846793005n, A = 1442695040888963407n, U = (v: bigint) => BigInt.asUintN(64, v);
const next = (v: bigint, c: bigint) => U(v * (v * M + A) + c), fiddle = (v: bigint) => (Number(v >> 24n & 1023n) / 1024 - .5) * .9;
export class Zoom {
  private seed: bigint; private near = new Map<string, [number, number, number]>();
  constructor(seed: bigint) { this.seed = U(zoomSeed(seed)); }
  private shift(x: number, y: number, z: number) {
    const k = x + ',' + y + ',' + z; let v = this.near.get(k); if (v) return v; const c = [x, y, z].map(BigInt); let r = this.seed; for (let i = 0; i < 6; i++) r = next(r, c[i % 3]);
    const a = fiddle(r); r = next(r, this.seed); const b = fiddle(r); r = next(r, this.seed); if (this.near.size > 40000) this.near.clear(); this.near.set(k, v = [a, b, fiddle(r)]); return v;
  }
  /** at — биом узла сетки (координаты / 4) */
  biome(x: number, y: number, z: number, at: (qx: number, qy: number, qz: number) => string): string {
    x -= 2; y -= 2; z -= 2; const px = x >> 2, py = y >> 2, pz = z >> 2, fx = (x & 3) / 4, fy = (y & 3) / 4, fz = (z & 3) / 4; let best = Infinity, bi = 0;
    for (let i = 0; i < 8; i++) { const a = i >> 2, b = i >> 1 & 1, c = i & 1, s = this.shift(px + a, py + b, pz + c), d = (fz - c + s[2]) ** 2 + (fy - b + s[1]) ** 2 + (fx - a + s[0]) ** 2; if (d < best) { best = d; bi = i; } }
    return at(px + (bi >> 2), py + (bi >> 1 & 1), pz + (bi & 1));
  }
}
