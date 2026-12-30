// Крепость Незера (NetherFortressPieces): от перекрёстка мостов во все стороны — мосты, башни и площадки с ифритами; за большим входом с лавой —
// тесные коридоры с сундуками на поворотах, балконы и зал с наростом. Две очереди частей: мосты и замок. Не нашлось места — мост обрывается.
import { GameRandom } from '../random.ts';
import { Built, HORIZONTAL, ahead, cross, inside, putChest, type Dir, type Piece } from './piece.ts';
import { state, type Box, type Land, type Site } from './site.ts';

const FAR = 112, DEEP = 30;
type Kind = 'straight' | 'cross' | 'room' | 'stairs' | 'throne' | 'entrance' | 'hall' | 'hallCross' | 'right' | 'left' | 'steps' | 'balcony' | 'wart' | 'end';
/** коробка от входа: вбок, вниз, ширина, высота, длина */
const SIZE: Record<Kind, [number, number, number, number, number]> = { straight: [-1, -3, 5, 10, 19], cross: [-8, -3, 19, 10, 19], room: [-2, 0, 7, 9, 7], stairs: [-2, 0, 7, 11, 7], throne: [-2, 0, 7, 8, 9], entrance: [-5, -3, 13, 14, 13],
  hall: [-1, 0, 5, 7, 5], hallCross: [-1, 0, 5, 7, 5], right: [-1, 0, 5, 7, 5], left: [-1, 0, 5, 7, 5], steps: [-1, -7, 5, 14, 10], balcony: [-3, 0, 9, 7, 9], wart: [-5, -3, 13, 14, 13], end: [-1, -3, 5, 10, 8] };
/** вес, сколько раз можно (0 — сколько угодно), можно ли две подряд — в порядке игры */
type Part = { kind: Kind, weight: number, max: number, row?: boolean, used: number };
const BRIDGE = (): Part[] => [{ kind: 'straight', weight: 30, max: 0, row: true, used: 0 }, { kind: 'cross', weight: 10, max: 4, used: 0 }, { kind: 'room', weight: 10, max: 4, used: 0 }, { kind: 'stairs', weight: 10, max: 3, used: 0 }, { kind: 'throne', weight: 5, max: 2, used: 0 }, { kind: 'entrance', weight: 5, max: 1, used: 0 }];
const CASTLE = (): Part[] => [{ kind: 'hall', weight: 25, max: 0, row: true, used: 0 }, { kind: 'hallCross', weight: 15, max: 5, used: 0 }, { kind: 'right', weight: 5, max: 10, used: 0 }, { kind: 'left', weight: 5, max: 10, used: 0 }, { kind: 'steps', weight: 10, max: 3, row: true, used: 0 }, { kind: 'balcony', weight: 7, max: 2, used: 0 }, { kind: 'wart', weight: 5, max: 2, used: 0 }];
type Dig = { list: Hall[], wait: Hall[], rnd: GameRandom, bridge: Part[], castle: Part[], last?: Part };

/** часть у этого входа; не помещается — ничего */
function make(g: Dig, kind: Kind, x: number, y: number, z: number, d: Dir, depth: number) { const [a, b, w, h, l] = SIZE[kind], box = ahead(x, y, z, d, a, a + w - 1, b, b + h - 1, l); return box[1] > 10 && !g.list.some(q => cross(q.box, box)) ? new Hall(kind, box, d, depth, g.rnd) : undefined; }
/** generatePiece */
function next(g: Dig, parts: Part[], x: number, y: number, z: number, d: Dir, depth: number): Hall | undefined {
  if (depth <= DEEP && parts.some(p => p.max && p.used < p.max)) { const total = parts.reduce((a, p) => a + p.weight, 0);
    for (let n = 0; n < 5; n++) { let k = g.rnd.int(total);
      for (const p of parts) { k -= p.weight; if (k >= 0) continue; if (p.max && p.used >= p.max || p === g.last && !p.row) break; // не поместилась — пробуем следующие по списку
        const h = make(g, p.kind, x, y, z, d, depth); if (h) { p.used++; g.last = p; if (p.max && p.used >= p.max) parts.splice(parts.indexOf(p), 1); return h; } } } }
  return make(g, 'end', x, y, z, d, depth);
}

