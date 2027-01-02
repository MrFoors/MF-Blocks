// Заброшенная шахта (MineshaftPieces): комната, от неё коридоры, перекрёстки и лестницы на 8 шагов вглубь. Обычная — под землёй, из дуба;
// в пустошах — у поверхности, из тёмного дуба. Часть, которая касается воды или лавы, не ставится; крепления — только под потолком.
import type { GameRandom } from '../random.ts';
import { FLAG, info, sturdy } from '../world/game.ts';
import { falls } from '../world/gravity.ts';
import { Built, ahead, cross, inside, loose, type Dir, type Piece } from './piece.ts';
import { CAVE, opaque, state, type Box, type Land, type Site } from './site.ts';

const LOOT = 'chests/abandoned_mineshaft', REACH = 80, DEEP = 8;
const f32 = Math.fround, NAMES = new Map<string, string>(), id = (s: string | undefined) => { if (!s) return ''; let n = NAMES.get(s); if (n === undefined) NAMES.set(s, n = s.replace(/\[.*/, '')); return n; }, LIQUID = /^minecraft:(water|lava|bubble_column)\b/;
const OUT: [Dir, [number, number, number]][] = [['north', [0, 0, -1]], ['south', [0, 0, 1]], ['west', [-1, 0, 0]], ['east', [1, 0, 0]]], ALL: [string, [number, number, number]][] = [['down', [0, -1, 0]], ['up', [0, 1, 0]], ...OUT];
const BACK: Record<string, string> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
const firm = (s: string | undefined, side: string, how: 'full' | 'center' = 'full') => { const i = s && info(s); return !!i && sturdy(i, side, how); };

/** сборка: уже поставленные части, случайное, порода дерева */
type Dig = { list: Shaft[], rnd: GameRandom, wood: string };
/** следующая часть от входа (generateAndAddPiece): 70 % коридор, 10 % лестница, 20 % перекрёсток */
function dig(g: Dig, x: number, y: number, z: number, d: Dir, depth: number): Shaft | null {
  const from = g.list[0].box; if (depth > DEEP || Math.abs(x - from[0]) > REACH || Math.abs(z - from[2]) > REACH) return null;
  const { rnd } = g, kind = rnd.int(100), free = (b: Box) => { for (let i = 0; i < g.list.length; i++) if (cross(g.list[i].box, b)) return false; return true; }; let made: Shaft | undefined;
  if (kind >= 80) { const b = ahead(x, y, z, d, -1, 3, 0, rnd.int(4) === 0 ? 6 : 2, 5); if (free(b)) made = new Crossing(b, d, depth + 1, g.wood); }
  else if (kind >= 70) { const b = ahead(x, y, z, d, 0, 2, -5, 2, 9); if (free(b)) made = new Stairs(b, d, depth + 1, g.wood); }
  else for (let n = rnd.int(3) + 2; n > 0 && !made; n--) { const b = ahead(x, y, z, d, 0, 2, 0, 2, n * 5); if (free(b)) made = new Corridor(b, d, depth + 1, g.wood, rnd, n); }
  if (!made) return null; g.list.push(made); made.grow(g); return made;
}

/** доски, столб, забор и что из этого не трогаем — одни на все части из этого дерева */
const KITS = new Map<string, { planks: string, log: string, fence: string, own: Set<string> }>();
function kit(wood: string) { let k = KITS.get(wood); if (!k) { const [planks, log, fence] = ['planks', 'log', 'fence'].map(n => state(wood + '_' + n)); KITS.set(wood, k = { planks, log, fence, own: new Set([planks, log, fence, 'minecraft:iron_chain'].map(id)) }); } return k; }

abstract class Shaft extends Built {
  protected depth: number; protected wood: string; protected planks: string; protected log: string; protected fence: string; private own: Set<string>;
  constructor(b: Box, d: Dir | null, depth: number, wood: string) {
    super(0, 0, 0, 1, 1, 1, d); this.box = b; this.depth = depth; this.wood = wood;
    const k = kit(wood); this.planks = k.planks; this.log = k.log; this.fence = k.fence; this.own = k.own;
  }
  abstract grow(g: Dig): void;
  abstract carve(w: Site, rnd: GameRandom, c: Box): void;
  move(dy: number) { this.box[1] += dy; this.box[4] += dy; }
  /** крепления и доски других частей не трогаем (canBeReplaced) */
  override put(w: Site, c: Box, s: string | null, x: number, y: number, z: number) { if (!this.own.has(id(this.look(w, c, x, y, z)))) super.put(w, c, s, x, y, z); }
  place(w: Site, rnd: GameRandom, c: Box) { if (!this.flooded(w, c)) this.carve(w, rnd, c); }
  /** вода или лава на стенках коробки, расширенной на блок, — в пределах чанка */
  private flooded(w: Site, c: Box) {
    const b = this.box, [x0, y0, z0] = [0, 1, 2].map(i => Math.max(b[i] - 1, c[i])), [x1, y1, z1] = [3, 4, 5].map(i => Math.min(b[i] + 1, c[i])), wet = (x: number, y: number, z: number) => LIQUID.test(w.get(x, y, z) ?? '');
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (wet(x, y0, z) || wet(x, y1, z)) return true;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (wet(x, y, z0) || wet(x, y, z1)) return true;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) if (wet(x0, y, z) || wet(x1, y, z)) return true;
    return false;
  }
  /** под землёй ли клетка над этой (isInterior) */
  protected covered(w: Site, c: Box, x: number, y: number, z: number) { const p = this.at(x, y + 1, z); return inside(c, ...p) && p[1] < w.height(p[0], p[2], 'floor'); }
  /** доска в пол, где опоры нет (setPlanksBlock) */
  protected board(w: Site, c: Box, x: number, y: number, z: number) { if (!this.covered(w, c, x, y, z)) return; const p = this.at(x, y, z); if (!firm(w.get(...p), 'up')) w.set(...p, this.planks); }
}

