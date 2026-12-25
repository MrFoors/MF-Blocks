// Пазл (JigsawPlacement): постройка из частей, которые стыкуются гранями-замками. Наборы частей — файлы игры (template_pool), замки —
// блоки jigsaw внутри шаблонов. Части бывают жёсткие (rigid) и по земле (terrain_matching: каждый столбик опускается на землю).
import type { GameRandom } from '../random.ts';
import { cross, inside, type Piece } from './piece.ts';
import { legacyAt } from './random.ts';
import type { Box, Land, Site } from './site.ts';
import { boxOf, spin, stamp, type Cell, type Stamp, type Template } from './template.ts';

type Pos = [number, number, number];
const ZERO: Pos = [0, 0, 0], bare = (s: string) => s.replace('minecraft:', '');
/** наборы частей и списки обработчиков — как в файлах игры */
export type Pools = Record<string, any>;
export type Jigsaw = { start: string, /** сколько частей в глубину */ depth: number, /** не дальше от середины */ reach: number, /** use_expansion_hack */ hack?: boolean };

/** часть набора: один шаблон или несколько друг на друге */
type One = { t: Template, legacy: boolean, keep?: Stamp['keep'] };
type Element = { list: One[], rigid: boolean };
const NOTHING: Element = { list: [], rigid: true };

/** обработчики блоков (StructureProcessor). ponytail: правила замены (мох, грядки) — с деревней и древним городом */
function processors(v: any, pools: Pools): Stamp['keep'] {
  const l = (typeof v === 'string' ? pools['processor_list/' + bare(v)] : v).processors as any[]; if (!l.length) return undefined;
  const f = l.map(p => { if (bare(p.processor_type) !== 'block_rot' || p.rottable_blocks) throw new Error('обработчик ' + p.processor_type); return Math.fround(p.integrity); });
  return (x, y, z) => f.every(i => legacyAt(0n, x, y, z).float() <= i); // BlockRotProcessor: блок уцелел
}
class Book {
  private pools: Pools; private t: Record<string, Template>; private seen = new Map<string, { list: Element[], next: string, tall: number }>();
  constructor(pools: Pools, t: Record<string, Template>) { this.pools = pools; this.t = t; }
  get(name: string) {
    const n = bare(name); let v = this.seen.get(n); if (v) return v; if (n === 'empty') return { list: [], next: 'empty', tall: 0 };
    const j = this.pools['template_pool/' + n]; if (!j) throw new Error('набор ' + n);
    const one = (e: any): One => ({ t: this.t[bare(e.location)], legacy: bare(e.element_type) === 'legacy_single_pool_element', keep: processors(e.processors, this.pools) });
    const make = (e: any): Element => { const type = bare(e.element_type); if (type === 'empty_pool_element') return NOTHING; if (!/single_pool|list_pool/.test(type)) throw new Error('часть ' + type);
      return { rigid: e.projection === 'rigid', list: type === 'list_pool_element' ? e.elements.map(one) : [one(e)] }; };
    const list = j.elements.flatMap((e: any) => Array<Element>(e.weight).fill(make(e.element)));
    this.seen.set(n, v = { list, next: j.fallback, tall: Math.max(0, ...list.filter((e: Element) => e !== NOTHING).map((e: Element) => Math.max(...e.list.map(o => o.t.size[1])))) }); return v;
  }
}

const shuffle = <T>(l: readonly T[], r: GameRandom) => { const a = [...l]; for (let i = a.length; i > 1; i--) { const k = r.int(i); [a[i - 1], a[k]] = [a[k], a[i - 1]]; } return a; };
const SIDE = ['north', 'east', 'south', 'west'], STEP: Record<string, Pos> = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const OPP: Record<string, string> = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
const turned = (d: string, r: number) => SIDE.includes(d) ? SIDE[(SIDE.indexOf(d) + r) % 4] : d;
type Lock = { p: Pos, front: string, top: string, roll: boolean, name: string, target: string, pool: string, place: number, pick: number };
/** замки части в случайном порядке, важные вперёд (getShuffledJigsawBlocks) */
function locks(e: Element, at: Pos, r: number, rnd: GameRandom): Lock[] {
  const all = e.list[0]?.t.pals[0].filter(c => c.s?.startsWith('minecraft:jigsaw')) ?? [];
  return shuffle(all.map(({ p, s, nbt }: Cell): Lock => { const [front, top] = /orientation=(\w+)/.exec(s!)![1].split('_'), q = spin(p, r, ZERO);
    return { p: [q[0] + at[0], q[1] + at[1], q[2] + at[2]], front: turned(front, r), top: turned(top, r), roll: nbt.joint ? nbt.joint === 'rollable' : !SIDE.includes(front), name: nbt.name ?? 'minecraft:empty', target: nbt.target ?? 'minecraft:empty', pool: nbt.pool ?? 'minecraft:empty', place: Number(nbt.placement_priority ?? 0), pick: Number(nbt.selection_priority ?? 0) }; }), rnd).sort((a, b) => b.pick - a.pick);
}
const bounds = (e: Element, at: Pos, r: number): Box => e.list.map(o => boxOf(o.t, at, r, ZERO)).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])]);
const lift = (b: Box, d: number): Box => [b[0], b[1] + d, b[2], b[3], b[4] + d, b[5]];

