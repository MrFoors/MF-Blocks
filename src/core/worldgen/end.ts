// Край: дальние острова (EndIslandFunction), биомы по ним (TheEndBiomeSource), малые острова и хорус. Правила и числа — из игры
import { GameRandom } from '../random.ts';
import { perlin } from '../structure/endTerrain.ts';
import { pillar, pillars, platform } from '../structure/endIsland.ts';
import { chorusLinks } from '../world/block/chorus.ts';
import { D, type Dir } from '../world/block/block.ts';
import type { Region } from './chunk.ts';
import { Rims, volume, type Density } from './density.ts';
import type { Feature } from './features.ts';

const f = Math.fround, F2 = .5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1];
/** насколько место близко к дальнему острову: остров — чанк, где плоский шум (SimplexNoise) ниже −0,9; чем он крупнее, тем медленнее спад */
export class Islands {
  private p: Uint8Array; private known = new Map<number, number>();
  constructor(seed: bigint) { const r = new GameRandom(seed); for (let i = 0; i < 17292; i++) r.bool(); this.p = perlin(r).p; } // сдвиг шума игра отбрасывает, но случайное на него тратит
  private noise(x: number, z: number) {
    const { p } = this, s = (x + z) * F2, i = Math.floor(x + s), j = Math.floor(z + s), t = (i + j) * G2, x0 = x - (i - t), z0 = z - (j - t), a = x0 > z0 ? 1 : 0, b = 1 - a;
    const one = (i: number, j: number, x: number, z: number) => { let t = .5 - x * x - z * z; if (t < 0) return 0; const g = p[i + p[j & 255] & 255] % 12; t *= t; return t * t * (GX[g] * x + GY[g] * z); };
    return f(70 * (one(i, j, x0, z0) + one(i + a, j + b, x0 - a + G2, z0 - b + G2) + one(i + 1, j + 1, x0 - 1 + 2 * G2, z0 - 1 + 2 * G2)));
  }
  /** размер острова с серединой в чанке; 0 — острова нет. Ближе 64 чанков к началу их не бывает */
  private size(x: number, z: number) {
    if (x * x + z * z <= 4096) return 0; const k = x * 4194304 + z; let v = this.known.get(k); if (v !== undefined) return v;
    if (this.known.size > 1e5) this.known.clear(); this.known.set(k, v = this.noise(x, z) < f(-.9) ? f(f(f(f(Math.abs(x)) * 3439) + f(f(Math.abs(z)) * 147)) % 13 + 9) : 0); return v;
  }
  at(x: number, z: number) {
    const sx = Math.trunc(x / 8), sz = Math.trunc(z / 8), cx = Math.trunc(sx / 2), cz = Math.trunc(sz / 2), ox = sx % 2, oz = sz % 2; let best = -100;
    for (let a = -12; a <= 12; a++) for (let b = -12; b <= 12; b++) { const n = this.size(cx + a, cz + b); if (n) best = Math.max(best, Math.min(80, f(100 - f(f(Math.sqrt((ox - a * 2) ** 2 + (oz - b * 2) ** 2)) * n)))); }
    return f(f(best - 8) / 128);
  }
}

/** биомы Края: до 64 чанков от начала — один, дальше — по высоте острова в середине чанка */ export const END = ['the_end', 'end_highlands', 'end_midlands', 'small_end_islands', 'end_barrens'];
export class EndClimate {
  readonly biomes = END; private rims = new Rims<Uint8Array>(); private router: any;
  constructor(router: any) { this.router = router; }
  get parts() { return [this.router.erosion]; }
  /** то же, что у Climate */
  one(d: Density, qx: number, _qy: number, qz: number) { const x = qx >> 2, z = qz >> 2; if (x * x + z * z <= 4096) return 0; const v = d.sample(this.router.erosion, volume(1, 1, 1, x * 16 + 8, 0, z * 16 + 8))[0]; return v > .25 ? 1 : v >= -.0625 ? 2 : v < -.21875 ? 3 : 4; }
  chunk(d: Density, cx: number, cz: number, lo: number, ny: number) { return this.rims.fill(cx, cz, lo + ':', 6, 2, ny, () => new Uint8Array(36 * ny), (x, z, nx, nz) => this.volume(d, nx, ny, nz, cx * 4 - 1 + x, lo, cz * 4 - 1 + z)).slice(); }
  volume(d: Density, nx: number, ny: number, nz: number, qx: number, _qy: number, qz: number, _keep = false) {
    const out = new Uint8Array(nx * ny * nz); let i = 0, was = NaN, v = 0; for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++, i += ny) { const k = qx + a >> 2; if (!a || k !== was) { was = k; v = this.one(d, qx + a, 0, qz + b); } out.fill(v, i, i + ny); } return out;
  }
}

