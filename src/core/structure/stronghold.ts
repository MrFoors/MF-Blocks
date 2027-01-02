// Крепость с порталом Края (StrongholdPieces): лестница вниз, перекрёсток на пять выходов, дальше — залы, коридоры, библиотеки, тюрьмы, пока не кончатся места.
// Без комнаты с порталом крепости не бывает: собираем заново со следующим числом. В пустоте (пещере) стен нет — кладка ложится только вместо породы.
import type { GameRandom } from '../random.ts';
import { startRandom } from './random.ts';
import { Built, HORIZONTAL, ahead, cross, inside, putChest, type Dir, type Piece } from './piece.ts';
import { CAVE, state, type Box, type Land, type Site } from './site.ts';

const f32 = Math.fround, FAR = 112, DEEP = 50, LOOT = 'chests/stronghold_';
type Kind = 'straight' | 'prison' | 'left' | 'right' | 'crossing' | 'stairs' | 'spiral' | 'five' | 'chest' | 'library' | 'portal' | 'filler';
/** порядок, вес, сколько раз можно (0 — сколько угодно), с какой глубины; коробка от входа: вбок, вниз, ширина, высота, длина */
const PARTS: { kind: Kind, weight: number, max: number, from?: number, size: number[] }[] = [
  { kind: 'straight', weight: 40, max: 0, size: [-1, -1, 5, 5, 7] }, { kind: 'prison', weight: 5, max: 5, size: [-1, -1, 9, 5, 11] }, { kind: 'left', weight: 20, max: 0, size: [-1, -1, 5, 5, 5] }, { kind: 'right', weight: 20, max: 0, size: [-1, -1, 5, 5, 5] },
  { kind: 'crossing', weight: 10, max: 6, size: [-4, -1, 11, 7, 11] }, { kind: 'stairs', weight: 5, max: 5, size: [-1, -7, 5, 11, 8] }, { kind: 'spiral', weight: 5, max: 5, size: [-1, -7, 5, 11, 5] }, { kind: 'five', weight: 5, max: 4, size: [-4, -3, 10, 9, 11] },
  { kind: 'chest', weight: 5, max: 4, size: [-1, -1, 5, 5, 7] }, { kind: 'library', weight: 10, max: 2, from: 5, size: [-4, -1, 14, 11, 15] }, { kind: 'portal', weight: 20, max: 1, from: 6, size: [-4, -1, 11, 8, 16] }];
const FIVE = PARTS[7];
type Dig = { list: Hall[], wait: Hall[], rnd: GameRandom, left: { part: typeof PARTS[number], used: number }[], last?: object, /** первая комната после лестницы — перекрёсток */ first: boolean, gate: boolean };

const boxOf = (x: number, y: number, z: number, d: Dir, [a, b, w, h, l]: number[]) => ahead(x, y, z, d, a, a + w - 1, b, b + h - 1, l);
/** такая часть у этого входа; не помещается — ничего */
function make(g: Dig, p: typeof PARTS[number], x: number, y: number, z: number, d: Dir, depth: number) {
  for (const size of p.kind === 'library' ? [p.size, [-4, -1, 14, 6, 15]] : [p.size]) { const b = boxOf(x, y, z, d, size); if (b[1] > 10 && !g.list.some(q => cross(q.box, b))) return new Hall(p.kind, b, d, depth, g.rnd); }
}
/** следующая комната (generatePieceFromSmallDoor) */
function next(g: Dig, x: number, y: number, z: number, d: Dir, depth: number): Hall | undefined {
  if (!g.left.some(p => p.part.max && p.used < p.part.max)) return;
  if (g.first) { g.first = false; const h = make(g, FIVE, x, y, z, d, depth); if (h) return h; }
  const total = g.left.reduce((a, p) => a + p.part.weight, 0);
  for (let n = 0; n < 5; n++) { let k = g.rnd.int(total);
    for (const p of g.left) { k -= p.part.weight; if (k >= 0) continue; if (p.part.max && p.used >= p.part.max || depth < (p.part.from ?? 0) || p === g.last) break; // не поместилась — пробуем следующие по списку
      const h = make(g, p.part, x, y, z, d, depth); if (h) { p.used++; g.last = p; if (p.part.max && p.used >= p.part.max) g.left.splice(g.left.indexOf(p), 1); return h; } } }
  // тупик упёрся в другую комнату — короткий переход к ней (FillerCorridor)
  const box = (l: number) => boxOf(x, y, z, d, [-1, -1, 5, 5, l]), b = box(4), hit = g.list.find(q => cross(q.box, b)); if (hit && hit.box[1] === b[1] && b[1] > 1) for (const l of [2, 1]) if (!cross(hit.box, box(l))) return new Hall('filler', box(l + 1), d, depth, g.rnd);
}

