// Измерения: что у земли Незера не так, как в обычном мире (настройки — worldgen/noise_settings). Имя измерения всегда приходит снаружи, по биому его не угадываем
import { Rims, volume, type Density } from './density.ts';

export type Dim = 'overworld' | 'the_nether';
/** settings — имя настроек и корня правил материала; min, height — высота мира; deep — сколько из неё занимает земля: в Незере она кончается на 127, а выше бедрока — только грибы */
export const DIMS: Record<Dim, { settings: string, min: number, height: number, deep: number }> = {
  overworld: { settings: 'overworld', min: -64, height: 384, deep: 384 },
  the_nether: { settings: 'nether', min: 0, height: 256, deep: 128 },
};

/** биомы Незера (MultiNoiseBiomeSourceParameterList.NETHER): тепло, влажность и насколько биом уступает другим — ×10000. По высоте не меняются */
const CLIMATE: [string, number, number, number][] = [['nether_wastes', 0, 0, 0], ['soul_sand_valley', 0, -5000, 0], ['crimson_forest', 4000, 0, 0], ['warped_forest', 0, 5000, 3750], ['basalt_deltas', -5000, 0, 1750]];
/** имена биомов Незера */ export const HELL = CLIMATE.map(b => b[0]);
export class NetherClimate {
  readonly biomes = HELL; private rims = new Rims<Uint8Array>(); readonly router: any;
  constructor(router: any) { this.router = router; }
  /** что понадобится от формулы */ get parts() { return [this.router.temperature, this.router.vegetation]; }
  /** то же, что Climate.chunk */
  chunk(f: Density, cx: number, cz: number, lo: number, ny: number) {
    return this.rims.fill(cx, cz, lo + ':', 6, 2, ny, () => new Uint8Array(36 * ny), (x, z, nx, nz) => {
      const v = volume(nx, 1, nz, (cx * 4 - 1 + x) * 4, 0, (cz * 4 - 1 + z) * 4, 4, 1, 4), t = f.sample(this.router.temperature, v), h = f.sample(this.router.vegetation, v), out = new Uint8Array(nx * nz * ny), q = (v: number) => Math.trunc(Math.fround(v * 10000));
      for (let i = 0; i < nx * nz; i++) { let least = Infinity, best = 0; CLIMATE.forEach(([, a, b, o], k) => { const d = (q(t[i]) - a) ** 2 + (q(h[i]) - b) ** 2 + o * o; if (d < least) { least = d; best = k; } }); out.fill(best, i * ny, (i + 1) * ny); }
      return out; }).slice();
  }
}
