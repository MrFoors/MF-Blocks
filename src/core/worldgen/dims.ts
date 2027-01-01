// Измерения: что у земли Незера и Края не так, как в обычном мире (настройки — worldgen/noise_settings). Имя измерения всегда приходит снаружи, по биому его не угадываем
import { Rims, volume, type Density } from './density.ts';
import { EndClimate } from './end.ts';

export type Dim = 'overworld' | 'the_nether' | 'the_end';
/** settings — имя настроек и корня правил материала; min, height — высота мира; deep — сколько из неё занимает земля: в Незере она кончается на 127, а выше бедрока — только грибы */
export const DIMS: Record<Dim, { settings: string, min: number, height: number, deep: number, /** уровень моря; в Незере — лавы */ sea: number }> = {
  overworld: { settings: 'overworld', min: -64, height: 384, deep: 384, sea: 63 },
  the_nether: { settings: 'nether', min: 0, height: 256, deep: 128, sea: 32 },
  the_end: { settings: 'end', min: 0, height: 256, deep: 128, sea: 0 },
};

/** биомы Незера (MultiNoiseBiomeSourceParameterList.NETHER): тепло, влажность и насколько биом уступает другим — ×10000. По высоте не меняются */
const CLIMATE: [string, number, number, number][] = [['nether_wastes', 0, 0, 0], ['soul_sand_valley', 0, -5000, 0], ['crimson_forest', 4000, 0, 0], ['warped_forest', 0, 5000, 3750], ['basalt_deltas', -5000, 0, 1750]];
/** имена биомов Незера */ export const HELL = CLIMATE.map(b => b[0]);
export class NetherClimate {
  readonly biomes = HELL; private rims = new Rims<Uint8Array>(); readonly router: any;
  constructor(router: any) { this.router = router; }
  /** что понадобится от формулы */ get parts() { return [this.router.temperature, this.router.vegetation]; }
  /** то же, что у Climate */
  one(f: Density, qx: number, qy: number, qz: number) { return this.volume(f, 1, 1, 1, qx, qy, qz)[0]; }
  chunk(f: Density, cx: number, cz: number, lo: number, ny: number) { return this.rims.fill(cx, cz, lo + ':', 6, 2, ny, () => new Uint8Array(36 * ny), (x, z, nx, nz) => this.volume(f, nx, ny, nz, cx * 4 - 1 + x, lo, cz * 4 - 1 + z)).slice(); }
  volume(f: Density, nx: number, ny: number, nz: number, qx: number, _qy: number, qz: number, _keep = false) {
    const v = volume(nx, 1, nz, qx * 4, 0, qz * 4, 4, 1, 4), t = f.sample(this.router.temperature, v), h = f.sample(this.router.vegetation, v), out = new Uint8Array(nx * nz * ny), q = (v: number) => Math.trunc(Math.fround(v * 10000));
    for (let i = 0; i < nx * nz; i++) { let least = Infinity, best = 0; CLIMATE.forEach(([, a, b, o], k) => { const d = (q(t[i]) - a) ** 2 + (q(h[i]) - b) ** 2 + o * o; if (d < least) { least = d; best = k; } }); out.fill(best, i * ny, (i + 1) * ny); }
    return out;
  }
}
/** биомы измерения, если они не по таблице обычного мира */
export const ownClimate = (dim: Dim, router: any) => dim === 'the_nether' ? new NetherClimate(router) : dim === 'the_end' ? new EndClimate(router) : null;
export type OwnClimate = NetherClimate | EndClimate;