class Corridor extends Shaft {
  private n: number; private rails: boolean; private spiders: boolean; /** где уже стоит рассадник: части — одни на все чанки, а чанки друг о друге не знают */ private nest: Site | null = null;
  constructor(b: Box, d: Dir, depth: number, wood: string, rnd: GameRandom, n: number) { super(b, d, depth, wood); this.n = n; this.rails = rnd.int(3) === 0; this.spiders = !this.rails && rnd.int(23) === 0; }
  grow(g: Dig) {
    const { rnd } = g, [x0, y0, z0, x1, , z1] = this.box, d = this.dir!, end = rnd.int(4), alongZ = d === 'north' || d === 'south', y = y0 - 1 + rnd.int(3);
    if (end <= 1) dig(g, ...onward(this.box, d, y), d, this.depth); // дальше прямо или в сторону от дальнего конца
    else if (alongZ) dig(g, end === 2 ? x0 - 1 : x1 + 1, y, d === 'north' ? z0 : z1 - 3, end === 2 ? 'west' : 'east', this.depth);
    else dig(g, d === 'west' ? x0 : x1 - 3, y, end === 2 ? z0 - 1 : z1 + 1, end === 2 ? 'north' : 'south', this.depth);
    if (this.depth >= DEEP) return;
    if (alongZ) for (let z = z0 + 3; z + 3 <= z1; z += 5) { const k = rnd.int(5); if (k === 0) dig(g, x0 - 1, y0, z, 'west', this.depth + 1); else if (k === 1) dig(g, x1 + 1, y0, z, 'east', this.depth + 1); }
    else for (let x = x0 + 3; x + 3 <= x1; x += 5) { const k = rnd.int(5); if (k === 0) dig(g, x, y0, z0 - 1, 'north', this.depth + 1); else if (k === 1) dig(g, x, y0, z1 + 1, 'south', this.depth + 1); }
  }
  carve(w: Site, rnd: GameRandom, c: Box) {
    const len = this.n * 5 - 1, web = state('cobweb'), chance = (p: number) => rnd.float() < f32(p), some = (p: number, y0: number, y1: number, s: string, covered: boolean) => {
      for (let y = y0; y <= y1; y++) for (let x = 0; x <= 2; x++) for (let z = 0; z <= len; z++) if (!(rnd.float() > f32(p)) && (!covered || this.covered(w, c, x, y, z))) this.put(w, c, s, x, y, z); };
    this.fill(w, c, 0, 0, 0, 2, 1, len, CAVE); some(.8, 2, 2, CAVE, false); if (this.spiders) some(.6, 0, 1, web, true);
    for (let i = 0; i < this.n; i++) {
      const z = 2 + i * 5; this.support(w, rnd, c, z);
      for (const [far, p] of [[1, .1], [2, .05]]) for (const s of [-1, 1]) for (const x of [0, 2]) if (this.covered(w, c, x, 2, z + s * far) && chance(p) && this.walled(w, c, x, 2, z + s * far)) this.put(w, c, web, x, 2, z + s * far);
      if (rnd.int(100) === 0) this.cart(w, rnd, c, 2, z - 1); if (rnd.int(100) === 0) this.cart(w, rnd, c, 0, z + 1);
      if (this.spiders && this.nest !== w) { const at = z - 1 + rnd.int(3), p = this.at(1, 0, at); if (inside(c, ...p) && this.covered(w, c, 1, 0, at)) { this.nest = w; w.set(...p, state('spawner')); w.data.set(p.join(), { id: 'minecraft:mob_spawner', spawn: 'cave_spider' }); } }
    }
    for (let x = 0; x <= 2; x++) for (let z = 0; z <= len; z++) this.board(w, c, x, -1, z);
    for (const z of this.n > 1 ? [2, len - 2] : [2]) for (const x of [0, 2]) if (id(this.look(w, c, x, -1, z)) === id(this.planks)) this.hold(w, c, x, -1, z);
    if (this.rails) for (let z = 0; z <= len; z++) if (opaque(this.look(w, c, 1, -1, z)) && chance(this.covered(w, c, 1, 0, z) ? .7 : .9)) this.put(w, c, state('rail', { shape: 'north_south' }), 1, 0, z);
  }
  /** подпорка с балкой, если над ней сплошной потолок; изредка факелы */
  private support(w: Site, rnd: GameRandom, c: Box, z: number) {
    for (let x = 0; x <= 2; x++) if (!this.look(w, c, x, 3, z)) return;
    this.fill(w, c, 0, 0, z, 0, 1, z, state(this.wood + '_fence', { west: 'true' })); this.fill(w, c, 2, 0, z, 2, 1, z, state(this.wood + '_fence', { east: 'true' }));
    if (rnd.int(4) === 0) { this.put(w, c, this.planks, 0, 2, z); this.put(w, c, this.planks, 2, 2, z); return; }
    this.fill(w, c, 0, 2, z, 2, 2, z, this.planks);
    if (rnd.float() < f32(.05)) this.put(w, c, state('wall_torch', { facing: 'south' }), 1, 2, z - 1); if (rnd.float() < f32(.05)) this.put(w, c, state('wall_torch', { facing: 'north' }), 1, 2, z + 1);
  }
  /** паутине нужны хотя бы две твёрдые стороны рядом */
  private walled(w: Site, c: Box, x: number, y: number, z: number) { const p = this.at(x, y, z); let n = 0; for (const [d, [dx, dy, dz]] of ALL) { const q: [number, number, number] = [p[0] + dx, p[1] + dy, p[2] + dz]; if (inside(c, ...q) && firm(w.get(...q), BACK[d])) n++; } return n >= 2; }
  /** вагонетка с сундуком на рельсе (createChest) */
  private cart(w: Site, rnd: GameRandom, c: Box, x: number, z: number) {
    const p = this.at(x, 0, z); if (!inside(c, ...p) || w.get(...p) || !w.get(p[0], p[1] - 1, p[2])) return;
    this.put(w, c, state('rail', { shape: rnd.bool() ? 'north_south' : 'east_west' }), x, 0, z); w.mobs.push({ type: 'chest_minecart', x: p[0] + .5, y: p[1] + .5, z: p[2] + .5, yaw: 0, loot: { table: LOOT, seed: String(rnd.long()) } });
  }
  /** пол над пустотой: столб до твёрдого (до 20 вниз) или цепи к потолку (до 50 вверх) — что ближе */
  private hold(w: Site, c: Box, x: number, y: number, z: number) {
    const [px, py, pz] = this.at(x, y, z), get = (h: number) => w.get(px, h, pz);
    for (let n = 1, below = true, above = true; below || above; n++) {
      if (below) { const s = get(py - n), empty = loose(s) && id(s) !== 'minecraft:lava'; if (!empty && firm(s, 'up')) { for (let h = py - n + 1; h < py; h++) w.set(px, h, pz, this.log); return; } below = n <= 20 && empty && py - n > w.land.min; }
      if (above) { const s = get(py + n), empty = loose(s); if (!empty && firm(s, 'down', 'center') && !/_fence_gate\b/.test(s!) && !falls(s)) { w.set(px, py + 1, pz, this.fence); for (let h = py + 2; h < py + n; h++) w.set(px, h, pz, state('iron_chain')); return; } above = n <= 50 && empty; }
    }
  }
}

