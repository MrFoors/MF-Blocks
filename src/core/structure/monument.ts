// Подводная крепость (OceanMonumentPieces): снаружи — ступенчатые стены 58×58, внутри — сетка комнат 5×5 в три этажа, между которыми закрыто
// всё, без чего ещё можно дойти от входа. Правая половина — зеркало левой, комнаты тоже почти все зеркальные: рисуем часть, остальное отражаем.
import type { GameRandom } from '../random.ts';
import { Built, HORIZONTAL, cross, type Dir, type Piece } from './piece.ts';
import type { Box, Site } from './site.ts';

const M = 'minecraft:', WATER = M + 'water[level=0]', KEEP = /^minecraft:(water|ice|packed_ice|blue_ice)\b/;
/** L — кирпичи, G — призмарин, B — тёмный, S — фонарь, A — золото; W — вода вместо того, что стоит */
const BLOCK: Record<string, string> = { L: M + 'prismarine_bricks', G: M + 'prismarine', B: M + 'dark_prismarine', S: M + 'sea_lantern', A: M + 'gold_block' };
type Spot = [x: number, y: number, z: number]; type Move = (x: number, y: number, z: number) => Spot;

/** кисть: рисует коробки в координатах части, только внутри чанка; move — сдвиг, поворот к стене или зеркало */
class Pen {
  readonly p: Built; readonly w: Site; readonly c: Box; private move: Move;
  constructor(p: Built, w: Site, c: Box, move: Move = (x, y, z) => [x, y, z]) { this.p = p; this.w = w; this.c = c; this.move = move; }
  on(m: Move) { return new Pen(this.p, this.w, this.c, (x, y, z) => this.move(...m(x, y, z))); }
  private each(f: (x: number, y: number, z: number) => void, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const a = this.p.at(...this.move(x0, y0, z0)), b = this.p.at(...this.move(x1, y1, z1)), lo = (i: number) => Math.max(this.c[i], Math.min(a[i], b[i])), hi = (i: number) => Math.min(this.c[i + 3], Math.max(a[i], b[i]));
    for (let y = lo(1); y <= hi(1); y++) for (let x = lo(0); x <= hi(0); x++) for (let z = lo(2); z <= hi(2); z++) f(x, y, z);
  }
  box(s: string, x0: number, y0: number, z0: number, x1 = x0, y1 = y0, z1 = z0) {
    const w = this.w; if (s !== 'W') return this.each((x, y, z) => w.set(x, y, z, BLOCK[s] ?? s), x0, y0, z0, x1, y1, z1); const sea = w.land.sea ?? 63;
    this.each((x, y, z) => { if (!KEEP.test(w.get(x, y, z) ?? '')) w.set(x, y, z, y >= sea ? null : WATER); }, x0, y0, z0, x1, y1, z1);
  }
  /** потолок: только там, где вода */
  lid(y: number, x0: number, z0: number, x1: number, z1: number) { this.each((x, y, z) => { if (this.w.get(x, y, z) === WATER) this.w.set(x, y, z, BLOCK.G); }, x0, y, z0, x1, y, z1); }
  /** список «блок x y z [x y z]»; mx, mz — и отражения: x → mx − x, z → mz − z */
  draw(list: string, mx?: number, mz?: number) {
    for (const one of list.split(',')) { const [s, ...n] = one.trim().split(' '), v = n.map(Number); if (v.length === 3) v.push(...v);
      for (const a of mx === undefined ? [0] : [0, 1]) for (const b of mz === undefined ? [0] : [0, 1]) this.on((x, y, z) => [a ? mx! - x : x, y, b ? mz! - z : z]).box(s, v[0], v[1], v[2], v[3], v[4], v[5]); }
  }
  /** стены одним слоем: от 0 до x и от 0 до z */
  ring(s: string, y: number, x: number, z: number) { this.box(s, 0, y, 0, 0, y, z); this.box(s, x, y, 0, x, y, z); this.box(s, 1, y, 0, x - 1, y, 0); this.box(s, 1, y, z, x - 1, y, z); }
  /** задевает ли чанк этот прямоугольник: стены рисуются только тогда, даже если торчат за него */
  near(x0: number, z0: number, x1: number, z1: number) { const a = this.p.at(x0, 0, z0), b = this.p.at(x1, 0, z1), c = this.c; return Math.max(a[0], b[0]) >= c[0] && Math.min(a[0], b[0]) <= c[3] && Math.max(a[2], b[2]) >= c[2] && Math.min(a[2], b[2]) <= c[5]; }
}

