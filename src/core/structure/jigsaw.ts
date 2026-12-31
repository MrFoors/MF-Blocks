// Пазл (JigsawPlacement): постройка из частей, которые стыкуются гранями-замками. Наборы частей — файлы игры (template_pool), замки —
// блоки jigsaw внутри шаблонов. Части бывают жёсткие (rigid) и по земле (terrain_matching: каждый столбик опускается на землю).
import { GameRandom } from '../random.ts';
import { cross, inside, type Piece } from './piece.ts';
import { legacyAt } from './random.ts';
import { state, type Box, type Land, type Mob, type Site } from './site.ts';
import * as B from '../world/blocks.ts';
import { boxOf, spin, stamp, type Cell, type Hide, type Stamp, type Template } from './template.ts';

type Pos = [number, number, number];
const ZERO: Pos = [0, 0, 0], bare = (s: string) => s.replace('minecraft:', '');
/** наборы частей и списки обработчиков — как в файлах игры */
export type Pools = Record<string, any>;
export type Jigsaw = { start: string, /** сколько частей в глубину */ depth: number, /** не дальше от середины */ reach: number, /** use_expansion_hack */ hack?: boolean, /** насколько ниже поверхности первая часть (start_height) */ drop?: number, /** не от поверхности, а ровно на этой высоте: там встаёт замок с этим именем */ anchor?: { y: number, name: string }, /** или на случайной высоте: от и до */ deep?: [number, number], /** в Незере: ровно на этой высоте, в редакторе — на блок выше земли, как там над морем лавы */ nether?: number, /** не ближе к дну мира (dimension_padding) */ pad?: number, /** в воде блоки воду не набирают (ignore_waterlogging) */ dry?: boolean, /** постройка, в чьём файле наборы-псевдонимы: какой за ними стоит, решается один раз на постройку (pool_aliases) */ alias?: string };

/** часть набора: один шаблон или несколько друг на друге */
type One = { t: Template, legacy: boolean, rot: Rot, dry?: boolean };
type Element = { list: One[], rigid: boolean, /** не шаблон, а украшение: дерево, стог */ grow?: string };
const NOTHING: Element = { list: [], rigid: true };