class Crossing extends Shaft {
  private from: Dir; private two: boolean;
  constructor(b: Box, d: Dir, depth: number, wood: string) { super(b, null, depth, wood); this.from = d; this.two = b[4] - b[1] > 2; }
  grow(g: Dig) {
    const [x0, y0, z0, x1, , z1] = this.box, go = (d: Dir, y: number) => dig(g, ...({ north: [x0 + 1, y, z0 - 1], south: [x0 + 1, y, z1 + 1], west: [x0 - 1, y, z0 + 1], east: [x1 + 1, y, z0 + 1] } as Record<Dir, [number, number, number]>)[d], d, this.depth);
    for (const d of { north: ['north', 'west', 'east'], south: ['south', 'west', 'east'], west: ['north', 'south', 'west'], east: ['north', 'south', 'east'] }[this.from] as Dir[]) go(d, y0);
    if (this.two) for (const d of ['north', 'west', 'east', 'south'] as Dir[]) if (g.rnd.bool()) go(d, y0 + 4);
  }
  carve(w: Site, _: GameRandom, c: Box) {
    const [x0, y0, z0, x1, y1, z1] = this.box, plus = (a: number, b: number) => { this.fill(w, c, x0 + 1, a, z0, x1 - 1, b, z1, CAVE); this.fill(w, c, x0, a, z0 + 1, x1, b, z1 - 1, CAVE); };
    if (this.two) { plus(y0, y0 + 2); plus(y1 - 2, y1); this.fill(w, c, x0 + 1, y0 + 3, z0 + 1, x1 - 1, y0 + 3, z1 - 1, CAVE); } else plus(y0, y1);
    for (const x of [x0 + 1, x1 - 1]) for (const z of [z0 + 1, z1 - 1]) if (this.look(w, c, x, y1 + 1, z)) this.fill(w, c, x, y0, z, x, y1, z, this.planks);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) this.board(w, c, x, y0 - 1, z);
  }
}