// ─── комнаты: сетка и проходы ───
const [DOWN, UP, NORTH, SOUTH, WEST, EAST] = [0, 1, 2, 3, 4, 5], SIDES = [SOUTH, NORTH, WEST, EAST];
/** комната сетки: соседи по шести сторонам и куда открыт проход; busy — уже в какой-то части */
class Cell { readonly n: number; to: (Cell | undefined)[] = []; open: boolean[] = []; busy = false; door = false; private seen = 0;
  constructor(n: number) { this.n = n; }
  link(d: number, o: Cell) { this.to[d] = o; o.to[d ^ 1] = this; }
  ready() { for (let i = 0; i < 6; i++) this.open[i] = !!this.to[i]; }
  /** можно ли дойти до входа; k — номер обхода */
  out(k: number): boolean { if (this.door) return true; this.seen = k; for (let i = 0; i < 6; i++) { const o = this.to[i]; if (o && this.open[i] && o.seen !== k && o.out(k)) return true; } return false; }
  get ways() { return this.open.filter(Boolean).length; }
  /** свободна соседняя, и туда есть проход */
  free(d: number) { return !!this.open[d] && !this.to[d]!.busy; }
}
const at = (x: number, y: number, z: number) => y * 25 + z * 5 + x;
/** все комнаты в случайном порядке, с закрытыми лишними проходами */
function maze(rnd: GameRandom) {
  const g: (Cell | undefined)[] = Array(75), extra = [1003, 1001, 1002].map(n => new Cell(n)), [roof, left, right] = extra;
  for (let y = 0; y < 3; y++) for (let x = y === 2 ? 1 : 0; x < (y === 2 ? 4 : 5); x++) for (let z = 0; z < (y === 2 ? 2 : 4); z++) g[at(x, y, z)] = new Cell(at(x, y, z));
  for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) { const c = g[at(x, y, z)]; if (c) for (const [d, i, j, k] of [[EAST, x + 1, y, z], [UP, x, y + 1, z], [NORTH, x, y, z + 1]]) { const o = i < 5 && j < 3 && k < 5 ? g[at(i, j, k)] : undefined; if (o) c.link(d, o); } }
  g[at(2, 2, 0)]!.link(UP, roof); g[at(0, 1, 0)]!.link(SOUTH, left); g[at(4, 1, 0)]!.link(SOUTH, right); for (const c of extra) c.busy = true;
  const door = g[at(2, 0, 0)]!, core = g[at(rnd.int(4), 0, 2)]!; door.door = true; for (const a of [core, core.to[EAST]!]) for (const b of [a, a.to[NORTH]!]) b.busy = b.to[UP]!.busy = true;
  const all = g.filter(c => !!c); for (const c of [...all, roof]) c.ready(); for (let i = all.length; i > 1; i--) { const k = rnd.int(i); [all[i - 1], all[k]] = [all[k], all[i - 1]]; }
  let walk = 1; for (const c of all) for (let shut = 0, tries = 0; shut < 2 && tries < 5; tries++) { const d = rnd.int(6), o = c.to[d]; if (!c.open[d] || !o) continue; c.open[d] = o.open[d ^ 1] = false; if (c.out(walk++) && o.out(walk++)) shut++; else c.open[d] = o.open[d ^ 1] = true; }
  return { all, door, core };
}