/** правило замены (ProcessorRule): какой блок, что сейчас в мире на его месте → во что */
const rule = (r: any) => {
  const kind = (o: any) => bare(o.predicate_type), i = r.input_predicate, l = r.location_predicate, name = (s: string | null | undefined) => s?.replace(/\[.*/, '') ?? 'minecraft:air', st = (o: any) => typeof o === 'string' ? state(o) : state(o.Name ?? o.id, o.Properties ?? o.properties), chance = Math.fround(i.probability ?? 1);
  const far = r.position_predicate, whole = kind(i) === 'blockstate_match' ? st(i.block_state) : '', tag = kind(i) === 'tag_match' ? TAGS[bare(i.tag)] : null; if (kind(i) === 'tag_match' && !tag) throw new Error('тег ' + i.tag); if (far && (bare(far.predicate_type) !== 'axis_aligned_linear_pos' || far.axis && far.axis !== 'y') || r.block_entity_modifier || !/^(always_true|block_match)$/.test(kind(l))) throw new Error('правило ' + JSON.stringify(r));
  const mine: Record<string, (s: string, g: GameRandom) => boolean> = { always_true: () => true, block_match: s => name(s) === i.block, random_block_match: (s, g) => name(s) === i.block && g.float() < chance, blockstate_match: s => state(B.parse(s).name, B.parse(s).props) === whole, tag_match: s => tag!.test(name(s)) }, fits = mine[kind(i)]; if (!fits) throw new Error('правило ' + kind(i));
  const out = st(r.output_state), to = out.startsWith('minecraft:air') ? null : out; const lo = far?.min_chance ?? 0, hi = far?.max_chance ?? 0, a = far?.min_dist ?? 0, b = far?.max_dist ?? 0, near = (dy: number, g: GameRandom) => { const k = Math.fround((Math.abs(dy) - a) / (b - a)); return g.float() <= Math.fround(Math.fround(lo) + Math.fround(Math.max(0, Math.min(1, k)) * Math.fround(Math.fround(hi) - Math.fround(lo)))); }; // чем выше от первой части, тем чаще дыры (AxisAlignedLinearPosTest)
  return { ok: (s: string, was: string | undefined, g: GameRandom, dy: number) => fits(s, g) && (kind(l) === 'always_true' || name(was) === l.block) && (!far || near(dy, g)), to };
};
/** теги, которые встречаются в правилах */
const TAGS: Record<string, RegExp> = { doors: /_door$/ };
/** ancient_city_replaceable: что в древнем городе крошится */ const WORN = /^minecraft:(deepslate(_bricks|_tiles|_brick_slab|_tile_slab|_brick_stairs|_tile_wall|_brick_wall)?|cobbled_deepslate|cracked_deepslate_(bricks|tiles)|gray_wool)(\[|$)/;
/** features_cannot_replace: что уже стоит в мире и не заменяется */ const KEPT = /^minecraft:(bedrock|spawner|chest|end_portal_frame|reinforced_deepslate|trial_spawner|vault)\b/;
type Rot = { keep?: Stamp['keep'], turn?: (w: Site, s: string | null, x: number, y: number, z: number) => string | null | undefined, /** находки в гравии: какой блок, таблица, сколько */ hide?: Omit<Hide, 'seed'>[] };
/** обработчики блоков (StructureProcessor): порча и правила замены — мох, заросшие дороги, грядки */
function processors(v: any, pools: Pools): Rot {
  const l = (typeof v === 'string' ? pools['processor_list/' + bare(v)] : v).processors as any[], is = (k: string) => l.filter(p => bare(p.processor_type) === k), rot = is('block_rot').map(p => ({ whole: Math.fround(p.integrity), of: p.rottable_blocks })), kept = is('protected_blocks'), sets = is('rule').map(p => p.rules.map(rule) as ReturnType<typeof rule>[]);
  const hide = is('capped').map(p => { const [r, more] = p.delegate.rules ?? [], loot = r?.block_entity_modifier; if (more || bare(loot?.type ?? '') !== 'append_loot' || r.input_predicate.tag !== 'minecraft:trail_ruins_replaceable') throw new Error('находки ' + JSON.stringify(p).slice(0, 80)); return { from: 'minecraft:gravel', to: r.output_state, table: bare(loot.loot_table), limit: p.limit }; }); // в теге — один гравий
  if (rot.length + sets.length + hide.length + kept.length !== l.length || rot.some(p => p.of && p.of !== '#minecraft:ancient_city_replaceable') || kept.some(p => p.value !== '#minecraft:features_cannot_replace')) throw new Error('обработчик ' + JSON.stringify(l).slice(0, 80));
  return { ...rot.length && { keep: (x, y, z, s) => rot.every(p => p.of && !WORN.test(s ?? '') || legacyAt(0n, x, y, z).float() <= p.whole) } as Rot, // BlockRotProcessor: блок уцелел
    ...(sets.length || kept.length) && { turn: (w, s, x, y, z) => { if (kept.length && KEPT.test(w.get(x, y, z) ?? '')) return undefined; for (const set of sets) { if (!s) break; const g = legacyAt(0n, x, w.ry(y), z), r = set.find(q => q.ok(s!, w.get(x, y, z), g, y - w.base)); if (r) s = r.to; } return s; } } as Rot, ...hide.length && { hide } };
}
class Book {
  private pools: Pools; private t: Record<string, Template>; private seen = new Map<string, { list: Element[], next: string, tall: number }>();
  private dry?: boolean; constructor(pools: Pools, t: Record<string, Template>, dry?: boolean) { this.pools = pools; this.t = t; this.dry = dry; }
  get(name: string) {
    const n = bare(name); let v = this.seen.get(n); if (v) return v; if (n === 'empty') return { list: [], next: 'empty', tall: 0 };
    const j = this.pools['template_pool/' + n]; if (!j) throw new Error('набор ' + n);
    const one = (e: any): One => ({ t: this.t[bare(e.location)], legacy: bare(e.element_type) === 'legacy_single_pool_element', rot: processors(e.processors, this.pools), dry: this.dry });
    const make = (e: any): Element => { const type = bare(e.element_type); if (type === 'empty_pool_element') return NOTHING; if (type === 'feature_pool_element') return { list: [], rigid: e.projection === 'rigid', grow: bare(e.feature) }; if (!/single_pool|list_pool/.test(type)) throw new Error('часть ' + type);
      return { rigid: e.projection === 'rigid', list: type === 'list_pool_element' ? e.elements.map(one) : [one(e)] }; };
    const list = j.elements.flatMap((e: any) => Array<Element>(e.weight).fill(make(e.element)));
    this.seen.set(n, v = { list, next: j.fallback, tall: Math.max(0, ...list.filter((e: Element) => e !== NOTHING).map((e: Element) => Math.max(1, ...e.list.map(o => o.t.size[1])))) }); return v;
  }
}

/** разобранные наборы — по шаблонам постройки: файлы те же, а деревень и лагерей вокруг много */ const BOOKS = new WeakMap<object, Book>();
const shuffle = <T>(l: readonly T[], r: GameRandom) => { const a = [...l]; for (let i = a.length; i > 1; i--) { const k = r.int(i); [a[i - 1], a[k]] = [a[k], a[i - 1]]; } return a; };
const SIDE = ['north', 'east', 'south', 'west'], STEP: Record<string, Pos> = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const OPP: Record<string, string> = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
const turned = (d: string, r: number) => SIDE.includes(d) ? SIDE[(SIDE.indexOf(d) + r) % 4] : d;
type Lock = { p: Pos, front: string, top: string, roll: boolean, /** нет — подходит к любому */ name: string | null, target: string, pool: string, place: number, pick: number };
/** замки шаблона, повёрнутого на r, от его угла: в нём тысячи клеток, а спрашивают их при каждой примерке */ const HOOKS = new WeakMap<Template, Lock[][]>();
/** клетки-замки шаблона: они с данными, а такие лежат в конце (template) — тысячи прочих не смотрим */
const hooks = (t: Template) => { const l = t.pals[0]; let i = l.length; while (i && l[i - 1].nbt) i--; return l.slice(i).filter(c => c.s?.startsWith('minecraft:jigsaw')); };
/** замки части в случайном порядке, важные вперёд (getShuffledJigsawBlocks) */
function locks(e: Element, at: Pos, r: number, rnd: GameRandom): Lock[] {
  const all = lying(e, r), l = shuffle(all, rnd); if (all.some(a => a.pick !== all[0].pick)) l.sort((a, b) => b.pick - a.pick); return at === ZERO ? l : l.map(l => ({ ...l, p: [l.p[0] + at[0], l.p[1] + at[1], l.p[2] + at[2]] }));
}
const GROWN: Lock[] = [{ p: ZERO, front: 'down', top: 'south', roll: true, name: null, target: 'minecraft:empty', pool: 'minecraft:empty', place: 0, pick: 0 }], NONE: Lock[] = [];
/** замки части, повёрнутой на r, — по порядку клеток, общий список: не менять */
function lying(e: Element, r: number): Lock[] {
  if (e.grow) return GROWN; const t = e.list[0]?.t; if (!t) return NONE; let turns = HOOKS.get(t); if (!turns) HOOKS.set(t, turns = []);
  return turns[r] ??= hooks(t).map(({ p, s, nbt }: Cell): Lock => { const [front, top] = /orientation=(\w+)/.exec(s!)![1].split('_');
    return { p: spin(p, r, ZERO), front: turned(front, r), top: turned(top, r), roll: nbt.joint ? nbt.joint === 'rollable' : !SIDE.includes(front), name: nbt.name ?? 'minecraft:empty', target: nbt.target ?? 'minecraft:empty', pool: nbt.pool ?? 'minecraft:empty', place: Number(nbt.placement_priority ?? 0), pick: Number(nbt.selection_priority ?? 0) }; });
}
/** те же броски, что у shuffle, без самого списка: порядок не нужен, а случайное должно уйти дальше так же */
const burn = (n: number, r: GameRandom) => { for (let i = n; i > 1; i--) r.int(i); };
const bounds = (e: Element, at: Pos, r: number): Box => e.grow ? [...at, ...at] : e.list.map(o => boxOf(o.t, at, r, ZERO)).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])]);
const lift = (b: Box, d: number): Box => [b[0], b[1] + d, b[2], b[3], b[4] + d, b[5]];