const at = (n: string, p?: Record<string, string>) => state(n, p), BRICK = at('nether_bricks'), fence = (...d: Dir[]) => at('nether_brick_fence', Object.fromEntries(d.map(k => [k, 'true']))), stair = (facing: Dir) => at('nether_brick_stairs', { facing });
class Hall extends Built {
  readonly kind: Kind; private depth: number; /** сундук ещё не поставлен */ private chest = false; private seed = 0n;
  constructor(kind: Kind, b: Box, d: Dir, depth: number, rnd: GameRandom) {
    super(0, 0, 0, 1, 1, 1, d); this.kind = kind; this.box = b; this.depth = depth; if (kind === 'left' || kind === 'right') this.chest = rnd.int(3) === 0; if (kind === 'end') this.seed = BigInt(rnd.int32());
  }
  move(dy: number) { this.box[1] += dy; this.box[4] += dy; }
  grow(g: Dig) {
    const [x0, y0, z0, x1, , z1] = this.box, dir = this.dir!, alongZ = dir === 'north' || dir === 'south', start = g.list[0].box;
    const go = (x: number, y: number, z: number, d: Dir, castle: boolean) => { if (Math.abs(x - start[0]) > FAR || Math.abs(z - start[2]) > FAR) return void make(g, 'end', x, y, z, d, 0); /* игра собирает обрыв и забывает о нём, а случайное потрачено */ const h = next(g, castle ? g.castle : g.bridge, x, y, z, d, this.depth + 1); if (h) { g.list.push(h); g.wait.push(h); } };
    const on = (a: number, y: number, castle = false) => alongZ ? go(x0 + a, y0 + y, dir === 'north' ? z0 - 1 : z1 + 1, dir, castle) : go(dir === 'west' ? x0 - 1 : x1 + 1, y0 + y, z0 + a, dir, castle);
    const left = (y: number, a: number, castle = false) => alongZ ? go(x0 - 1, y0 + y, z0 + a, 'west', castle) : go(x0 + a, y0 + y, z0 - 1, 'north', castle), right = (y: number, a: number, castle = false) => alongZ ? go(x1 + 1, y0 + y, z0 + a, 'east', castle) : go(x0 + a, y0 + y, z1 + 1, 'south', castle);
    switch (this.kind) {
      case 'cross': on(8, 3); left(3, 8); right(3, 8); break;
      case 'straight': on(1, 3); break;
      case 'room': on(2, 0); left(0, 2); right(0, 2); break;
      case 'stairs': right(6, 2); break;
      case 'entrance': on(5, 3, true); break;
      case 'hall': case 'steps': on(1, 0, true); break;
      case 'hallCross': on(1, 0, true); left(0, 1, true); right(0, 1, true); break;
      case 'left': left(0, 1, true); break;
      case 'right': right(0, 1, true); break;
      case 'balcony': { const a = dir === 'west' || dir === 'north' ? 5 : 1; left(0, a, g.rnd.int(8) > 0); right(0, a, g.rnd.int(8) > 0); break; }
      case 'wart': on(5, 3, true); on(5, 11, true);
    }
  }