// ─── части ───
type Draw = (p: Pen, rnd: GameRandom) => void;
/** комната или пристройка: коробка и чем рисовать */
class Room extends Built { private draw: Draw; constructor(dir: Dir, w: number, h: number, d: number, draw: Draw) { super(0, 0, 0, w, h, d, dir); this.draw = draw; } place(w: Site, rnd: GameRandom, c: Box) { this.draw(new Pen(this, w, c), rnd); } }
/** к стене комнаты 8×8: x — вдоль неё, z — от неё внутрь */
const WALL: Record<number, Move> = { [SOUTH]: (x, y, z) => [x, y, z], [NORTH]: (x, y, z) => [x, y, 7 - z], [WEST]: (x, y, z) => [z, y, x], [EAST]: (x, y, z) => [7 - z, y, x] };
const shift = (p: Pen, dx: number, dy: number, dz: number) => p.on((x, y, z) => [x + dx, y + dy, z + dz]);
const doors = (p: Pen, c: Cell, sides = SIDES) => { for (const d of sides) if (c.open[d]) p.on(WALL[d]).draw('W 3 1 0 4 2 0'); };
/** пол комнаты 8×8: на нижнем этаже его нет — там пол самой крепости; с проходом вниз — дыра в рамке */
const floor = (p: Pen, c: Cell) => { if (c.n < 25) return; if (c.open[DOWN]) p.draw('G 0 0 0 2 0 7,G 5 0 0 7 0 7,G 3 0 0 4 0 2,G 3 0 5 4 0 7,L 3 0 2 4 0 2,L 3 0 5 4 0 5,L 2 0 3 2 0 4,L 5 0 3 5 0 4'); else p.draw('G 0 0 0 7 0 7'); };
const layers = (p: Pen, s: string, x: number, z: number) => [...s].forEach((b, i) => p.ring(b, i + 1, x, z));
const boxed = (p: Pen) => { layers(p, 'LBL', 7, 7); p.draw('B 0 1 3 0 2 4', 7); p.draw('B 3 1 0 4 2 0', undefined, 7); };

const entry = (c: Cell): Draw => p => { p.draw('L 0 3 0 2 3 7,L 0 2 0 1 2 7,L 0 1 0 0 1 7,L 1 1 0 2 3 0', 7); p.draw('L 0 1 7 7 3 7'); doors(p, c, [NORTH]); for (const d of [WEST, EAST]) if (c.open[d]) p.on(WALL[d]).draw('W 3 1 0 4 2 1'); };
const treasury: Draw = p => {
  p.lid(8, 1, 0, 14, 14); p.ring('L', 7, 15, 15);
  for (let y = 1; y <= 6; y++) { const s = y === 2 || y === 6 ? 'G' : 'L'; p.draw(`${s} 0 ${y} 0 0 ${y} 1,${s} 0 ${y} 6 0 ${y} 9`, 15, 15); p.draw(`${s} 1 ${y} 0,${s} 6 ${y} 0 9 ${y} 0`, 15); p.draw(`${s} 1 ${y} 15 14 ${y} 15`); }
  p.draw('B 6 3 6 9 6 9,A 7 4 7 8 5 8'); p.draw('S 6 3 6,S 6 6 6,L 5 1 6 5 2 6,L 6 1 5 6 2 5,L 5 2 5 5 6 5,L 5 7 1 5 7 6,L 1 7 5 6 7 5,L 2 1 2 2 1 3,L 3 1 2', 15, 15);
};
/** из одной комнаты: три вида */
const single = (c: Cell, look: number): Draw => (p, rnd) => {
  floor(p, c); if (!c.to[UP]) p.lid(4, 1, 1, 6, 6); const pillar = look !== 0 && rnd.bool() && !c.open[DOWN] && !c.open[UP] && c.ways > 1; // число тратится в каждом чанке
  if (look === 0) { p.draw('L 0 1 0 2 1 2,L 0 3 0 2 3 2,G 0 2 0 0 2 2,G 1 2 0 2 2 0,S 1 2 1', 7, 7); for (const d of SIDES) p.on(WALL[d]).draw(c.open[d] ? 'L 3 3 0 4 3 0' : 'L 3 3 0 4 3 1,G 3 2 0 4 2 0,L 3 1 0 4 1 1'); }
  else if (look === 1) { p.draw('L 2 1 2 2 3 2,S 2 2 2,L 0 1 0 1 3 0,L 0 1 1 0 3 1,G 1 2 0,G 0 2 1', 7, 7); for (const d of SIDES) if (!c.open[d]) p.on(WALL[d]).draw('L 1 3 0 6 3 0,G 1 2 0 6 2 0,L 1 1 0 6 1 0'); }
  else { boxed(p); doors(p, c); }
  if (pillar) p.draw('L 3 1 3 4 1 4,G 3 2 3 4 2 4,L 3 3 3 4 3 4');
};
/** тупик под губками: проход только вниз */
const sponges = (c: Cell): Draw => (p, rnd) => {
  floor(p, c); if (!c.to[UP]) p.lid(4, 1, 1, 6, 6);
  for (let x = 1; x <= 6; x++) for (let z = 1; z <= 6; z++) if (rnd.int(3)) p.box(M + 'wet_sponge', x, rnd.int(4) ? 3 : 2, z, x, 3, z);
  boxed(p); doors(p, c, [SOUTH]);
};
const wide = (c: Cell): Draw => p => { const o = c.to[EAST]!, q = shift(p, 8, 0, 0); floor(q, o); floor(p, c); if (!c.to[UP]) p.lid(4, 1, 1, 7, 6); if (!o.to[UP]) p.lid(4, 8, 1, 14, 6);
  layers(p, 'LGL', 15, 7); p.draw('L 5 1 0 10 1 4,G 6 2 0 9 2 3,L 5 3 0 10 3 4'); p.draw('S 6 2 3', 15); doors(p, c, [SOUTH, NORTH, WEST]); doors(q, o, [SOUTH, NORTH, EAST]); };
