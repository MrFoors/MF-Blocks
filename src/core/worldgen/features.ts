// Украшения чанка (ChunkGenerator.applyBiomeDecoration): шаг за шагом, внутри шага — по номерам, общим для всего мира. Список — от биомов вокруг,
// каждая попытка ещё раз спрашивает биом своей клетки. Правила и числа — из файлов игры, их читает хозяин; здесь — только подземная часть.
import type { GameRandom } from '../random.ts';
import type { Region } from './chunk.ts';
import { ORDER } from './gen/order.ts';
import { Dungeon } from './dungeon.ts';
import { Geode } from './geode.ts';
import { Ore } from './ore.ts';
import { WorldRandom, decorationSeed } from './random.ts';

type Pos = [number, number, number];
/** украшение: ставит себя в точке */
export interface Feature { place(w: Region, rnd: GameRandom, x: number, y: number, z: number): boolean }
type Placed = { name: string, step: number, index: number, feature: Feature, placement: any[] };
const bare = (s: string) => s.replace('minecraft:', '');
/** какие украшения уже умеем: вид из файла → чем ставить. Остальных в списке просто нет: на соседей это не влияет, случайное у каждого своё */
const KINDS: Record<string, (o: any, tags: Record<string, Set<string>>) => Feature> = { ore: (o, tags) => new Ore(o, tags), geode: (o, tags) => new Geode(o, tags), monster_room: (_, tags) => new Dungeon(tags) };
const TAGS = ['stone_ore_replaceables', 'deepslate_ore_replaceables', 'base_stone_overworld', 'height_specific_ore_replaceables', 'features_cannot_replace', 'geode_invalid_blocks'];

/** шаги под землёй: озёра, жеоды, подземелья, руды, камень с чешуйницами (GenerationStep.Decoration) */
const STEPS = [1, 2, 3, 6, 7];

export class Decorator {
  private list: Placed[]; private byBiome: Map<string, Set<string>>;
  constructor(list: Placed[], byBiome: Map<string, Set<string>>) { this.list = list; this.byBiome = byBiome; }
  /** get — прочитать файл данных игры (json); biomes — какие биомы бывают в мире; kinds — какие виды ставить (для сверки по одному) */
  static async load(biomes: string[], get: (path: string) => Promise<any>, kinds = Object.keys(KINDS)): Promise<Decorator> {
    const byBiome = new Map(await Promise.all(biomes.map(async b => [b, new Set((await get(`worldgen/biome/${b}.json`)).features.flat().map(bare) as string[])] as const)));
    const tags: Record<string, Set<string>> = {}, tag = async (n: string): Promise<string[]> => (await Promise.all((await get(`tags/block/${n}.json`)).values.map((v: string) => v[0] === '#' ? tag(bare(v.slice(1))) : [bare(v)]))).flat();
    await Promise.all(TAGS.map(async n => { tags[n] = new Set(await tag(n)); }));
    const want = STEPS.flatMap(step => (ORDER[step] ?? []).map((name, index) => ({ name, step, index }))).filter(p => [...byBiome.values()].some(s => s.has(p.name)));
    const list = await Promise.all(want.map(async p => { const o = await get(`worldgen/placed_feature/${p.name}.json`), q = typeof o.feature === 'string' ? await get(`worldgen/feature/${bare(o.feature)}.json`) : o.feature, kind = bare(q.type), make = KINDS[kind]; return make && kinds.includes(kind) ? { ...p, placement: o.placement, feature: make(q, tags) } : null; }));
    return new Decorator(list.filter(p => !!p), byBiome);
  }
  /** near — биомы окна 3×3; each — для сверки: что поставлено */
  run(w: Region, near: Iterable<string>, each?: (p: Placed) => void, /** перед украшениями этого шага: встают постройки */ before?: (step: number) => void) {
    const base = decorationSeed(w.seed, w.cx, w.cz), rnd = new WorldRandom(0n), can = new Set<string>(); for (const b of near) for (const n of this.byBiome.get(b) ?? []) can.add(n);
    for (const p of this.list) { if (!can.has(p.name)) continue; before?.(p.step); rnd.seed(BigInt.asIntN(64, base + BigInt(p.index + 10000 * p.step))); this.spots(w, rnd, p, 0, [w.cx * 16, w.chunk(w.cx * 16, w.cz * 16)!.min, w.cz * 16]); each?.(p); }
    before?.(Infinity);
  }
  /** расстановка: каждое правило превращает точку в ноль, одну или несколько; дальше — вглубь по каждой */
  private spots(w: Region, rnd: GameRandom, p: Placed, i: number, [x, y, z]: Pos): void {
    if (i === p.placement.length) { p.feature.place(w, rnd, x, y, z); return; } const m = p.placement[i], go = (q: Pos) => this.spots(w, rnd, p, i + 1, q);
    switch (bare(m.type)) {
      case 'count': for (let n = int(m.count, rnd); n > 0; n--) go([x, y, z]); return;
      case 'rarity_filter': if (rnd.float() < Math.fround(1 / m.chance)) go([x, y, z]); return;
      case 'in_square': { const a = rnd.int(16) + x; return go([a, y, rnd.int(16) + z]); }
      case 'height_range': return go([x, height(m.height, rnd, w), z]);
      case 'biome': if (this.byBiome.get(w.biome(x, y, z))?.has(p.name)) go([x, y, z]); return;
    }
    throw new Error('расстановка ' + m.type);
  }
}
const between = (r: GameRandom, a: number, b: number) => r.int(b - a + 1) + a;
/** IntProvider */
export function int(v: any, r: GameRandom): number { if (typeof v === 'number') return v; if (bare(v.type) === 'uniform') return between(r, v.min_inclusive, v.max_inclusive); if (bare(v.type) === 'constant') return v.value; throw new Error('число ' + v.type); }
/** HeightProvider: ровно или «горкой» */
function height(h: any, r: GameRandom, w: Region): number {
  const c = w.chunk(w.cx * 16, w.cz * 16)!, y = (a: any) => a.absolute ?? (a.above_bottom !== undefined ? c.min + a.above_bottom : c.min + c.height - 1 - a.below_top);
  const a = y(h.min_inclusive), b = y(h.max_inclusive), flat = h.plateau ?? 0; if (a > b) return a;
  switch (bare(h.type)) { case 'uniform': return between(r, a, b); case 'trapezoid': { if (flat >= b - a) return between(r, a, b); const s = Math.trunc((b - a - flat) / 2), e = b - a - s, k = between(r, 0, e); return a + k + between(r, 0, s); } }
  throw new Error('высота ' + h.type);
}