  place(w: Site, rnd: GameRandom, c: Box) {
    const fill = (s: string | null, x0: number, y0: number, z0: number, x1 = x0, y1 = y0, z1 = z0) => this.fill(w, c, x0, y0, z0, x1, y1, z1, s), brick = (...b: [number, number, number, number, number, number]) => fill(BRICK, ...b), air = (...b: [number, number, number, number, number, number]) => fill(null, ...b);
    /** опоры до земли */ const legs = (x0: number, x1: number, z0: number, z1: number) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) this.down(w, c, BRICK, x, -1, z); };
    const we = fence('west', 'east'), ns = fence('north', 'south'), nse = fence('north', 'south', 'east'), nsw = fence('north', 'south', 'west');
    /** комната 13×13 на ножках: стены с бойницами и зубцы — у входа и у зала с наростом */
    const keep = () => { brick(0, 3, 0, 12, 4, 12); air(0, 5, 0, 12, 13, 12); brick(0, 5, 0, 1, 12, 12); brick(11, 5, 0, 12, 12, 12); for (const z of [11, 0]) { brick(2, 5, z, 4, 12, z + 1); brick(8, 5, z, 10, 12, z + 1); brick(5, 9, z, 7, 12, z + 1); } brick(2, 11, 2, 10, 12, 10); };
    const crown = () => { for (let i = 1; i <= 11; i += 2) for (const v of [0, 12]) { fill(we, i, 10, v, i, 11, v); fill(ns, v, 10, i, v, 11, i); fill(BRICK, i, 13, v); fill(BRICK, v, 13, i); if (i < 11) { fill(we, i + 1, 13, v); fill(ns, v, 13, i + 1); } }
      fill(fence('north', 'east'), 0, 13, 0); fill(fence('south', 'east'), 0, 13, 12); fill(fence('south', 'west'), 12, 13, 12); fill(fence('north', 'west'), 12, 13, 0); for (let z = 3; z <= 9; z += 2) { fill(nsw, 1, 7, z, 1, 8, z); fill(nse, 11, 7, z, 11, 8, z); } };
    const feet = () => { brick(4, 2, 0, 8, 2, 12); brick(0, 2, 4, 12, 2, 8); brick(4, 0, 0, 8, 1, 3); brick(4, 0, 9, 8, 1, 12); brick(0, 0, 4, 3, 1, 8); brick(9, 0, 4, 12, 1, 8); legs(4, 8, 0, 2); legs(4, 8, 10, 12); legs(0, 2, 4, 8); legs(10, 12, 4, 8); };
    switch (this.kind) {
      case 'cross': brick(7, 3, 0, 11, 4, 18); brick(0, 3, 7, 18, 4, 11); air(8, 5, 0, 10, 7, 18); air(0, 5, 8, 18, 7, 10);
        for (const v of [7, 11]) { brick(v, 5, 0, v, 5, 7); brick(v, 5, 11, v, 5, 18); brick(0, 5, v, 7, 5, v); brick(11, 5, v, 18, 5, v); }
        brick(7, 2, 0, 11, 2, 5); brick(7, 2, 13, 11, 2, 18); brick(7, 0, 0, 11, 1, 3); brick(7, 0, 15, 11, 1, 18); legs(7, 11, 0, 2); legs(7, 11, 16, 18);
        brick(0, 2, 7, 5, 2, 11); brick(13, 2, 7, 18, 2, 11); brick(0, 0, 7, 3, 1, 11); brick(15, 0, 7, 18, 1, 11); legs(0, 2, 7, 11); legs(16, 18, 7, 11); break;
      case 'straight': brick(0, 3, 0, 4, 4, 18); air(1, 5, 0, 3, 7, 18); brick(0, 5, 0, 0, 5, 18); brick(4, 5, 0, 4, 5, 18); brick(0, 2, 0, 4, 2, 5); brick(0, 2, 13, 4, 2, 18); brick(0, 0, 0, 4, 1, 3); brick(0, 0, 15, 4, 1, 18); legs(0, 4, 0, 2); legs(0, 4, 16, 18);
        for (const [x, f] of [[0, nse], [4, nsw]] as const) for (const [z, y] of [[1, 1], [4, 3], [14, 3], [17, 1]]) fill(f, x, y, z, x, 4, z); break;
      case 'end': { const r = new GameRandom(this.seed), ragged = (y: number, x: number, n: number) => brick(x, y, 0, x, y, r.int(n)); // доски разной длины — одни и те же, сколько бы чанков мост ни задел
        for (let x = 0; x < 5; x++) for (const y of [3, 4]) ragged(y, x, 8); ragged(5, 0, 8); ragged(5, 4, 8); for (let x = 0; x < 5; x++) ragged(2, x, 5); for (let x = 0; x < 5; x++) for (const y of [0, 1]) ragged(y, x, 3); break; }
      case 'room': brick(0, 0, 0, 6, 1, 6); air(0, 2, 0, 6, 7, 6); for (const z of [0, 6]) { brick(0, 2, z, 1, 6, z); brick(5, 2, z, 6, 6, z); } for (const x of [0, 6]) { brick(x, 2, 0, x, 6, 1); brick(x, 2, 5, x, 6, 6); }
        for (const v of [0, 6]) { brick(2, 6, v, 4, 6, v); fill(we, 2, 5, v, 4, 5, v); brick(v, 6, 2, v, 6, 4); fill(ns, v, 5, 2, v, 5, 4); } legs(0, 6, 0, 6); break;
      case 'stairs': brick(0, 0, 0, 6, 1, 6); air(0, 2, 0, 6, 10, 6); brick(0, 2, 0, 1, 8, 0); brick(5, 2, 0, 6, 8, 0); brick(0, 2, 1, 0, 8, 6); brick(6, 2, 1, 6, 8, 6); brick(1, 2, 6, 5, 8, 6); fill(ns, 0, 3, 2, 0, 5, 4); fill(ns, 6, 3, 2, 6, 5, 2); fill(ns, 6, 3, 4, 6, 5, 4);
        for (let i = 0; i < 5; i++) brick(5 - i, 2, 5, 5 - i, 2 + i, 5); brick(1, 7, 1, 5, 7, 4); air(6, 8, 2, 6, 8, 4); brick(2, 6, 0, 4, 8, 0); fill(we, 2, 5, 0, 4, 5, 0); legs(0, 6, 0, 6); break;
      case 'throne': { air(0, 2, 0, 6, 7, 7); brick(1, 0, 0, 5, 1, 7); for (let i = 1; i < 4; i++) brick(1, 1 + i, i, 5, 1 + i, 7); for (const x of [1, 5]) { brick(x, 2, 0, x, 4, 2); brick(x, 5, 2, x, 5, 3); } for (const x of [0, 6]) brick(x, 5, 3, x, 5, 8); brick(1, 5, 8, 5, 5, 8);
        const E = fence('east'), W = fence('west'); fill(W, 1, 6, 3); fill(E, 5, 6, 3); fill(fence('east', 'north'), 0, 6, 3); fill(fence('west', 'north'), 6, 6, 3); for (const x of [0, 6]) fill(ns, x, 6, 4, x, 6, 7); fill(fence('east', 'south'), 0, 6, 8); fill(fence('west', 'south'), 6, 6, 8);
        fill(we, 1, 6, 8, 5, 6, 8); fill(E, 1, 7, 8); fill(we, 2, 7, 8, 4, 7, 8); fill(W, 5, 7, 8); fill(E, 2, 8, 8); fill(we, 3, 8, 8); fill(W, 4, 8, 8);
        const p = this.at(3, 5, 5); if (inside(c, ...p)) { w.set(...p, at('spawner')); w.data.set(p.join(), { id: 'minecraft:mob_spawner', spawn: 'blaze' }); } legs(0, 6, 0, 6); break; }
      case 'entrance': keep(); fill(at('nether_brick_fence'), 5, 8, 0, 7, 8, 0); crown(); feet(); brick(5, 5, 5, 7, 5, 7); air(6, 1, 6, 6, 4, 6); fill(BRICK, 6, 0, 6); { fill(at('lava'), 6, 5, 6); const p = this.at(6, 5, 6); if (inside(c, ...p)) w.flow.push(p.join()); } break; // колодец: лава сразу потечёт вниз
      case 'wart': keep(); crown(); this.stalks(fill, brick, air, nse, nsw); feet(); break;
      case 'steps': for (let z = 0; z < 10; z++) { const low = Math.max(1, 7 - z), top = Math.min(Math.max(low + 5, 14 - z), 13); brick(0, 0, z, 4, low, z); air(1, low + 1, z, 3, top - 1, z); if (z < 7) fill(stair('south'), 1, low + 1, z, 3, low + 1, z); brick(0, top, z, 4, top, z);
        for (const x of [0, 4]) { brick(x, low + 1, z, x, top - 1, z); if (!(z & 1)) fill(ns, x, low + 2, z, x, low + 3, z); } } legs(0, 4, 0, 9); break;
      case 'balcony': brick(0, 0, 0, 8, 1, 8); air(0, 2, 0, 8, 5, 8); brick(0, 6, 0, 8, 6, 5); brick(0, 2, 0, 2, 5, 0); brick(6, 2, 0, 8, 5, 0); fill(we, 1, 3, 0, 1, 4, 0); fill(we, 7, 3, 0, 7, 4, 0); brick(0, 2, 4, 8, 2, 8); air(1, 1, 4, 2, 2, 4); air(6, 1, 4, 7, 2, 4);
        fill(we, 1, 3, 8, 7, 3, 8); fill(fence('east', 'south'), 0, 3, 8); fill(fence('west', 'south'), 8, 3, 8); for (const x of [0, 8]) { fill(ns, x, 3, 6, x, 3, 7); brick(x, 3, 4, x, 5, 5); } brick(1, 3, 5, 2, 5, 5); brick(6, 3, 5, 7, 5, 5); fill(we, 1, 4, 5, 1, 5, 5); fill(we, 7, 4, 5, 7, 5, 5); legs(0, 8, 0, 5); break;
      default: { // тесный коридор: прямой, перекрёсток, поворот направо и налево — с сундуком в углу
        const k = this.kind; brick(0, 0, 0, 4, 1, 4); air(0, 2, 0, 4, 5, 4); const side = (x: number) => { brick(x, 2, 0, x, 5, 4); for (const z of [1, 3]) fill(ns, x, 3, z, x, 4, z); }, back = () => { for (const x of [1, 3]) fill(we, x, 3, 4, x, 4, 4); };
        if (k === 'hall') { side(0); side(4); } else if (k === 'hallCross') for (const x of [0, 4]) for (const z of [0, 4]) brick(x, 2, z, x, 5, z);
        else if (k === 'left') { side(4); brick(0, 2, 0, 0, 5, 0); brick(0, 2, 4, 3, 5, 4); back(); } else { side(0); brick(4, 2, 0, 4, 5, 0); brick(1, 2, 4, 4, 5, 4); back(); }
        const p = this.at(k === 'left' ? 3 : 1, 2, 3); if (this.chest && inside(c, ...p)) { this.chest = false; putChest(w, rnd, c, p, 'chests/nether_bridge'); }
        brick(0, 6, 0, 4, 6, 4); legs(0, 4, 0, 4); }
    }
  }
  /** зал с наростом: лестница наверх посередине, по бокам грядки из песка душ */
  private stalks(fill: (s: string | null, x0: number, y0: number, z0: number, x1?: number, y1?: number, z1?: number) => void, brick: (...b: [number, number, number, number, number, number]) => void, air: (...b: [number, number, number, number, number, number]) => void, nse: string, nsw: string) {
    const up = stair('north'); for (let i = 0; i < 7; i++) { const z = i + 4; fill(up, 5, 5 + i, z, 7, 5 + i, z); if (z >= 5 && z <= 8) brick(5, 5, z, 7, i + 4, z); else if (z >= 9) brick(5, 8, z, 7, i + 4, z); if (i) air(5, 6 + i, z, 7, 9 + i, z); }
    fill(up, 5, 12, 11, 7, 12, 11); fill(nse, 5, 6, 7, 5, 7, 7); fill(nsw, 7, 6, 7, 7, 7, 7); air(5, 13, 12, 7, 13, 12);
    for (const [a, b, s] of [[2, 2, 'west'], [9, 10, 'east']] as const) { brick(a, 5, 2, a + 1, 5, 3); brick(a, 5, 9, a + 1, 5, 10); brick(b, 5, 4, b, 5, 8); const x = a === 2 ? 4 : 8; for (const z of [2, 3, 9, 10]) fill(stair(s), x, 5, z); }
    for (const x of [3, 8]) { fill(at('soul_sand'), x, 4, 4, x + 1, 4, 8); fill(at('nether_wart'), x, 5, 4, x + 1, 5, 8); }
  }
}

/** NetherFortressStructure: собрать на высоте 64, потом сдвинуть в 48…70. В редакторе — на столько же выше земли, на сколько в игре выше моря лавы */
export function fortress(rnd: GameRandom, X: number, Z: number, _t: unknown, _seed: bigint, land?: Land): Piece[] {
  const d = HORIZONTAL[rnd.int(4)], x = X + 2, z = Z + 2, g: Dig = { list: [], wait: [], rnd, bridge: BRIDGE(), castle: CASTLE() }, first = new Hall('cross', [x, 64, z, x + 18, 73, z + 18], d, 0, rnd); g.list.push(first); first.grow(g);
  while (g.wait.length) g.wait.splice(rnd.int(g.wait.length), 1)[0].grow(g);
  const low = Math.min(...g.list.map(p => p.box[1])), room = 23 - (Math.max(...g.list.map(p => p.box[4])) - low + 1), y = 48 + (room > 1 ? rnd.int(room) : 0), up = land && land.sea === undefined ? Math.max(land.top(X + 11, Z + 11) + 1, land.empty) - 32 : 0; for (const p of g.list) p.move(y + up - low);
  return g.list;
}