const wideTall = (c: Cell): Draw => p => { const o = c.to[EAST]!, a = c.to[UP]!, b = o.to[UP]!, q = shift(p, 8, 0, 0); floor(q, o); floor(p, c); if (!a.to[UP]) p.lid(8, 1, 1, 7, 6); if (!b.to[UP]) p.lid(8, 8, 1, 14, 6);
  layers(p, 'LGLLLGL', 15, 7); p.draw('L 5 7 2 10 7 5'); p.draw('L 2 1 3 2 7 4,L 3 1 2 4 7 2,L 5 1 3 5 3 4,L 5 5 2 5 7 2,L 6 6 2,L 5 4 3 6 4 4,S 5 4 2', 15, 7);
  doors(p, c, [SOUTH, NORTH, WEST]); doors(q, o, [SOUTH, NORTH, EAST]); doors(shift(p, 0, 4, 0), a, [SOUTH, NORTH, WEST]); doors(shift(p, 8, 4, 0), b, [SOUTH, NORTH, EAST]); };
const tall = (c: Cell): Draw => p => { const a = c.to[UP]!; floor(p, c); if (!a.to[UP]) p.lid(8, 1, 1, 6, 6); p.ring('L', 4, 7, 7); p.draw('L 2 4 1 2 4 2,L 1 4 2', 7, 7);
  for (const [o, y] of [[c, 0], [a, 4]] as const) for (const d of SIDES) shift(p, 0, y, 0).on(WALL[d]).draw(o.open[d] ? 'L 2 1 0 2 3 0,L 5 1 0 5 3 0,L 3 3 0 4 3 0' : 'L 0 1 0 7 3 0,G 0 2 0 7 2 0'); };
const long = (c: Cell): Draw => p => { const o = c.to[NORTH]!, q = shift(p, 0, 0, 8); floor(q, o); floor(p, c); if (!c.to[UP]) p.lid(4, 1, 1, 6, 7); if (!o.to[UP]) p.lid(4, 1, 8, 6, 14);
  layers(p, 'LGL', 7, 15); p.draw('L 1 1 1 1 1 2,L 1 3 1 1 3 2,L 2 1 6 2 3 6,L 3 2 6 4 2 6,L 2 2 7 2 2 8,S 2 2 5,L 2 3 5', 7, 15); doors(p, c, [SOUTH, EAST, WEST]); doors(q, o, [NORTH, WEST, EAST]); };
const longTall = (c: Cell): Draw => p => { const o = c.to[NORTH]!, a = c.to[UP]!, b = o.to[UP]!, q = shift(p, 0, 0, 8); floor(q, o); floor(p, c); if (!a.to[UP]) p.lid(8, 1, 1, 6, 7); if (!b.to[UP]) p.lid(8, 1, 8, 6, 14);
  layers(p, 'LGLLLGL', 7, 15); p.draw('B 3 1 7 4 7 8,S 3 2 7 4 2 8,S 3 6 7 4 6 8'); doors(p, c, [SOUTH, EAST, WEST]); doors(q, o, [NORTH, WEST, EAST]); doors(shift(p, 0, 4, 0), a, [SOUTH, EAST, WEST]); doors(shift(p, 0, 4, 8), b, [NORTH, WEST, EAST]);
  for (const [u, v] of [[p, a], [q, b]] as const) for (const d of [WEST, EAST]) if (v.open[d]) u.on(WALL[d]).draw('L 2 4 1 5 4 2,L 2 1 1 2 3 1,L 5 1 1 5 3 1'); }; // балкон у верхнего прохода