export class Part implements Piece {
  box: Box; readonly e: Element; readonly at: Pos; readonly r: number;
  /** пол выше низа коробки на столько (groundLevelDelta) */ readonly floor: number; /** стыки: сосед по x, z и его пол (JigsawJunction) */ readonly joints: Pos[] = [];
  constructor(e: Element, at: Pos, r: number, box: Box, floor = 1) { this.floor = floor; this.e = e; this.at = at; this.r = r; this.box = box; }
  place(w: Site, rnd: GameRandom, c: Box) { w.anchor(this.box[1]); for (const o of this.e.list) stamp(w, o.t, this.at, this.r, ZERO, c, rnd, { air: !o.legacy, still: true, keep: o.keep, sink: !this.e.rigid }); }
}

/** свободное место: коробка без занятых */
type Free = { all: Box, taken: Box[] };
const fits = (f: Free, b: Box) => b[0] >= f.all[0] && b[1] >= f.all[1] && b[2] >= f.all[2] && b[3] <= f.all[3] && b[4] <= f.all[4] && b[5] <= f.all[5] && !f.taken.some(t => cross(t, b));

export const jigsaw = (o: Jigsaw) => (rnd: GameRandom, x: number, z: number, t: Record<string, Template>, _seed: bigint, land: Land | undefined, pools: Pools): Piece[] => {
  const book = new Book(pools, t), top = (x: number, z: number) => land ? Math.max(land.top(x, z) + 1, land.empty) : 64; // первый свободный y (WORLD_SURFACE_WG)
  const r = rnd.int(4), first = book.get(o.start).list, e = first[rnd.int(first.length)]; if (e === NOTHING) return [];
  const flat = bounds(e, [x, 0, z], r), mx = Math.trunc((flat[3] + flat[0]) / 2), mz = Math.trunc((flat[5] + flat[2]) / 2), my = top(mx, mz), dy = my - 1 - flat[1]; // нижний слой — вровень с землёй
  const main = new Part(e, [x, dy, z], r, lift(flat, dy)), out = [main];
  const queue: { p: Part, free: Free, depth: number, place: number }[] = [{ p: main, depth: 0, place: 0, free: { all: [mx - o.reach, Math.max(my - o.reach, land?.empty ?? 0), mz - o.reach, mx + o.reach, my + o.reach, mz + o.reach], taken: [main.box] } }];
  while (queue.length) { // важные замки — вперёд, равные — по очереди (SequencedPriorityIterator)
    let k = 0; queue.forEach((q, i) => { if (q.place > queue[k].place) k = i; }); const { p, free, depth } = queue.splice(k, 1)[0]; let own: Free | null = null;
    for (const s of locks(p.e, p.at, p.r, rnd)) {
      const d = STEP[s.front], to: Pos = [s.p[0] + d[0], s.p[1] + d[1], s.p[2] + d[2]], pool = book.get(s.pool), next = book.get(pool.next);
      const room = inside(p.box, ...to) ? own ??= { all: p.box, taken: [] } : free;
      const list = [...depth !== o.depth ? shuffle(pool.list, rnd) : [], ...shuffle(next.list, rnd)];
      const attach = () => { for (const e of list) { if (e === NOTHING) return;
        for (const r of shuffle([0, 1, 2, 3], rnd)) { const mine = locks(e, ZERO, r, rnd), b0 = bounds(e, ZERO, r);
          // дети части (клетки, палатки) выше неё самой — место под них занимаем сразу
          const grow = o.hack && b0[4] - b0[1] < 16 ? Math.max(0, ...mine.map(l => { const f = STEP[l.front]; if (!inside(b0, l.p[0] + f[0], l.p[1] + f[1], l.p[2] + f[2])) return 0; const q = book.get(l.pool); return Math.max(q.tall, book.get(q.next).tall); })) : 0;
          for (const l of mine) { if (s.front !== OPP[l.front] || !s.roll && s.top !== l.top || s.target !== l.name) continue;
            const raw: Pos = [to[0] - l.p[0], to[1] - l.p[1], to[2] - l.p[2]], b = bounds(e, raw, r);
            const step = s.p[1] - p.box[1] - l.p[1] + d[1], y = p.e.rigid && e.rigid ? p.box[1] + step : top(s.p[0], s.p[2]) - l.p[1], up = y - b[1], box = lift(b, up); if (grow) box[4] = Math.max(box[4], box[1] + Math.max(grow + 1, box[4] - box[1]));
            if (!fits(room, box)) continue;
            room.taken.push(box); const q = new Part(e, [raw[0], raw[1] + up, raw[2]], r, box, e.rigid ? p.floor - step : 1); out.push(q);
            const joint = p.e.rigid ? s.p[1] : e.rigid ? y + l.p[1] : top(s.p[0], s.p[2]) + Math.trunc(step / 2); p.joints.push([to[0], joint - (s.p[1] - p.box[1]) + p.floor, to[2]]); q.joints.push([s.p[0], joint - l.p[1] + q.floor, s.p[2]]);
            if (depth + 1 <= o.depth) queue.push({ p: q, free: room, depth: depth + 1, place: s.place }); return;
          } } } };
      attach();
    }
  }
  return out;
};
