// Постройка → клетки каждого чанка. Ставится на чистую толщу: без руд и озёр соседей, поэтому выходит одинаковой, с какой стороны ни подойди.
// Небольшая — вся разом: высоту ей даёт первый чанк, остальные её помнят. Город Края — тоже вся: его лестницы на стыке чанков смотрят друг на друга. Шахта и крепости — по чанкам: чанки у них независимы, и сразу всё не нужно.
// Собранное пазлом (аванпост, деревня) ставится прямо в украшаемый чанк (Ground): там же растут его деревья и стога
import { KINDS, Site, place, type Land } from '../structure/list.ts';
import type { Box, Data, Mob } from '../structure/site.ts';
import type { Chunk, Region } from './chunk.ts';
import { DIMS } from './dims.ts';
import { SITES, timed } from '../tally.ts';
import type { Feature } from './features.ts';
import type { Places, Start } from './places.ts';

export type Built = { /** чья это часть: чанк начала и коробки частей, как встали */ kind: string, at: [number, number], boxes: Box[], step: number, index: number, cells: [x: number, y: number, z: number, s: string | null][], data: [string, Data][], mobs: Mob[] };
type Get = (cx: number, cz: number) => Promise<Chunk>;
const ckey = (x: number, z: number) => (x >> 4) + ',' + (z >> 4);

/** чистая толща вокруг: загруженные чанки; others — соседние чанки той же постройки */
export function landOf(p: Places, chunks: Map<string, Chunk>, others?: Map<string, Site>): Land {
  const at = (x: number, z: number) => { const c = chunks.get(ckey(x, z)); if (!c) throw new Error(`постройка смотрит за край: ${x}, ${z}`); return c; };
  return { ...p.world, top: (x, z) => at(x, z).top('WORLD_SURFACE_WG', x, z) - 1, at: (x, y, z) => (others?.get(ckey(x, z)) ?? at(x, z)).get(x, y, z), cold: (x, y, z) => p.cold(at(x, z).biome(x, y, z), x, y, z) };
}
export async function around(get: Get, x0: number, z0: number, x1: number, z1: number) { const l: Promise<Chunk>[] = []; for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) l.push(get(x, z)); return new Map((await Promise.all(l)).map(c => [c.cx + ',' + c.cz, c])); }

const big = (s: Start) => s.kind === 'stronghold' || s.kind === 'fortress' || s.kind.startsWith('mineshaft');
/** чанк большой постройки до подгонки под соседей. ponytail: коридор с пауками на стыке чанков изредка получит два рассадника — в игре он запомнил бы первый */
async function shaft(p: Places, s: Start, cx: number, cz: number, get: Get, seed: bigint, others?: Map<string, Site>) { const r = s.bury || s.kind === 'fortress' ? 1 : 0, w0 = await around(get, cx - r, cz - r, cx + r, cz + r); return timed(SITES, () => { const w = new Site(landOf(p, w0, others)); for (const _ of place(s.kind, seed, s.again(), w, [cx, cz])); return w; }); }

/** постройка s в чанке cx, cz; small — где помнить целую */
export async function built(p: Places, s: Start, cx: number, cz: number, get: Get, seed: bigint, whole: (make: () => Promise<Map<string, Built>>) => Promise<Map<string, Built>>): Promise<Built | undefined> {
  if (!big(s)) return (await whole(async () => { const [x0, , z0, x1, , z1] = s.box, w0 = await around(get, (x0 >> 4) - 1, (z0 >> 4) - 1, (x1 >> 4) + 1, (z1 >> 4) + 1); return timed(SITES, () => { const w = new Site(landOf(p, w0)), q = s.again(); for (const _ of place(s.kind, seed, q, w)); return split(s, w, q.map(p => p.box)); }); })).get(cx + ',' + cz);
  const near = new Map<string, Site>(), w = await shaft(p, s, cx, cz, get, seed, near), ask = new Set<string>(); for (const [x, , z] of w.marks) for (const [a, b] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) if (ckey(a, b) !== cx + ',' + cz) ask.add(ckey(a, b));
  for (const k of ask) { const [a, b] = k.split(',').map(Number); near.set(k, await shaft(p, s, a, b, get, seed)); } return timed(SITES, () => { w.settle(); return split(s, w).get(cx + ',' + cz); });
}
/** разложить поставленное по чанкам */
export function split(s: Start, w: Site, boxes = [s.box]) {
  const { step, index } = KINDS[s.kind], m = new Map<string, Built>(), of = (x: number, z: number) => { const k = ckey(x, z); let b = m.get(k); if (!b) m.set(k, b = { kind: s.kind, at: [s.cx, s.cz], boxes, step, index, cells: [], data: [], mobs: [] }); return b; };
  for (const [k, v] of w.cells) { const a = k.indexOf(','), b = k.indexOf(',', a + 1), x = +k.slice(0, a), y = +k.slice(a + 1, b), z = +k.slice(b + 1); of(x, z).cells.push([x, y, z, v ?? (w.cave.has(k) ? 'minecraft:cave_air' : null)]); }
  for (const [k, d] of w.data) { const [x, , z] = k.split(',').map(Number); of(x, z).data.push([k, d]); }
  for (const o of w.mobs) of(Math.floor(o.x), Math.floor(o.z)).mobs.push(o); return m;
}
/** участок постройки — сам мир вокруг чанка: ставит сразу в него и видит всё, что уже выросло */
export class Ground extends Site {
  private r: Region;
  constructor(r: Region, extra: Map<string, Feature>) {
    super({ min: r.min + 1, empty: r.min, sea: DIMS[r.dark ? 'the_nether' : 'overworld'].sea, top: (x, z) => r.top('WORLD_SURFACE_WG', x, z) - 1, at: (x, y, z) => r.get(x, y, z) }); this.r = r;
    this.grow = (n, rnd, x, y, z) => { extra.get(n)!.place(r, rnd, x, y, z); };
  }
  override get(x: number, y: number, z: number) { return this.r.get(x, y, z); }
  override set(x: number, y: number, z: number, s: string | null) { if (y >= this.land.min) { this.r.set(x, y, z, s); this.data.delete(x + ',' + y + ',' + z); } }
}
/** часть пазла s в чанке области r. Возвращает участок: данные блоков и жильцы — в нём */
export function lay(s: Start, r: Region, extra: Map<string, Feature>) { const w = new Ground(r, extra); for (const _ of place(s.kind, r.seed, s.pieces, w, [r.cx, r.cz])); return w; }