/** жилец из шаблона: у жителя — одежда, профессия, возраст; скоту вид и окрас выбирает игра */
const dweller = (id: string, n: any): Partial<Mob> => { const d = n.VillagerData; return { ...d ? { vil: { type: bare(d.type), job: bare(d.profession), rank: Number(d.level ?? 1), xp: 0 } } : id === 'armor_stand' ? {} : id === 'cushion' ? { skin: n.color } : { wild: true }, ...Number(n.Age ?? 0) && { age: Number(n.Age) }, ...n.equipment?.head && { worn: [null, null, null, { id: n.equipment.head.id, count: 1 }] } }; };

export class Part implements Piece {
  box: Box; readonly e: Element; readonly at: Pos; readonly r: number;
  /** пол выше низа коробки на столько (groundLevelDelta) */ readonly floor: number; /** стыки: сосед по x, z и его пол (JigsawJunction) */ readonly joints: Pos[] = [];
  /** высота, на которой игра смотрит биом постройки, — у первой части */ heart?: number;
  constructor(e: Element, at: Pos, r: number, box: Box, floor = 1) { this.floor = floor; this.e = e; this.at = at; this.r = r; this.box = box; }
  place(w: Site, rnd: GameRandom, c: Box) {
    if (this.e.grow) { w.grow?.(this.e.grow, rnd, ...this.at); return; } w.anchor(this.box[1]);
    for (const o of this.e.list) { const { keep, turn, hide } = o.rot; stamp(w, o.t, this.at, this.r, ZERO, c, rnd, { air: !o.legacy, still: true, dry: o.dry, keep, sink: !this.e.rigid, mob: dweller, ...hide && { hide: hide.map(h => ({ ...h, seed: w.seed })) }, ...turn && { turn: (s, x, y, z) => { const v = turn(w, s, x, y, z); return v === null && o.legacy ? undefined : v; } } }); }
  }
}

