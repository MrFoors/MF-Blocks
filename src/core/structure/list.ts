// Структуры игры, которые умеем строить (docs/structures.md). Новая: файл постройки, строчка здесь, сцены в tests/structures.
import type { Piece } from './piece.ts';
import type { GameRandom } from '../random.ts';
import { Site, type Box, type Land } from './site.ts';
import { chunkRandom, regionRandom, startRandom } from './random.ts';
import { SwampHut } from './swampHut.ts';
import { igloo } from './igloo.ts';
import { BEACHED, SHIPS, SHIP_LOOT, ship } from './shipwreck.ts';
import { BuriedTreasure } from './buriedTreasure.ts';
import { JungleTemple } from './jungleTemple.ts';
import { DesertPyramid, finishPyramid } from './desertPyramid.ts';
import { mineshaft } from './mineshaft.ts';
import { stronghold } from './stronghold.ts';
import { fortress } from './netherFortress.ts';
import { MANSION, footing, mansion } from './mansion.ts';
import { monument } from './monument.ts';
import { FOSSILS, fossil } from './netherFossil.ts';
import { COLD_FILES, RUIN_LOOT, WARM_FILES, oceanRuin } from './oceanRuin.ts';
import { PORTALS, PORTAL_FILES, portal } from './ruinedPortal.ts';
import { CITY, CITY_LOOT, endCity } from './endCity.ts';
import { jigsaw, type Pools } from './jigsaw.ts';
import { lootTable } from './chest.ts';
import { template, type Template } from './template.ts';
import { readNBT } from '../../formats/nbt.ts';
import { SITES, timed } from '../tally.ts';

/** на него ссылается набор стен древнего города, а файла в игре нет: она берёт пустой */ const GONE = 'ancient_city/walls/intact_horizontal_wall_stairs_5', EMPTY: Template = { size: [0, 0, 0], pals: [[]], mobs: [] };
/** файлы игры для постройки: читает хозяин (сайт — по сети и с устройства, тест — скачивает) */
export type Files = { templates: Record<string, Template>, loot: Record<string, any>, pools: Pools };
export const NONE: Files = { templates: {}, loot: {}, pools: {} };
/** шаблон из файла игры: сжатый или нет */
export async function readTemplate(get: (path: string) => Promise<any>, name: string): Promise<Template> { const b = await get(`structure/${name}.nbt`), raw = new Uint8Array(b)[0] === 0x1f ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; return timed(SITES, () => template(readNBT(raw))); }
/** собрать файлы постройки; get — прочитать файл данных игры по пути (json — байтами или уже разобранный); loot — нужны ли таблицы добычи */
export async function gather(kind: string, get: (path: string) => Promise<any>, loot_ = true, /** только главная часть пазла */ first = false): Promise<Files> {
  const k = KINDS[kind], json = async (p: string) => { const b = await get(p); return b instanceof ArrayBuffer || ArrayBuffer.isView(b) ? JSON.parse(new TextDecoder().decode(b)) : b; };
  const all = <T>(l: string[] | undefined, f: (n: string) => Promise<T>) => Promise.all((l ?? []).map(async n => [n, await f(n)] as const)).then(e => Object.fromEntries(e) as Record<string, T>);
  if (k.crawl) { // деревня: больше сотни шаблонов, список — по замкам внутри них
    const out: Files = { templates: {}, loot: {}, pools: {} }, wait: Promise<void>[] = [], seen = new Set<string>(), bare = (s: string) => s.replace('minecraft:', ''), once = (key: string, f: () => Promise<void>) => { if (!seen.has(key)) { seen.add(key); wait.push(f()); } };
    const one = (e: any): void => { e.elements?.forEach(one); if (typeof e.processors === 'string') { const p = 'processor_list/' + bare(e.processors); once(p, async () => { out.pools[p] = await json(`worldgen/${p}.json`); }); }
      if (e.location) { const n = bare(e.location); once(n, async () => { const t = out.templates[n] = n === GONE ? EMPTY : await readTemplate(get, n); if (!first) for (const c of t.pals[0]) if (c.s?.startsWith('minecraft:jigsaw')) pool(bare(c.nbt.pool)); }); } };
    const via: Record<string, string[]> = {}, pool = (n: string) => { const p = 'template_pool/' + n; if (via[n]) via[n].forEach(pool); else if (n !== 'empty') once(p, async () => { const j = out.pools[p] = await json(`worldgen/${p}.json`); for (const e of j.elements) one(e.element); if (!first) pool(bare(j.fallback)); }); };
    if (k.alias && !first) { const real = (l: any[]): void => l.forEach(b => b.groups ? b.groups.forEach((g: any) => real(g.data)) : (via[bare(b.alias)] ??= []).push(...(b.targets?.map((t: any) => t.data) ?? [b.target]).map(bare)));
      real((out.pools[k.alias] = await json(`worldgen/${k.alias}.json`)).pool_aliases); }
    pool(k.crawl); while (wait.length) await wait.pop(); if (loot_) out.loot = await all(k.loot, n => lootTable(json, n)); return out;
  }
  const [templates, loot, pools] = await Promise.all([all(k.templates, async n => await readTemplate(get, n)), all(loot_ ? k.loot : [], n => lootTable(json, n)), all(k.pools, n => json(`worldgen/${n}.json`))]);
  return { templates, loot, pools };
}

