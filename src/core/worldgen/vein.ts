// Рудные жилы (OreVeinRule): длинные извилистые полосы — медь в граните выше сланца, железо в туфе глубже. Ставятся вместе с материалом: после бедрока, до сланца.
// Где жила, как она богата и где в ней пропуски — части формулы; здесь — случайное клетки
import type { XoroRandom } from '../structure/random.ts';
import type { Chunk } from './chunk.ts';
import { volume, type Files } from './density.ts';
import { full } from './ore.ts';
import type { Terrain } from './terrain.ts';

type Kind = { density: string, richness: string, gap: string, ore: string, raw: string, filler: string, chance: number };
/** выше жил не бывает (в формуле — ниже 50): верх не считаем. ponytail: число — руками; вырастут жилы в новой версии — сверка покажет */
const TOP = 56;
const bare = (s: string) => s.replace('minecraft:', '');
/** порядок — как в правиле material_rule/overworld */
const FILES = ['copper_ore_vein', 'iron_ore_vein'];

export class Veins {
  private kinds: Kind[]; private constructor(kinds: Kind[]) { this.kinds = kinds; }
  /** files — файлы игры из папки worldgen */
  static async load(files: Files) {
    return new Veins(await Promise.all(FILES.map(async f => { const o = await files(`material_rule/overworld/${f}.json`); return { density: bare(o.density), richness: bare(o.richness), gap: bare(o.filler_gap), ore: full(o.ore_block), raw: full(o.raw_ore_block), filler: full(o.filler_block), chance: Math.fround(o.raw_ore_chance) }; })));
  }
  /** какие части формулы нужны — для Terrain.load */
  get parts() { return [...new Set(this.kinds.flatMap(k => [k.density, k.richness, k.gap]))].map(p => 'minecraft:' + p); }
  /** жилы чанка для Terrain.material; нет ни одной — undefined. Звать после fill() */
  at(w: Terrain, c: Chunk): ((x: number, y: number, z: number) => string | undefined) | undefined {
    const H = TOP - c.min, part = (p: string) => w.density.sample(p, volume(16, H, 16, c.cx * 16, c.min, c.cz * 16)), live = this.kinds.map(k => ({ k, d: part(k.density), rich: null as ArrayLike<number> | null, gap: null as ArrayLike<number> | null })).filter(v => v.d.some((q: number) => q > 0)); if (!live.length) return;
    for (const v of live) { v.rich = part(v.k.richness); v.gap = part(v.k.gap); } const rnd = w.density.named('ore').positional() as { at(x: number, y: number, z: number): XoroRandom };
    return (x, y, z) => { if (y >= TOP) return; const i = ((z & 15) * 16 + (x & 15)) * H + y - c.min;
      for (const { k, d, rich, gap } of live) { if (!(d[i] > 0)) continue; const r = rnd.at(x, y, z); if (r.float() > d[i]) continue; return r.float() < rich![i] && gap![i] < 0 ? r.float() < k.chance ? k.raw : k.ore : k.filler; } };
  }
}