const elder = (p: Pen, x: number, y: number, z: number) => { const [a, b, d] = p.p.at(x, y, z), c = p.c; if (a >= c[0] && a <= c[3] && d >= c[2] && d <= c[5]) p.w.mobs.push({ type: 'elder_guardian', x: a + .5, y: b, z: d + .5, yaw: 0 }); };
const wing = (look: number): Draw => p => {
  if (look) { p.draw('L 9 3 18 13 3 20,L 7 3 7 15 3 14,L 9 0 18 9 2 18,L 9 4 20 9 6 20,S 9 5 20,L 10 0 10 10 6 10,L 10 0 12 10 6 12,S 10 0 10,S 10 0 12,S 10 4 10,S 10 4 12,L 8 0 7 8 2 7,L 8 0 14 8 2 14,B 8 3 8 8 3 13', 22); elder(p, 11, 5, 13); return; }
  for (let i = 0; i < 4; i++) p.box('L', 10 - i, 3 - i, 20 - i, 12 + i, 3 - i, 20);
  p.draw('L 7 0 6 15 0 16,L 9 0 5 13 0 5,B 10 0 7 12 0 7'); p.draw('L 6 0 6 6 3 20,L 7 1 7 7 1 20,L 7 1 6 9 3 6,L 8 1 7 9 1 7,B 8 0 10 8 0 12,S 6 3 9,S 6 3 12,S 6 3 15,S 6 3 18,S 10 0 10,S 10 0 12,S 8 3 6,L 9 7 20,L 6 0 21 7 4 21', 22);
  p.draw('L 4 0 4 4 2 4,S 4 1 4', 22, 22); elder(p, 11, 2, 16);
};
const attic: Draw = p => {
  p.draw('L 2 -1 2 11 -1 11,G 2 -1 0 11 -1 1,G 2 -1 12 11 -1 13'); p.draw('G 0 -1 0 1 -1 11', 13); p.ring('L', 0, 13, 13); p.draw('S 0 0 2,S 0 0 5,S 0 0 8,S 0 0 11,S 2 0 0,S 5 0 0', 13);
  p.draw('L 4 0 9 9 0 11'); p.draw('L 2 0 3 4 0 9,L 5 0 8,L 3 0 10,B 3 0 3 3 0 7,L 3 0 2 3 2 2,L 3 0 5 3 2 5,L 3 0 8 3 2 8,L 5 0 10 5 2 10', 13); p.draw('B 6 0 10 7 0 10,B 6 -1 7 7 -1 8,W 6 -1 3 7 -1 4'); elder(p, 6, 1, 6);
};