type Build = (rnd: GameRandom, x: number, z: number, t: Record<string, Template>, seed: bigint, land: Land | undefined, pools: Pools, first?: boolean) => Piece[];
export type Kind = {
  /** шаг генерации и место в очереди шага (data/game/…/structures/_order.json) — от них случайное чанка */
  step: number, index: number,
  /** собрать части: случайное, угол чанка, шаблоны, число мира, земля (нет — высота ещё не нужна), наборы частей пазла */
  build: Build & { /** пазл: то же по шагам */ steps?: (...a: Parameters<Build>) => Generator<void, Piece[]> },
  /** файлы игры, без которых не собрать: шаблоны и таблицы добычи */
  templates?: string[], loot?: string[], /** наборы частей и обработчики пазла */ pools?: string[], /** или с какого набора начать: остальное найдётся по замкам. Ставит такую только создание мира */ crawl?: string, /** файл постройки, где у наборов есть псевдонимы */ alias?: string,
  /** часть на поверхности: её середина — куда нажали, под ней ровняем землю */
  main: (p: Piece[]) => Piece,
  /** какой y у верхнего блока земли, когда постройка встала (для подравнивания); нет — игра землю под постройкой не трогает */
  ground?: (p: Piece[]) => number,
  /** когда чанк поставлен (Structure.afterPlace) */
  after?: (w: Site, p: Piece[], chunk: Box) => void,
  /** зона: по коробкам частей или вся целиком (spawn_overrides) */
  zone?: 'piece' | 'full', /** на сколько зона шире постройки: у подогнанных к земле (terrain_adaptation) — 12 */ wide?: number,
};
/** заброшенные лагеря: в каждом биоме свой */
const CAMPS = ['bamboo_jungle', 'birch_forest', 'cherry_grove', 'dappled_forest', 'flower_forest', 'forest', 'meadow', 'old_growth_birch_forest', 'old_growth_pine_taiga', 'old_growth_spruce_taiga', 'pale_garden', 'savanna', 'snowy_taiga', 'sparse_jungle', 'swamp', 'taiga', 'windswept_forest', 'wooded_badlands'];
export const KINDS: Record<string, Kind> = {
  swamp_hut: { step: 4, index: 38, build: (r, x, z) => [new SwampHut(r, x, z)], main: p => p[0], ground: p => p[0].box[1] - 1, zone: 'piece' },
  // купол стоит на блок в земле; подвал — без зоны: в игре у иглу своих мобов нет
  igloo: { step: 4, index: 21, templates: ['igloo/top', 'igloo/middle', 'igloo/bottom'], loot: ['chests/igloo_chest'], build: igloo, main: p => p[p.length - 1], ground: p => p[p.length - 1].box[1] + 1 },
  shipwreck: { step: 4, index: 35, templates: SHIPS, loot: SHIP_LOOT, build: ship(false), main: p => p[0] },
  shipwreck_beached: { step: 4, index: 36, templates: BEACHED, loot: SHIP_LOOT, build: ship(true), main: p => p[0] },
  pillager_outpost: { step: 4, index: 27, templates: ['base_plate', 'feature_plate', 'watchtower', 'watchtower_overgrown', 'feature_cage1', 'feature_cage2', 'feature_cage_with_allays', 'feature_logs', 'feature_tent1', 'feature_tent2', 'feature_targets'].map(n => 'pillager_outpost/' + n),
    pools: [...['base_plates', 'feature_plates', 'towers', 'features'].map(n => 'template_pool/pillager_outpost/' + n), 'processor_list/outpost_rot'], loot: ['chests/pillager_outpost'],
    build: jigsaw({ start: 'pillager_outpost/base_plates', depth: 7, reach: 80, hack: true }), main: p => p[0], ground: p => p[0].box[1], zone: 'full', wide: 12 },
  ...Object.fromEntries(['desert', 'plains', 'savanna', 'snowy', 'taiga'].map((n, i): [string, Kind] => [`village_${n}`, { step: 4, index: 39 + i, crawl: `village/${n}/town_centers`, build: jigsaw({ start: `village/${n}/town_centers`, depth: 6, reach: 80, hack: true }), main: p => p[0] }])),
  ...Object.fromEntries(CAMPS.map((n, i): [string, Kind] => [`abandoned_camp_${n}`, { step: 4, index: i, crawl: `abandoned_camp/tent/${n}`, loot: ['chests/abandoned_camp_common_chest', 'chests/abandoned_camp_secret_chest', 'barrels/abandoned_camp_barrel'], build: jigsaw({ start: `abandoned_camp/tent/${n}`, depth: 2, reach: 80, hack: true }), main: p => p[0] }])),
  ocean_ruin_cold: { step: 4, index: 25, templates: COLD_FILES, loot: RUIN_LOOT(false), build: oceanRuin(false), main: p => p[0] },
  ocean_ruin_warm: { step: 4, index: 26, templates: WARM_FILES, loot: RUIN_LOOT(true), build: oceanRuin(true), main: p => p[0] },
  ...Object.fromEntries(Object.keys(PORTALS).map((k, i): [string, Kind] => [k, { step: 4, index: 28 + i, templates: PORTAL_FILES, loot: ['chests/ruined_portal'], build: portal(k), main: p => p[0] }])),
  // стоит в песке, а не на земле: ровнять нечего
  buried_treasure: { step: 3, index: 0, loot: ['chests/buried_treasure'], build: (_, x, z) => [new BuriedTreasure(x, z)], main: p => p[0] },
  jungle_pyramid: { step: 4, index: 22, loot: ['chests/jungle_temple', 'chests/jungle_temple_dispenser'], build: (r, x, z) => [new JungleTemple(r, x, z)], main: p => p[0], ground: p => p[0].box[1] - 1 },
  desert_pyramid: { step: 4, index: 19, loot: ['chests/desert_pyramid', 'archaeology/desert_pyramid'], build: (r, x, z) => [new DesertPyramid(r, x, z)], after: finishPyramid, main: p => p[0], ground: p => (p[0] as DesertPyramid).floor - 1 },
  mineshaft: { step: 3, index: 1, loot: ['chests/abandoned_mineshaft'], build: mineshaft(false), main: p => p[0], zone: 'full' },
  mineshaft_mesa: { step: 3, index: 2, loot: ['chests/abandoned_mineshaft'], build: mineshaft(true), main: p => p[0], zone: 'full' },
  stronghold: { step: 4, index: 37, loot: ['corridor', 'crossing', 'library'].map(n => 'chests/stronghold_' + n), build: stronghold, main: p => p[0] },
  // нижний этаж — на уровне земли у входа, где ниже — досыпан булыжник
  mansion: { step: 4, index: 23, templates: MANSION, loot: ['chests/woodland_mansion'], build: mansion, main: p => p[0], after: footing },
  // высота — всегда 39: низ на дне глубокого океана, верх под водой
  monument: { step: 4, index: 24, build: monument, main: p => p[0], zone: 'full' },
  // земля вокруг на 12 блоков — тоже его: в нём никто не появляется
  ancient_city: { step: 7, index: 0, crawl: 'ancient_city/city_center', loot: ['chests/ancient_city', 'chests/ancient_city_ice_box'], build: jigsaw({ start: 'ancient_city/city_center', depth: 7, reach: 116, anchor: { y: -27, name: 'minecraft:city_anchor' } }), main: p => p[0], zone: 'full', wide: 12 },
  trial_chambers: { step: 3, index: 4, crawl: 'trial_chambers/chamber/end', alias: 'structure/trial_chambers', loot: [...['corridor', 'entrance', 'intersection', 'intersection_barrel', 'reward', 'supply'].map(n => 'chests/trial_chambers/' + n), 'dispensers/trial_chambers/chamber', 'dispensers/trial_chambers/corridor', 'pots/trial_chambers/corridor'],
    build: jigsaw({ start: 'trial_chambers/chamber/end', depth: 20, reach: 116, deep: [-40, -20], pad: 10, dry: true, alias: 'structure/trial_chambers' }), main: p => p[0], zone: 'piece' },
  trail_ruins: { step: 3, index: 3, crawl: 'trail_ruins/tower', loot: ['archaeology/trail_ruins_common', 'archaeology/trail_ruins_rare'], build: jigsaw({ start: 'trail_ruins/tower', depth: 7, reach: 80, drop: -15 }), main: p => p[0] },
  // мосты на опорах: до моря лавы или до земли, сколько бы ни было
  fortress: { step: 7, index: 1, loot: ['chests/nether_bridge'], build: fortress, main: p => p[0], zone: 'piece' },
  // жилой, конюшня хоглинов, сокровищница или мост — какой выпадет
  bastion_remnant: { step: 4, index: 18, crawl: 'bastion/starts', loot: ['bridge', 'hoglin_stable', 'other', 'treasure'].map(n => 'chests/bastion_' + n), build: jigsaw({ start: 'bastion/starts', depth: 6, reach: 80, nether: 33 }), main: p => p[0] },
  // башни, мосты, иногда корабль; главная часть — первый дом
  end_city: { step: 4, index: 20, templates: CITY, loot: CITY_LOOT, build: endCity, main: p => p[0], ground: p => p[0].box[1] },
  nether_fossil: { step: 7, index: 2, templates: FOSSILS, build: fossil, main: p => p[0], ground: p => p[0].box[1] },
};

