// Одиночный мир целиком: квадрат size×size вокруг начала по числу мира. Толща и жилы → туннели → украшения, ряд за рядом: в памяти — только соседние ряды чанков.
// Без браузера: файлы игры и ход работы — от хозяина (client/genWorld.ts — в своём потоке; тесты — в node)
import type { Dump } from '../world/world.ts';
import type { Data } from '../structure/site.ts';
import { Carvers } from './carver.ts';
import { Chunk, HEIGHT, MIN_Y, Palette, Region } from './chunk.ts';
import type { Files } from './density.ts';
import { Decorator } from './features.ts';
import { Terrain } from './terrain.ts';
import { Veins } from './vein.ts';

/** data — сундуки и рассадники, flow — где жидкость должна потечь */
export type Single = { dump: Dump, data: [string, Data][], flow: string[] };
const BIOME = 'plains', CH = 64; // ponytail: биом один — до шага «биомы»

/** get — файл данных игры («worldgen/noise/offset.json»); step — сколько сделано, от 0 до 1 */
export async function singleWorld(seed: bigint, size: number, get: Files, step?: (done: number) => void): Promise<Single> {
  const files: Files = p => get('worldgen/' + p), veins = await Veins.load(files), [land, carvers, decor] = await Promise.all([Terrain.load(seed, files, veins.parts), Carvers.load([BIOME], get), Decorator.load([BIOME], get)]);
  const n = size / 32, pal = new Palette(), rows = new Map<number, Chunk[]>(), tiles = new Map<string, Map<number, Uint16Array>>(), data: Single['data'] = [], flow: string[] = [];
  // ponytail: кольцо за краем — только толща: руда и жеоды оттуда внутрь не заходят. Станет мир шире — украсить и кольцо
  const row = (cz: number) => { let r = rows.get(cz); if (!r) { rows.set(cz, r = []); for (let cx = -n - 1; cx <= n; cx++) { const c = new Chunk(cx, cz, pal), water = land.fill(c); land.material(c, veins.at(land, c)); land.carve(c, carvers.mask(seed, cx, cz, () => BIOME), water); c.freeze(); r.push(c); } } return r; };
  const done = (cz: number) => { // ряд готов — в слои мира 64×64
    for (const c of rows.get(cz)!.slice(1, -1)) { const k = (c.cx >> 2) + ',' + (c.cz >> 2), ox = c.cx * 16 & 63, oz = c.cz * 16 & 63; let t = tiles.get(k); if (!t) tiles.set(k, t = new Map());
      for (let h = 0; h < HEIGHT; h++) { let l = t.get(h); for (let i = 0; i < 256; i++) { const v = c.ids[h << 8 | i]; if (v < 2) continue; if (!l) t.set(h, l = new Uint16Array(CH * CH)); l[(oz + (i >> 4)) << 6 | ox + (i & 15)] = v; } }
      data.push(...c.data); for (const m of c.marks) flow.push(m.join()); } };
  for (let cz = -n; cz < n; cz++) {
    const r = [row(cz - 1), row(cz), row(cz + 1)]; for (let cx = -n; cx < n; cx++) decor.run(new Region(seed, cx, cz, (x, z) => r[z - cz + 1][x + n + 1]), [BIOME]);
    if (cz > -n) done(cz - 1); rows.delete(cz - 2); step?.((cz + n + 1) / (2 * n));
  }
  done(n - 1); const rle = (l: Uint16Array) => { const o: number[] = []; for (let i = 0; i < l.length;) { let j = i + 1; while (j < l.length && l[j] === l[i]) j++; o.push(j - i, l[i]); i = j; } return o; };
  const c = [...tiles].map(([k, t]) => [...k.split(',').map(Number), [...t].map(([h, l]) => [h + MIN_Y, rle(l)])] as unknown as Dump['c'][number]); return { dump: { pal: pal.list.map((s, i) => i < 2 ? '' : s), c, h: [MIN_Y, MIN_Y + HEIGHT - 1] }, data, flow };
}