/** вся крепость — одна часть; комнаты и пристройки — внутри неё */
class Monument extends Built {
  readonly rooms: Room[] = [];
  constructor(rnd: GameRandom, x: number, z: number) {
    super(x - 29, 39, z - 29, 58, 23, 58, HORIZONTAL[rnd.int(4)]); const { all, door, core } = maze(rnd), dir = this.dir!, [ox, oy, oz] = this.at(9, 0, 22); door.busy = true;
    const add = (c: Cell, w: number, h: number, d: number, draw: Draw) => { const r = new Room(dir, w * 8, h * 4, d * 8, draw), i = c.n % 5 * 8, j = Math.floor(c.n / 5) % 5, y = oy + Math.floor(c.n / 25) * 4, k = dir === 'north' || dir === 'west' ? 1 - (j + d) * 8 : j * 8, [a, b] = dir === 'north' || dir === 'south' ? [i, k] : [k, i]; const q = r.box; r.box = [q[0] + a + ox, q[1] + y, q[2] + b + oz, q[3] + a + ox, q[4] + y, q[5] + b + oz]; this.rooms.push(r); };
    const take = (...l: Cell[]) => l.forEach(c => { c.busy = true; });
    add(door, 1, 1, 1, entry(door)); add(core, 2, 2, 2, treasury);
    for (const c of all) { if (c.busy) continue; const e = c.free(EAST) ? c.to[EAST]! : null, n = c.free(NORTH) ? c.to[NORTH]! : null, u = c.free(UP) ? c.to[UP]! : null; // сначала большие
      if (e && u && e.free(UP)) { take(c, e, u, e.to[UP]!); add(c, 2, 2, 1, wideTall(c)); } else if (n && u && n.free(UP)) { take(c, n, u, n.to[UP]!); add(c, 1, 2, 2, longTall(c)); }
      else if (n) { take(c, n); add(c, 1, 1, 2, long(c)); } else if (e) { take(c, e); add(c, 2, 1, 1, wide(c)); } else if (u) { take(c, u); add(c, 1, 2, 1, tall(c)); }
      else { take(c); add(c, 1, 1, 1, SIDES.some(d => c.open[d]) || c.open[UP] ? single(c, rnd.int(3)) : sponges(c)); } }
    const v = rnd.int32(), side = (draw: Draw, a: Spot, b: Spot) => { const r = new Room(dir, 1, 1, 1, draw), p = this.at(...a), q = this.at(...b); r.box = [0, 1, 2].map(i => Math.min(p[i], q[i])).concat([0, 1, 2].map(i => Math.max(p[i], q[i]))) as Box; this.rooms.push(r); };
    side(wing(v & 1), [1, 1, 1], [23, 8, 21]); side(wing(v + 1 & 1), [34, 1, 1], [56, 8, 21]); side(attic, [22, 13, 22], [35, 17, 35]);
  }
  place(w: Site, rnd: GameRandom, c: Box) {
    const p = new Pen(this, w, c), four = [0, 1, 2, 3], steps = (q: Pen, n: number, f: (i: number) => string, mx?: number, mz?: number) => { for (let i = 0; i < n; i++) q.draw(f(i), mx, mz); };
    /** левая сторона и её зеркало; near — какие прямоугольники должен задеть чанк */
    const both = (a: [number, number, number, number], b: [number, number, number, number], f: (q: Pen) => void) => { if (p.near(...a)) f(p); if (p.near(...b)) f(p.on((x, y, z) => [57 - x, y, z])); };
    p.box('W', 0, 0, 0, 58, Math.max(w.land.sea ?? 63, 64) - this.box[1], 58);
    both([0, 0, 23, 20], [33, 0, 56, 20], q => { q.draw('G 0 0 0 24 0 20,W 0 1 0 24 10 20'); steps(q, 4, i => `L ${i} ${i + 1} ${i} ${i} ${i + 1} 20,L ${i + 7} ${i + 5} ${i + 7} ${i + 7} ${i + 5} 20,L ${i + 1} ${i + 1} ${i} ${23 - i} ${i + 1} ${i},L ${i + 8} ${i + 5} ${i + 7} ${16 - i} ${i + 5} ${i + 7}`, 24);
      q.draw('G 4 4 4 6 4 20', 24); q.draw('G 7 4 4 17 4 6,G 11 8 11 13 8 20,L 12 9 12,L 12 9 15,L 12 9 18,L 19 5 5'); steps(q, 6, i => `L 5 5 ${5 + i * 3}`); steps(q, 5, i => `L 19 5 ${7 + i * 3}`); steps(q, 4, i => `L ${8 + i * 3} 5 5`); q.draw('G 11 1 12 13 7 12,G 12 1 11 12 7 13'); });
    if (p.near(22, 5, 35, 17)) { p.draw('W 25 0 0 32 8 20'); for (const i of four) { const z = 5 + i * 4; p.draw(`L 24 2 ${z} 24 4 ${z},L 22 4 ${z} 23 4 ${z},L 25 5 ${z},L 26 6 ${z},S 26 5 ${z}`, 57); p.draw(`G 27 6 ${z} 30 6 ${z}`); } }
    if (p.near(15, 20, 42, 21)) { p.draw('G 15 0 21 42 0 21,W 26 1 21 31 3 21,G 21 12 21 36 12 21,G 17 11 21 40 11 21,G 16 10 21 41 10 21,G 15 7 21 42 9 21,G 16 6 21 41 6 21,G 17 5 21 40 5 21,G 21 4 21 36 4 21');
      p.draw('G 22 3 21 26 3 21,G 23 2 21 25 2 21,L 28 4 20 28 4 21,L 27 3 21,L 26 2 21,L 25 1 21,B 28 12 21', 57); steps(p, 7, i => `B ${28 - i} ${6 + i} 21`, 57); steps(p, 4, i => `B ${28 - i} ${9 + i} 21`, 57); steps(p, 3, i => `B ${22 - i * 2} 8 21 ${22 - i * 2} 9 21`, 57);
      p.draw('W 15 13 21 42 15 21'); p.draw('W 15 1 21 15 6 21,W 16 1 21 16 5 21,W 17 1 21 20 4 21,W 21 1 21 21 3 21,W 22 1 21 22 2 21,W 23 1 21 24 1 21', 57); }
    if (p.near(21, 21, 36, 36)) { p.draw('G 21 0 22 36 0 36,W 21 1 22 36 23 36'); steps(p, 4, i => `L ${21 + i} ${13 + i} ${21 + i} ${36 - i} ${13 + i} ${21 + i},L ${21 + i} ${13 + i} ${21 + i} ${21 + i} ${13 + i} ${36 - i}`, 57, 57);
      p.draw('G 25 16 25 32 16 32'); p.draw('L 25 17 25 25 19 25,L 26 20 26,L 27 21 27,S 27 20 27,G 28 21 27,G 27 21 28', 57, 57); }
    both([0, 21, 6, 58], [51, 21, 58, 58], q => { q.draw('G 0 0 21 6 0 57,W 0 1 21 6 7 57,G 4 4 21 6 4 53'); steps(q, 4, i => `L ${i} ${i + 1} 21 ${i} ${i + 1} ${57 - i}`); steps(q, 10, i => `L 5 5 ${23 + i * 3}`); q.draw('L 5 5 52,G 4 1 52 6 3 52,G 5 1 51 5 3 53'); });
    if (p.near(0, 51, 57, 57)) { p.draw('G 7 0 51 50 0 57,W 7 1 51 50 10 57'); steps(p, 4, i => `L ${i + 1} ${i + 1} ${57 - i} ${56 - i} ${i + 1} ${57 - i}`); }
    both([7, 21, 13, 50], [44, 21, 50, 54], q => { q.draw('G 7 0 21 13 0 50,W 7 1 21 13 10 50,G 11 8 21 13 8 53'); steps(q, 4, i => `L ${i + 7} ${i + 5} 21 ${i + 7} ${i + 5} 54`); steps(q, 9, i => `L 12 9 ${21 + i * 3}`); });
    if (p.near(8, 44, 49, 54)) { p.draw('G 14 0 44 43 0 50,W 14 1 44 43 10 50'); steps(p, 12, i => `L ${12 + i * 3} 9 45,L ${12 + i * 3} 9 52`); for (const x of [12, 18, 24]) p.draw(`L ${x} 9 47,L ${x} 10 45 ${x} 10 46,L ${x} 11 47,L ${x} 12 48`, 57, 97);
      steps(p, 3, i => `G ${8 + i} ${5 + i} 54 ${49 - i} ${5 + i} 54`); p.draw('L 11 8 54 46 8 54,G 14 8 44 43 8 53'); }
    both([14, 21, 20, 43], [37, 21, 43, 43], q => { q.draw('G 14 0 21 20 0 43,W 14 1 22 20 14 43,G 18 12 22 20 12 39,L 18 12 21 20 12 21'); steps(q, 4, i => `L ${i + 14} ${i + 9} 21 ${i + 14} ${i + 9} ${43 - i}`); steps(q, 6, i => `L 19 13 ${23 + i * 3}`); });
    if (p.near(15, 37, 42, 43)) { p.draw('G 21 0 37 36 0 43,W 21 1 37 36 14 43,G 21 12 37 36 12 39'); steps(p, 4, i => `L ${15 + i} ${i + 9} ${43 - i} ${42 - i} ${i + 9} ${43 - i}`); steps(p, 6, i => `L ${21 + i * 3} 13 38`); }
    // опоры 4×4 по краю до дна; спереди посередине — вход
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if ((i % 6 === 0 || j % 6 === 0) && !(i === 3 && !j)) for (let a = i * 9; a < i * 9 + 4; a++) for (let b = j * 9; b < j * 9 + 4; b++) { p.box('L', a, 0, b); this.down(w, c, BLOCK.L, a, -1, b); }
    for (let i = 0; i < 5; i++) { p.draw(`W ${-1 - i} ${i * 2} ${-1 - i} ${-1 - i} 23 ${58 + i}`, 57); p.box('W', -i, i * 2, -1 - i, 57 + i, 23, -1 - i); p.box('W', -i, i * 2, 58 + i, 57 + i, 23, 58 + i); } // вокруг расчищено воронкой
    for (const r of this.rooms) if (cross(r.box, c)) r.place(w, rnd, c);
  }
}
/** x, z — угол чанка */
export const monument = (rnd: GameRandom, x: number, z: number): Piece[] => [new Monument(rnd, x, z)];