const STONE = 'minecraft:end_stone';
/** EndIslandFeature: малый остров — блин, сужающийся книзу */
export class Islet implements Feature {
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    for (let n = r.int(3) + 4; n > .5; n -= r.int(2) + .5, y--) for (let a = Math.floor(-n); a <= Math.ceil(n); a++) for (let b = Math.floor(-n); b <= Math.ceil(n); b++) if (a * a + b * b <= (n + 1) ** 2) w.set(x + a, y, z + b, STONE);
    return true;
  }
}
/** EndGatewayFeature: врата у дальних островов. Блоков не ставит — отдаёт место жильцом куска `end_gateway` (клетка самих врат, коренная порода — вокруг); ведут на 100, 50, 0 */
export class Gate implements Feature { place(w: Region, _r: GameRandom, x: number, y: number, z: number) { w.around[4].mobs.push({ type: 'end_gateway', x: x + .5, y, z: z + .5, yaw: 0 }); return true; } }
/** EndSpikeFeature: столб целиком ставит чанк, где его середина; кристалл на нём — жилец куска */
export class Spikes implements Feature {
  place(w: Region, _r: GameRandom, x: number, _y: number, z: number) {
    for (const p of pillars(w.seed)) if (p.x >> 4 === x >> 4 && p.z >> 4 === z >> 4) { pillar(p, (a, b, c, s) => { w.set(a, b, c, s || null); }); w.around[4].mobs.push({ type: 'end_crystal', x: p.x + .5, y: p.top + 1, z: p.z + .5, yaw: 0 }); } return true;
  }
}
/** EndPlatformFeature: площадка прибытия, место у неё одно — 100, 49, 0 */ export class Landing implements Feature { place(w: Region) { platform((a, b, c, s) => { w.set(a, b, c, s || null); }); return true; } }
const SIDES: Dir[] = ['north', 'east', 'south', 'west'], BACK: Record<string, Dir> = { north: 'south', east: 'west', south: 'north', west: 'east' };
/** ChorusPlantFeature, ChorusFlowerBlock.generatePlant: куст хоруса сразу взрослый */
export class Chorus implements Feature {
  place(w: Region, r: GameRandom, x: number, y: number, z: number) { if (w.get(x, y, z) || w.name(x, y - 1, z) !== 'end_stone') return false; this.stem(w, x, y, z); this.grow(w, r, x, y, z, x, z, 0); return true; }
  private stem(w: Region, x: number, y: number, z: number) { w.set(x, y, z, chorusLinks((a, b, c) => w.get(x + a, y + b, z + c))); }
  private open(w: Region, x: number, y: number, z: number, but?: Dir) { return SIDES.every(d => d === but || !w.get(x + D[d][0], y, z + D[d][2])); }
  private grow(w: Region, r: GameRandom, x: number, y: number, z: number, x0: number, z0: number, depth: number) {
    const tall = r.int(4) + 1 + +!depth; for (let i = 1; i <= tall; i++) { if (!this.open(w, x, y + i, z)) return; this.stem(w, x, y + i, z); this.stem(w, x, y + i - 1, z); }
    let more = false, n = depth < 4 ? r.int(4) + +!depth : 0; const h = y + tall;
    for (; n > 0; n--) { const d = SIDES[r.int(4)], a = x + D[d][0], b = z + D[d][2]; if (Math.abs(a - x0) >= 8 || Math.abs(b - z0) >= 8 || w.get(a, h, b) || w.get(a, h - 1, b) || !this.open(w, a, h, b, BACK[d])) continue; more = true; this.stem(w, a, h, b); this.stem(w, x, h, z); this.grow(w, r, a, h, b, x0, z0, depth + 1); }
    if (!more) w.set(x, h, z, 'minecraft:chorus_flower[age=5]');
  }
}
