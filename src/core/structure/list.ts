// Структуры игры, которые умеем строить (docs/structures.md). Новая: файл постройки, строчка здесь, сцены в tests/structures.
import type { Piece } from './piece.ts';
import type { GameRandom } from '../random.ts';
import { Site, type Box, type Land } from './site.ts';
import { chunkRandom, startRandom } from './random.ts';
import { SwampHut } from './swampHut.ts';
import { igloo } from './igloo.ts';
import { BEACHED, SHIPS, SHIP_LOOT, ship } from './shipwreck.ts';
import { FOSSILS, fossil } from './netherFossil.ts';
import type { Template } from './template.ts';

/** файлы игры для постройки: читает хозяин (сайт — по сети и с устройства, тест — скачивает) */
export type Files = { templates: Record<string, Template>, loot: Record<string, any> };
export const NONE: Files = { templates: {}, loot: {} };

export type Kind = {
  /** шаг генерации и место в очереди шага (data/game/…/structures/_order.json) — от них случайное чанка */
  step: number, index: number,
  /** собрать части: случайное, угол чанка, шаблоны, число мира, земля (нет — высота ещё не нужна) */
  build: (rnd: GameRandom, x: number, z: number, t: Record<string, Template>, seed: bigint, land?: Land) => Piece[],
  /** файлы игры, без которых не собрать: шаблоны и таблицы добычи */
  templates?: string[], loot?: string[],
  /** часть на поверхности: её середина — куда нажали, под ней ровняем землю */
  main: (p: Piece[]) => Piece,
  /** какой y у верхнего блока земли, когда постройка встала (для подравнивания); нет — игра землю под постройкой не трогает */
  ground?: (p: Piece[]) => number,
  /** зона: по коробкам частей или вся целиком (spawn_overrides) */
  zone?: 'piece' | 'full',
};
export const KINDS: Record<string, Kind> = {
  swamp_hut: { step: 4, index: 38, build: (r, x, z) => [new SwampHut(r, x, z)], main: p => p[0], ground: p => p[0].box[1] - 1, zone: 'piece' },
  // купол стоит на блок в земле; подвал — без зоны: в игре у иглу своих мобов нет
  igloo: { step: 4, index: 21, templates: ['igloo/top', 'igloo/middle', 'igloo/bottom'], loot: ['chests/igloo_chest'], build: igloo, main: p => p[p.length - 1], ground: p => p[p.length - 1].box[1] + 1 },
  shipwreck: { step: 4, index: 35, templates: SHIPS, loot: SHIP_LOOT, build: ship(false), main: p => p[0] },
  shipwreck_beached: { step: 4, index: 36, templates: BEACHED, loot: SHIP_LOOT, build: ship(true), main: p => p[0] },
  nether_fossil: { step: 7, index: 2, templates: FOSSILS, build: fossil, main: p => p[0], ground: p => p[0].box[1] },
};

export const hull = (p: Piece[]): Box => p.reduce<Box>((a, { box: b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])], [1 / 0, 1 / 0, 1 / 0, -1 / 0, -1 / 0, -1 / 0]);

/** Structure.generate: части для чанка (cx, cz) при числе мира seed */
export const assemble = (kind: string, seed: bigint, cx: number, cz: number, f = NONE, land?: Land) => KINDS[kind].build(startRandom(seed, cx, cz), cx * 16, cz * 16, f.templates, seed, land);

/** постановка по чанкам (StructureStart.placeInChunk): сначала x, потом z; у каждого чанка своё случайное. Шаг — один чанк: между
 *  шагами можно отдать кадр картинке, большая постройка не подвесит телефон */
export function* place(kind: string, seed: bigint, pieces: Piece[], w: Site): Generator<void> {
  const k = KINDS[kind], b = hull(pieces);
  for (let cz = b[2] >> 4; cz <= b[5] >> 4; cz++) for (let cx = b[0] >> 4; cx <= b[3] >> 4; cx++) {
    const rnd = chunkRandom(seed, cx, cz, k.step, k.index), c: Box = [cx * 16, w.land.min, cz * 16, cx * 16 + 15, Infinity, cz * 16 + 15];
    for (const p of pieces) if (p.box[3] >= c[0] && p.box[0] <= c[3] && p.box[5] >= c[2] && p.box[2] <= c[5]) p.place(w, rnd, c);
    yield;
  }
  w.settle();
}
export { Site, type Land };