/** свободное место: коробка без занятых */
type Free = { all: Box, taken: Box[] };
const fits = (f: Free, b: Box) => b[0] >= f.all[0] && b[1] >= f.all[1] && b[2] >= f.all[2] && b[3] <= f.all[3] && b[4] <= f.all[4] && b[5] <= f.all[5] && !f.taken.some(t => cross(t, b));

/** наборы-псевдонимы: имя → настоящий набор (PoolAliasLookup) */
function aliases(l: any[], g: GameRandom, out = new Map<string, string>()) {
  const pick = <T extends { weight: number }>(l: T[]) => { let n = g.int(l.reduce((a, o) => a + o.weight, 0)); return l.find(o => (n -= o.weight) < 0)!; };
  for (const b of l) switch (bare(b.type)) { case 'direct': out.set(bare(b.alias), b.target); break; case 'random': out.set(bare(b.alias), pick<any>(b.targets).data); break; case 'random_group': aliases(pick<any>(b.groups).data, g, out); break; default: throw new Error('псевдоним ' + b.type); }
  return out;
}

type Make = [rnd: GameRandom, x: number, z: number, t: Record<string, Template>, seed: bigint, land: Land | undefined, pools: Pools, /** только главная часть: узнать место, не читая остальных файлов */ first?: boolean];
/** собрать разом; steps — то же по шагам: после каждого замка поток можно отпустить (деревня — больше ста миллисекунд подряд) */
export const jigsaw = (o: Jigsaw) => { const steps = (...a: Make) => grow(o, ...a); return Object.assign((...a: Make): Piece[] => { const g = steps(...a); for (;;) { const s = g.next(); if (s.done) return s.value; } }, { steps }); };
function* grow(o: Jigsaw, ...[rnd, x, z, t, seed, land, pools, first = false]: Make): Generator<void, Piece[]> {
  const low = o.nether !== undefined ? land && land.sea === undefined ? undefined : o.nether : o.deep && o.deep[0] + rnd.int(o.deep[1] - o.deep[0] + 1), via = o.alias && !first ? aliases(pools[o.alias].pool_aliases, legacyAt(new GameRandom(seed).long(), x, low ?? 0, z)) : null, book = BOOKS.get(t) ?? new Book(pools, t, o.dry), top = (x: number, z: number) => land ? Math.max(land.top(x, z) + 1, land.empty) : 64; // первый свободный y (WORLD_SURFACE_WG)
  BOOKS.set(t, book); const r = rnd.int(4), heads = book.get(o.start).list, e = heads[rnd.int(heads.length)]; if (e === NOTHING) return [];
  const a = o.anchor, hook = a && locks(e, ZERO, r, rnd).find(l => l.name === a.name); if (a && !hook) return []; if (hook) { x -= hook.p[0]; z -= hook.p[2]; }
  const flat = bounds(e, [x, 0, z], r), mx = Math.trunc((flat[3] + flat[0]) / 2), mz = Math.trunc((flat[5] + flat[2]) / 2), my = a?.y ?? low ?? top(mx, mz) + (o.drop ?? (o.nether ? 1 : 0)), dy = my - (hook?.p[1] ?? 0) - 1 - flat[1]; // нижний слой — вровень с землёй
  const main = new Part(e, [x, dy, z], r, lift(flat, dy)), out = [main]; main.heart = my; if (first) return out;
  const queue: { p: Part, free: Free, depth: number, place: number }[] = [{ p: main, depth: 0, place: 0, free: { all: [mx - o.reach, Math.max(my - o.reach, (land?.empty ?? 0) + (o.pad ?? 0)), mz - o.reach, mx + o.reach, my + o.reach, mz + o.reach], taken: [main.box] } }];
  while (queue.length) { // важные замки — вперёд, равные — по очереди (SequencedPriorityIterator)
    let k = 0; queue.forEach((q, i) => { if (q.place > queue[k].place) k = i; }); const { p, free, depth } = queue.splice(k, 1)[0]; let own: Free | null = null;
    for (const s of locks(p.e, p.at, p.r, rnd)) {
      const d = STEP[s.front], to: Pos = [s.p[0] + d[0], s.p[1] + d[1], s.p[2] + d[2]], pool = book.get(via?.get(bare(s.pool)) ?? s.pool), next = book.get(pool.next);
      const room = inside(p.box, ...to) ? own ??= { all: p.box, taken: [] } : free;
      const list = [...depth !== o.depth ? shuffle(pool.list, rnd) : [], ...shuffle(next.list, rnd)];
      const meets = (l: Lock) => s.front === OPP[l.front] && (s.roll || s.top === l.top) && (l.name === null || s.target === l.name), dead = new Set<Element>(); // уже не подошли к этому замку: в наборе часть лежит столько раз, сколько весит, а ответ тот же
      const attach = () => { for (const e of list) { if (e === NOTHING) return; if (dead.has(e)) { burn(4, rnd); const n = lying(e, 0).length; for (let i = 0; i < 4; i++) burn(n, rnd); continue; } dead.add(e);
        for (const r of shuffle([0, 1, 2, 3], rnd)) { const all = lying(e, r); if (!all.some(meets)) { burn(all.length, rnd); continue; } const mine = locks(e, ZERO, r, rnd); let b0: Box | null = null, grow = 0;
          // дети части (клетки, палатки) выше неё самой — место под них занимаем сразу
          const kids = (b0: Box) => o.hack && b0[4] - b0[1] < 16 ? Math.max(0, ...mine.map(l => { const f = STEP[l.front]; if (!inside(b0, l.p[0] + f[0], l.p[1] + f[1], l.p[2] + f[2])) return 0; const q = book.get(l.pool); return Math.max(q.tall, book.get(q.next).tall); })) : 0;
          for (const l of mine) { if (!meets(l)) continue; if (!b0) grow = kids(b0 = bounds(e, ZERO, r));
            const raw: Pos = [to[0] - l.p[0], to[1] - l.p[1], to[2] - l.p[2]], b: Box = [b0[0] + raw[0], b0[1] + raw[1], b0[2] + raw[2], b0[3] + raw[0], b0[4] + raw[1], b0[5] + raw[2]];
            const step = s.p[1] - p.box[1] - l.p[1] + d[1], y = p.e.rigid && e.rigid ? p.box[1] + step : top(s.p[0], s.p[2]) - l.p[1], up = y - b[1], box = lift(b, up); if (grow) box[4] = Math.max(box[4], box[1] + Math.max(grow + 1, box[4] - box[1]));
            if (!fits(room, box)) continue;
            room.taken.push(box); const q = new Part(e, [raw[0], raw[1] + up, raw[2]], r, box, e.rigid ? p.floor - step : 1); out.push(q);
            const joint = p.e.rigid ? s.p[1] : e.rigid ? y + l.p[1] : top(s.p[0], s.p[2]) + Math.trunc(step / 2); p.joints.push([to[0], joint - (s.p[1] - p.box[1]) + p.floor, to[2]]); q.joints.push([s.p[0], joint - l.p[1] + q.floor, s.p[2]]);
            if (depth + 1 <= o.depth) queue.push({ p: q, free: room, depth: depth + 1, place: s.place }); return;
          } } } };
      attach(); yield;
    }
  }
  if (o.nether && land && land.sea === undefined) { const up = land.min - Math.min(...out.map(p => p.box[1])); if (up > 0) for (const p of out) { p.box = lift(p.box, up); p.at[1] += up; } } // в редакторе земля тонкая, а подвалы на три блока ниже — приподнять
  return out;
}