/** место проверяют по собранной постройке, а не по середине чанка: шахта, порталы, аванпост, деревни, лагеря, руины троп, древний город, камеры испытаний, особняк, постройки Незера */
export const BEHIND = new Set(Object.keys(KINDS).filter(k => /^(mineshaft|ruined_portal|pillager_outpost|village|abandoned_camp|trail_ruins|ancient_city|trial_chambers|mansion|bastion_remnant|fortress|nether_fossil)/.test(k)));
export const hull = (p: Piece[]): Box => p.reduce<Box>((a, { box: b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])], [1 / 0, 1 / 0, 1 / 0, -1 / 0, -1 / 0, -1 / 0]);

/** Structure.generate: части для чанка (cx, cz) при числе мира seed */
/** то же, но больше 6 мс подряд поток не держит: между шагами — rest */
export async function assembleSlow(rest: () => Promise<void>, kind: string, seed: bigint, cx: number, cz: number, f = NONE, land?: Land): Promise<Piece[]> {
  const { steps } = KINDS[kind].build; if (!steps) return assemble(kind, seed, cx, cz, f, land); const g = steps(startRandom(seed, cx, cz), cx * 16, cz * 16, f.templates, seed, land, f.pools);
  for (let t = performance.now(); ;) { const s = g.next(); if (s.done) return s.value; if (performance.now() - t > 6) { await rest(); t = performance.now(); } }
}
export const assemble = (kind: string, seed: bigint, cx: number, cz: number, f = NONE, land?: Land, first?: boolean) => KINDS[kind].build(startRandom(seed, cx, cz), cx * 16, cz * 16, f.templates, seed, land, f.pools, first);