const at = (n: string, p?: Record<string, string>) => state(n, p), BRICK = () => at('stone_bricks'), SLAB = () => at('smooth_stone_slab');
class Hall extends Built {
  readonly kind: Kind; private depth: number; private door = 0; private a = false; private b = false; private c = false; private d = false; private type = 0;
  constructor(kind: Kind, b: Box, d: Dir, depth: number, rnd: GameRandom, /** самая первая лестница */ start = false) {
    super(0, 0, 0, 1, 1, 1, d); this.box = b; this.kind = kind; this.depth = depth; if (start || kind === 'portal' || kind === 'filler') return; this.door = rnd.int(5);
    if (kind === 'straight') { this.a = rnd.int(2) === 0; this.b = rnd.int(2) === 0; } else if (kind === 'crossing') this.type = rnd.int(5); else if (kind === 'five') { this.a = rnd.bool(); this.b = rnd.bool(); this.c = rnd.bool(); this.d = rnd.int(3) > 0; }
  }
  move(dy: number) { this.box[1] += dy; this.box[4] += dy; }
  grow(g: Dig) {
    const [x0, y0, z0, x1, , z1] = this.box, dir = this.dir!, alongZ = dir === 'north' || dir === 'south', start = g.list[0].box;
    const go = (x: number, y: number, z: number, d: Dir) => { if (this.depth > DEEP || Math.abs(x - start[0]) > FAR || Math.abs(z - start[2]) > FAR) return; const h = next(g, x, y, z, d, this.depth + 1); if (h) { g.list.push(h); g.wait.push(h); } };
    const on = (a: number, y: number) => alongZ ? go(x0 + a, y0 + y, dir === 'north' ? z0 - 1 : z1 + 1, dir) : go(dir === 'west' ? x0 - 1 : x1 + 1, y0 + y, z0 + a, dir);
    const left = (y: number, a: number) => alongZ ? go(x0 - 1, y0 + y, z0 + a, 'west') : go(x0 + a, y0 + y, z0 - 1, 'north'), right = (y: number, a: number) => alongZ ? go(x1 + 1, y0 + y, z0 + a, 'east') : go(x0 + a, y0 + y, z1 + 1, 'south');
    switch (this.kind) {
      case 'straight': on(1, 1); if (this.a) left(1, 2); if (this.b) right(1, 2); break;
      case 'left': case 'right': (this.leftward() ? left : right)(1, 1); break;
      case 'crossing': on(4, 1); left(1, 4); right(1, 4); break;
      case 'five': { const back = dir === 'west' || dir === 'north', p = back ? 5 : 3, q = back ? 3 : 5; on(5, 1); if (this.a) left(p, 1); if (this.b) left(q, 7); if (this.c) right(p, 1); if (this.d) right(q, 7); break; }
      case 'prison': case 'stairs': case 'spiral': case 'chest': on(1, 1); break;
      case 'portal': g.gate = true;
    }
  }
  /** выход поворота — к меньшим координатам */
  private leftward() { return (this.dir === 'north' || this.dir === 'east') === (this.kind === 'left'); }