class Stairs extends Shaft {
  grow(g: Dig) { dig(g, ...onward(this.box, this.dir!, this.box[1]), this.dir!, this.depth); }
  carve(w: Site, _: GameRandom, c: Box) {
    this.fill(w, c, 0, 5, 0, 2, 7, 1, CAVE); this.fill(w, c, 0, 0, 7, 2, 2, 8, CAVE);
    for (let i = 0; i < 5; i++) this.fill(w, c, 0, 5 - i - (i < 4 ? 1 : 0), 2 + i, 2, 7 - i, 2 + i, CAVE);
  }
}
/** вход следующей части за дальним концом этой */
const onward = ([x0, , z0, x1, , z1]: Box, d: Dir, y: number): [number, number, number] => [d === 'west' ? x0 - 1 : d === 'east' ? x1 + 1 : x0, y, d === 'north' ? z0 - 1 : d === 'south' ? z1 + 1 : z0];

class Room extends Shaft {
  private doors: Box[] = [];
  /** верх всей шахты, если ей положено быть под землёй: вылезла наружу — земля тонкая */
  crest = -Infinity;
  constructor(rnd: GameRandom, x: number, z: number, wood: string) { super([x, 50, z, x + 7 + rnd.int(6), 54 + rnd.int(6), z + 7 + rnd.int(6)], null, 0, wood); }
  grow(g: Dig) {
    const { rnd } = g, [x0, y0, z0, x1, y1, z1] = this.box, high = Math.max(1, y1 - y0 - 3);
    for (const [d] of OUT) { const wide = d === 'north' || d === 'south' ? x1 - x0 + 1 : z1 - z0 + 1;
      for (let at = 0; at < wide; at += 4) { at += rnd.int(wide); if (at + 3 > wide) break;
        const y = y0 + rnd.int(high) + 1, b = dig(g, d === 'west' ? x0 - 1 : d === 'east' ? x1 + 1 : x0 + at, y, d === 'north' ? z0 - 1 : d === 'south' ? z1 + 1 : z0 + at, d, 0)?.box; if (!b) continue;
        this.doors.push(d === 'north' ? [b[0], b[1], z0, b[3], b[4], z0 + 1] : d === 'south' ? [b[0], b[1], z1 - 1, b[3], b[4], z1] : d === 'west' ? [x0, b[1], b[2], x0 + 1, b[4], b[5]] : [x1 - 1, b[1], b[2], x1, b[4], b[5]]); } }
  }
  override move(dy: number) { super.move(dy); for (const b of this.doors) { b[1] += dy; b[4] += dy; } }
  carve(w: Site, _: GameRandom, c: Box) {
    const [x0, y0, z0, x1, y1, z1] = this.box; if (this.crest >= w.height(x0, z0, 'floor')) w.cut = true; this.fill(w, c, x0, y0 + 1, z0, x1, Math.min(y0 + 3, y1), z1, CAVE);
    for (const b of this.doors) this.fill(w, c, b[0], b[4] - 2, b[2], b[3], b[4], b[5], CAVE);
    const sx = x1 - x0 + 1, sy = y1 - y0 - 3, sz = z1 - z0 + 1, cx = f32(x0 + sx / 2), cz = f32(z0 + sz / 2), sq = (v: number) => f32(v * v); // купол (generateUpperHalfSphere)
    for (let y = y0 + 4; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++)
      if (f32(f32(sq(f32(f32(x - cx) / (sx / 2))) + sq(f32((y - y0 - 4) / sy))) + sq(f32(f32(z - cz) / (sz / 2)))) <= f32(1.05)) this.put(w, c, CAVE, x, y, z);
  }
}

