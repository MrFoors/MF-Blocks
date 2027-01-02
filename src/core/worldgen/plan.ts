// Тип мира (WorldPresets): чем он отличается от обычного. Большие биомы и расширенный — другие файлы формулы, один биом — та же земля без таблицы климата,
// суперплоский — слои вместо формулы (FlatLevelSource). Выбор — WorldOpts, Незер и Край от него не зависят
import type { Flat, WorldOpts } from '../world/opts.ts';
import { CLASSIC } from '../world/flat.ts';
import type { Density } from './density.ts';
import { DIMS, type Dim } from './dims.ts';

export type Plan = { /** файл noise_settings */ settings: string, /** один биом на весь мир */ biome?: string, flat?: Flat, /** уровень моря для построек */ sea: number, /** создавать постройки */ structures: boolean, bonus: boolean };
export function planOf(opts: WorldOpts = {}, dim: Dim = 'overworld'): Plan {
  const { settings, sea } = DIMS[dim], { type = 'normal', structures = true } = opts, own = { settings, sea, structures, bonus: false }; if (dim !== 'overworld') return own; own.bonus = !!opts.bonus;
  if (type === 'flat') { const flat = opts.flat ?? CLASSIC; return { ...own, flat, biome: flat.biome, sea: -63 }; }
  return type === 'single_biome' ? { ...own, biome: opts.biome ?? 'plains' } : type === 'normal' ? own : { ...own, settings: type };
}

/** FixedBiomeSource: биом один, спрашивать формулу незачем */
export class OneBiome {
  readonly biomes: string[]; /** что понадобится от формулы */ readonly parts: any[] = [];
  constructor(biome: string) { this.biomes = [biome]; }
  one(_f: Density, _x: number, _y: number, _z: number) { return 0; }
  chunk(_f: Density, _cx: number, _cz: number, _lo: number, ny: number) { return new Uint8Array(36 * ny); }
  volume(_f: Density, nx: number, ny: number, nz: number, _x = 0, _y = 0, _z = 0, _keep = false) { return new Uint8Array(nx * ny * nz); }
}

type Biome = { features: string[][] };
const bare = (s: string) => s.replace('minecraft:', '');
/** порядок украшений, когда биом один (FeatureSorter от одного списка — он сам). Номер в нём — зерно случайного, поэтому общий список обычного мира не годится.
 *  У суперплоского — без шагов с постройками, свои озёра лавы, и только если украшения включены (adjustGenerationSettings) */
export function orderOf(b: Biome, flat?: Flat): string[][] {
  const all = Array.from({ length: 11 }, (_, i) => (b.features[i] ?? []).map(bare)); if (!flat) return all; const hollow = flat.layers.every(([n]) => n === 'air'), on = flat.features && (!hollow || flat.biome === 'the_void');
  return all.map((l, i) => i === 1 && flat.lakes ? ['lake_lava_underground', 'lake_lava_surface'] : on && i !== 3 && i !== 4 ? l : []);
}