  /** кладка: по краям кирпич — целый, треснувший, мшистый, с чешуйницей, внутри пусто; solid — только вместо породы */
  private wall(w: Site, rnd: GameRandom, c: Box, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, solid = false) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { if (solid && !this.look(w, c, x, y, z)) continue; let s = CAVE;
      if (y === y0 || y === y1 || x === x0 || x === x1 || z === z0 || z === z1) { const v = rnd.float(); s = at(v < f32(.2) ? 'cracked_stone_bricks' : v < .5 ? 'mossy_stone_bricks' : v < f32(.55) ? 'infested_stone_bricks' : 'stone_bricks'); } this.put(w, c, s, x, y, z); }
  }
  /** вход 3×3: проём, деревянная дверь, решётка, железная дверь с кнопками */
  private gate(w: Site, c: Box, how: number, x: number, y: number, z: number) {
    if (how < 2) return this.fill(w, c, x, y, z, x + 2, y + 2, z, CAVE);
    if (how === 3) { const bar = (p: Record<string, string>) => at('iron_bars', p); for (const h of [y, y + 1]) { this.put(w, c, CAVE, x + 1, h, z); this.put(w, c, bar({ west: 'true' }), x, h, z); this.put(w, c, bar({ east: 'true' }), x + 2, h, z); } this.fill(w, c, x, y + 2, z, x + 2, y + 2, z, bar({ east: 'true', west: 'true' })); return; }
    const door = how === 2 ? 'oak_door' : 'iron_door'; for (const a of [x, x + 2]) this.fill(w, c, a, y, z, a, y + 2, z, BRICK()); this.put(w, c, BRICK(), x + 1, y + 2, z);
    this.put(w, c, at(door), x + 1, y, z); this.put(w, c, at(door, { half: 'upper' }), x + 1, y + 1, z);
    if (how === 4) { this.put(w, c, at('stone_button', { facing: 'north' }), x + 2, y + 1, z + 1); this.put(w, c, at('stone_button', { facing: 'south' }), x + 2, y + 1, z - 1); }
  }
  place(w: Site, rnd: GameRandom, c: Box) {
    const put = (s: string, x: number, y: number, z: number) => this.put(w, c, s, x, y, z), fill = (s: string, x0: number, y0: number, z0: number, x1 = x0, y1 = y0, z1 = z0) => this.fill(w, c, x0, y0, z0, x1, y1, z1, s);
    const wall = (...b: [number, number, number, number, number, number]) => this.wall(w, rnd, c, ...b), torch = (facing: Dir) => at('wall_torch', { facing });
    /** комната целиком и её вход */ const room = (x: number, y: number, z: number, dx: number, dy: number) => { this.wall(w, rnd, c, 0, 0, 0, x, y, z, true); this.gate(w, c, this.door, dx, dy, 0); };
    const chest = (x: number, y: number, z: number, t: string) => { putChest(w, rnd, c, this.at(x, y, z), LOOT + t); };
    switch (this.kind) {
      case 'filler': { const [x0, , z0, x1, , z1] = this.box, l = (this.dir === 'north' || this.dir === 'south' ? z1 - z0 : x1 - x0); fill(BRICK(), 0, 0, 0, 4, 4, l); fill(CAVE, 1, 1, 0, 3, 3, l); break; }
      case 'straight': room(4, 4, 6, 1, 1); this.gate(w, c, 0, 1, 1, 6); for (const z of [1, 5]) for (const [x, d] of [[1, 'east'], [3, 'west']] as [number, Dir][]) if (rnd.float() < f32(.1)) put(torch(d), x, 2, z);
        if (this.a) fill(CAVE, 0, 1, 2, 0, 3, 4); if (this.b) fill(CAVE, 4, 1, 2, 4, 3, 4); break;
      case 'left': case 'right': { room(4, 4, 4, 1, 1); const x = this.leftward() ? 0 : 4; fill(CAVE, x, 1, 1, x, 3, 3); break; }
      case 'chest': room(4, 4, 6, 1, 1); this.gate(w, c, 0, 1, 1, 6); { const s = at('stone_brick_slab'); fill(BRICK(), 3, 1, 2, 3, 1, 4); put(s, 3, 1, 1); put(s, 3, 1, 5); put(s, 3, 2, 2); put(s, 3, 2, 4); fill(s, 2, 1, 2, 2, 1, 4); } chest(3, 2, 3, 'corridor'); break;
      case 'stairs': { room(4, 10, 7, 1, 7); this.gate(w, c, 0, 1, 1, 7); const s = at('cobblestone_stairs', { facing: 'south' }); for (let i = 0; i < 6; i++) { fill(s, 1, 6 - i, 1 + i, 3, 6 - i, 1 + i); if (i < 5) fill(BRICK(), 1, 5 - i, 1 + i, 3, 5 - i, 1 + i); } break; }
      case 'spiral': room(4, 10, 4, 1, 7); this.gate(w, c, 0, 1, 1, 4);
        for (const [x, y, z] of [[2, 6, 1], [1, 5, 1], [1, 5, 2], [1, 4, 3], [2, 4, 3], [3, 3, 3], [3, 3, 2], [3, 2, 1], [2, 2, 1], [1, 1, 1], [1, 1, 2]]) put(BRICK(), x, y, z);
        for (const [x, y, z] of [[1, 6, 1], [1, 5, 3], [3, 4, 3], [3, 3, 1], [1, 2, 1], [1, 1, 3]]) put(SLAB(), x, y, z); break;
      case 'prison': { room(8, 4, 10, 1, 1); fill(CAVE, 1, 1, 10, 3, 3, 10); for (const z of [1, 3, 7, 9]) wall(4, 1, z, 4, 3, z); const ns = { north: 'true', south: 'true' }, bar = at('iron_bars', ns);
        for (const z of [4, 6]) fill(bar, 4, 1, z, 4, 3, z); fill(at('iron_bars', { ...ns, east: 'true' }), 4, 1, 5, 4, 3, 5); fill(at('iron_bars', { west: 'true', east: 'true' }), 5, 1, 5, 7, 3, 5);
        for (const z of [2, 8]) { put(bar, 4, 3, z); put(at('iron_door', { facing: 'west' }), 4, 1, z); put(at('iron_door', { facing: 'west', half: 'upper' }), 4, 2, z); } break; }
      case 'crossing': room(10, 6, 10, 4, 1); fill(CAVE, 4, 1, 10, 6, 3, 10); fill(CAVE, 0, 1, 4, 0, 3, 6); fill(CAVE, 10, 1, 4, 10, 3, 6);
        if (this.type < 2) fill(BRICK(), 5, 1, 5, 5, 3, 5);
        if (this.type === 0) { put(torch('west'), 4, 3, 5); put(torch('east'), 6, 3, 5); put(torch('south'), 5, 3, 4); put(torch('north'), 5, 3, 6); for (const x of [4, 5, 6]) for (const z of [4, 5, 6]) if (x !== 5 || z !== 5) put(SLAB(), x, 1, z); }
        else if (this.type === 1) { for (const v of [3, 7]) { fill(BRICK(), v, 1, 3, v, 1, 7); fill(BRICK(), 3, 1, v, 7, 1, v); } put(at('water'), 5, 4, 5); }
        else if (this.type === 2) { const s = at('cobblestone'), oak = at('oak_planks'); for (const v of [1, 9]) { fill(s, v, 3, 1, v, 3, 9); fill(s, 1, 3, v, 9, 3, v); }
          for (const y of [1, 3]) for (const [x, z] of [[5, 4], [5, 6], [4, 5], [6, 5]]) put(s, x, y, z); for (const x of [4, 6]) for (const z of [4, 6]) fill(s, x, 1, z, x, 3, z); put(at('wall_torch'), 5, 3, 5);
          for (let z = 2; z <= 8; z++) for (let x = 2; x <= 8; x++) if (x < 4 || x > 6 || z <= 3 || z >= 7) put(oak, x, 3, z); fill(at('ladder', { facing: 'west' }), 9, 1, 3, 9, 3, 3); chest(3, 4, 8, 'crossing'); }
        break;
      case 'five': room(9, 8, 10, 4, 3); if (this.a) fill(CAVE, 0, 3, 1, 0, 5, 3); if (this.c) fill(CAVE, 9, 3, 1, 9, 5, 3); if (this.b) fill(CAVE, 0, 5, 7, 0, 7, 9); if (this.d) fill(CAVE, 9, 5, 7, 9, 7, 9); fill(CAVE, 5, 1, 10, 7, 3, 10);
        wall(1, 2, 1, 8, 2, 6); wall(4, 1, 5, 4, 4, 9); wall(8, 1, 5, 8, 4, 9); wall(1, 4, 7, 3, 4, 9); wall(1, 3, 5, 3, 3, 6); fill(SLAB(), 1, 3, 4, 3, 3, 4); fill(SLAB(), 1, 4, 6, 3, 4, 6); wall(5, 1, 7, 7, 1, 8);
        fill(SLAB(), 5, 1, 9, 7, 1, 9); fill(SLAB(), 5, 2, 7, 7, 2, 7); fill(SLAB(), 4, 5, 7, 4, 5, 9); fill(SLAB(), 8, 5, 7, 8, 5, 9); fill(at('smooth_stone_slab', { type: 'double' }), 5, 5, 7, 7, 5, 9); put(torch('south'), 6, 5, 6); break;
      case 'library': this.books(w, rnd, c, room, put, fill, torch, chest); break;
      case 'portal': this.shrine(w, rnd, c, put, fill, wall);
    }
  }
  private books(w: Site, rnd: GameRandom, c: Box, room: (x: number, y: number, z: number, dx: number, dy: number) => void, put: (s: string, x: number, y: number, z: number) => void, fill: (s: string, x0: number, y0: number, z0: number, x1?: number, y1?: number, z1?: number) => void, torch: (d: Dir) => string, chest: (x: number, y: number, z: number, t: string) => void) {
    const tall = this.box[4] - this.box[1] > 5, oak = at('oak_planks'), book = at('bookshelf'), web = at('cobweb'), rail = (...d: Dir[]) => at('oak_fence', Object.fromEntries(d.map(k => [k, 'true']))); room(13, tall ? 10 : 5, 14, 4, 1);
    for (let y = 1; y <= 4; y++) for (let x = 2; x <= 11; x++) for (let z = 1; z <= 13; z++) if (!(rnd.float() > f32(.07))) put(web, x, y, z);
    for (let z = 1; z <= 13; z++) { const post = z % 4 === 1; for (const x of [1, 12]) { fill(post ? oak : book, x, 1, z, x, 4, z); if (tall) fill(post ? oak : book, x, 6, z, x, 9, z); } if (post) { put(torch('east'), 2, 3, z); put(torch('west'), 11, 3, z); } }
    for (let z = 3; z < 12; z += 2) for (const x of [3, 6, 9]) fill(book, x, 1, z, x + 1, 3, z);
    if (tall) { // второй ярус: балкон с перилами, лестница и люстра
      fill(oak, 1, 5, 1, 3, 5, 13); fill(oak, 10, 5, 1, 12, 5, 13); fill(oak, 4, 5, 1, 9, 5, 2); fill(oak, 4, 5, 12, 9, 5, 13); put(oak, 9, 5, 11); put(oak, 8, 5, 11); put(oak, 9, 5, 10);
      const ns = rail('north', 'south'), we = rail('west', 'east'); fill(ns, 3, 6, 3, 3, 6, 11); fill(ns, 10, 6, 3, 10, 6, 9); fill(we, 4, 6, 2, 9, 6, 2); fill(we, 4, 6, 12, 7, 6, 12); put(rail('north', 'east'), 3, 6, 2); put(rail('south', 'east'), 3, 6, 12); put(rail('north', 'west'), 10, 6, 2);
      for (let i = 0; i <= 2; i++) { put(rail('south', 'west'), 8 + i, 6, 12 - i); if (i !== 2) put(rail('north', 'east'), 8 + i, 6, 11 - i); }
      fill(at('ladder', { facing: 'south' }), 10, 1, 13, 10, 7, 13); for (const y of [9, 8]) { put(rail('east'), 6, y, 7); put(rail('west'), 7, y, 7); }
      const all = rail('north', 'south', 'west', 'east'); put(all, 6, 7, 7); put(all, 7, 7, 7); put(rail('east'), 5, 7, 7); put(rail('west'), 8, 7, 7); put(rail('east', 'north'), 6, 7, 6); put(rail('east', 'south'), 6, 7, 8); put(rail('west', 'north'), 7, 7, 6); put(rail('west', 'south'), 7, 7, 8);
      for (const [x, z] of [[5, 7], [8, 7], [6, 6], [6, 8], [7, 6], [7, 8]]) put(at('torch'), x, 8, z);
    }
    chest(3, 3, 5, 'library'); if (tall) { put(CAVE, 12, 9, 1); chest(12, 8, 1, 'library'); }
  }
  /** комната портала: лава, лестница, рамка — в каждой ячейке око с шансом 1 к 10 — и рассадник чешуйниц */
  private shrine(w: Site, rnd: GameRandom, c: Box, put: (s: string, x: number, y: number, z: number) => void, fill: (s: string, x0: number, y0: number, z0: number, x1?: number, y1?: number, z1?: number) => void, wall: (...b: [number, number, number, number, number, number]) => void) {
    const lava = at('lava'), ns = at('iron_bars', { north: 'true', south: 'true' }), we = at('iron_bars', { west: 'true', east: 'true' }); wall(0, 0, 0, 10, 7, 15); this.gate(w, c, 3, 4, 1, 0);
    wall(1, 6, 1, 1, 6, 14); wall(9, 6, 1, 9, 6, 14); wall(2, 6, 1, 8, 6, 2); wall(2, 6, 14, 8, 6, 14); wall(1, 1, 1, 2, 1, 4); wall(8, 1, 1, 9, 1, 4); fill(lava, 1, 1, 1, 1, 1, 3); fill(lava, 9, 1, 1, 9, 1, 3); wall(3, 1, 8, 7, 1, 12); fill(lava, 4, 1, 9, 6, 1, 11);
    for (let z = 3; z < 14; z += 2) { fill(ns, 0, 3, z, 0, 4, z); fill(ns, 10, 3, z, 10, 4, z); } for (let x = 2; x < 9; x += 2) fill(we, x, 3, 15, x, 4, 15);
    wall(4, 1, 5, 6, 1, 7); wall(4, 2, 6, 6, 2, 7); wall(4, 3, 7, 6, 3, 7); for (let i = 0; i < 3; i++) fill(at('stone_brick_stairs', { facing: 'north' }), 4, 1 + i, 4 + i, 6, 1 + i, 4 + i);
    const eyes = Array.from({ length: 12 }, () => rnd.float() > f32(.9)), frame = (i: number, facing: Dir, x: number, z: number) => put(at('end_portal_frame', { facing, eye: String(eyes[i]) }), x, 3, z);
    for (let i = 0; i < 3; i++) { frame(i, 'north', 4 + i, 8); frame(3 + i, 'south', 4 + i, 12); frame(6 + i, 'east', 3, 9 + i); frame(9 + i, 'west', 7, 9 + i); } if (eyes.every(Boolean)) fill(at('end_portal'), 4, 3, 9, 6, 3, 11);
    const p = this.at(5, 3, 6); if (inside(c, ...p)) { w.set(...p, at('spawner')); w.data.set(p.join(), { id: 'minecraft:mob_spawner', spawn: 'silverfish' }); }
  }
}

/** StrongholdStructure: собрать на высоте 64, потом опустить под море. В редакторе «море» — верх земли */
export function stronghold(_: GameRandom, X: number, Z: number, _t: unknown, seed: bigint, land?: Land): Piece[] {
  for (let n = 0n; ; n++) {
    const rnd = startRandom(seed + n, X >> 4, Z >> 4), d = HORIZONTAL[rnd.int(4)], g: Dig = { list: [], wait: [], rnd, left: PARTS.map(part => ({ part, used: 0 })), first: true, gate: false };
    const x = X + 2, z = Z + 2, first = new Hall('spiral', [x, 64, z, x + 4, 74, z + 4], d, 0, rnd, true); g.list.push(first); first.grow(g);
    while (g.wait.length) g.wait.splice(rnd.int(g.wait.length), 1)[0].grow(g);
    if (land) { const low = Math.min(...g.list.map(p => p.box[1])), top = Math.max(...g.list.map(p => p.box[4])), sea = (land.sea ?? Math.max(land.top(X + 4, Z + 4) + 1, land.empty)) - 10; let y = top - low + 1 + (land.low ?? land.min); if (y < sea) y += rnd.int(sea - y); for (const p of g.list) p.move(y - top); }
    if (g.gate) return g.list;
  }
}