/** MineshaftStructure: собрать на высоте 50, потом опустить под море или — в пустошах — поднять к поверхности. В редакторе «море» — верх
 *  земли: шахта помещается под ней, если земли хватает */
export const mineshaft = (mesa: boolean) => (rnd: GameRandom, cx: number, cz: number, _t: unknown, _s: bigint, land?: Land): Piece[] => {
  rnd.double(); const g: Dig = { list: [], rnd, wood: mesa ? 'dark_oak' : 'oak' }, room = new Room(rnd, cx + 2, cz + 2, g.wood); g.list.push(room); room.grow(g);
  if (!land) return g.list;
  const low = Math.min(...g.list.map(p => p.box[1])), top = Math.max(...g.list.map(p => p.box[4])), mid = (i: number) => { const a = Math.min(...g.list.map(p => p.box[i])), b = Math.max(...g.list.map(p => p.box[i + 3])); return a + (b - a + 1 >> 1); };
  const face = Math.max(land.top(mid(0), mid(2)) + 1, land.empty), sea = land.sea ?? (mesa ? face - 20 : face); let dy: number;
  if (mesa) dy = (face <= sea ? sea : sea + rnd.int(face - sea + 1)) - mid(1);
  else { let y = top - low + 1 + (land.low ?? land.min); if (y < sea - 10) y += rnd.int(sea - 10 - y); dy = y - top; room.crest = y; }
  for (const p of g.list) p.move(dy); return g.list;
};