/** постановка по чанкам (StructureStart.placeInChunk): сначала x, потом z; у каждого чанка своё случайное. Шаг — один чанк: между
 *  шагами можно отдать кадр картинке, большая постройка не подвесит телефон */
export function* place(kind: string, seed: bigint, pieces: Piece[], w: Site, /** только этот чанк; под соседей подгоняет вызывающий */ only?: [number, number]): Generator<void> {
  const k = KINDS[kind], b = hull(pieces); w.seed = seed; w.base = pieces[0]?.box[1] ?? 0;
  for (let cz = b[2] >> 4; cz <= b[5] >> 4; cz++) for (let cx = b[0] >> 4; cx <= b[3] >> 4; cx++) {
    if (only && (cx !== only[0] || cz !== only[1])) continue;
    const rnd = chunkRandom(seed, cx, cz, k.step, k.index), c: Box = [cx * 16, w.land.min, cz * 16, cx * 16 + 15, Infinity, cz * 16 + 15]; w.region = regionRandom(seed, cx, cz);
    for (const p of pieces) if (p.box[3] >= c[0] && p.box[0] <= c[3] && p.box[5] >= c[2] && p.box[2] <= c[5]) p.place(w, rnd, c);
    k.after?.(w, pieces, c); yield;
  }
  if (!only) w.settle();
}
export { Site, type Land };
