// Лесной особняк (WoodlandMansionPieces): планировку придумывает код — сетка 11×11 клеток по 8 блоков, — а стены, полы, крыша и комнаты — шаблоны.
// План общий у первых двух этажей, третий — меньше и растёт от лестницы. Дальше стены обходом по краю, крыша, коридоры и комнаты по этажам.
import type { GameRandom } from '../random.ts';
import type { Piece } from './piece.ts';
import { legacyAt } from './random.ts';
import { rotate, type Mirror } from './turn.ts';
import { fluid, state, type Box, type Land, type Site } from './site.ts';
import { boxOf, stamp, type Template } from './template.ts';

type Pos = [number, number, number];
const ZERO: Pos = [0, 0, 0], DIR = 'woodland_mansion/', upTo = (n: string, k: number) => Array.from({ length: k }, (_, i) => n + (i + 1));
/** шаблоны игры: всё, что может понадобиться */
export const MANSION = ['entrance', 'wall_flat', 'wall_window', 'wall_corner', 'corridor_floor', 'carpet_north', 'carpet_east', 'carpet_south_1', 'carpet_south_2', 'carpet_west_1', 'carpet_west_2', 'indoors_wall_1', 'indoors_wall_2', 'indoors_door_1', 'indoors_door_2',
  'roof', 'roof_front', 'roof_corner', 'roof_inner_corner', 'small_wall', 'small_wall_corner', ...upTo('1x1_a', 5), ...upTo('1x1_as', 4), ...upTo('1x1_b', 5), ...upTo('1x2_a', 9), ...upTo('1x2_b', 5), ...upTo('1x2_c', 4), '1x2_c_stairs', ...upTo('1x2_d', 5), '1x2_d_stairs', ...upTo('1x2_s', 2), '1x2_se1', ...upTo('2x2_a', 4), ...upTo('2x2_b', 5), '2x2_s1'].map(n => DIR + n);

// ─── план ───
// стороны на плане: север, восток, юг, запад; UP — комната есть, а двери нет (тайная), NONE — не главная клетка комнаты
const [N, E, S, W, UP, NONE] = [0, 1, 2, 3, 4, 5], SIDES = [N, E, S, W], DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], RANDOM_SIDE = [S, W, N, E], SIZE = 11;
const [FREE, HALL, ROOM, START, SHUT] = [0, 1, 2, 3, 5];
/** комната на плане: номер и что это за клетка */
const ONE = 1 << 16, TWO = 1 << 17, FOUR = 1 << 18, KIND = ONE | TWO | FOUR, MAIN = 1 << 20, DOOR = 1 << 21, STAIRS = 1 << 22, OPEN = 1 << 23, ID = 0xffff;
class Grid { private a = new Int32Array(SIZE * SIZE);
  get(x: number, y: number) { return x >= 0 && y >= 0 && x < SIZE && y < SIZE ? this.a[y * SIZE + x] : SHUT; }
  set(x: number, y: number, v: number) { if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) this.a[y * SIZE + x] = v; }
  fill(x0: number, y0: number, x1: number, y1: number, v: number) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, v); }
  claim(x: number, y: number, v: number) { if (this.get(x, y) === FREE) this.set(x, y, v); }
  house(x: number, y: number) { const v = this.get(x, y); return v > FREE && v < SHUT; }
  by(x: number, y: number) { return SIDES.some(d => this.get(x + DX[d], y + DY[d]) === HALL); }
}
const each = (f: (x: number, y: number) => void) => { for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) f(x, y); };
const DOORX = 7, DOORY = 4; // вход
class Plan {
  base = new Grid(); third = new Grid(); rooms = [new Grid(), new Grid(), new Grid()]; private rnd: GameRandom;
  constructor(rnd: GameRandom) {
    this.rnd = rnd; const g = this.base, x = DOORX, y = DOORY; g.fill(x, y, x + 1, y + 1, START); g.fill(x - 1, y, x - 1, y + 1, ROOM); g.fill(x + 2, y - 2, x + 3, y + 3, SHUT); g.fill(x + 1, y - 2, x + 1, y - 1, HALL); g.fill(x + 1, y + 2, x + 1, y + 3, HALL);
    g.set(x - 1, y - 1, HALL); g.set(x - 1, y + 2, HALL); g.fill(0, 0, 11, 1, SHUT); g.fill(0, 9, 11, 11, SHUT);
    this.hall(g, x, y - 2, W, 6); this.hall(g, x, y + 3, W, 6); this.hall(g, x - 2, y - 1, W, 3); this.hall(g, x - 2, y + 2, W, 3); while (this.smooth(g));
    this.divide(g, this.rooms[0]); this.divide(g, this.rooms[1]); for (const r of [this.rooms[0], this.rooms[1]]) r.fill(x + 1, y, x + 1, y + 1, OPEN); this.upstairs(); this.divide(this.third, this.rooms[2]);
  }
  /** коридор: шаг вперёд, поворот наугад и дальше; вокруг — комнаты */
  private hall(g: Grid, x: number, y: number, d: number, left: number) {
    if (left <= 0) return; const fx = x + DX[d], fy = y + DY[d], r = d + 1 & 3, l = d + 3 & 3; g.set(x, y, HALL); g.claim(fx, fy, HALL);
    for (let i = 0; i < 8; i++) { const n = RANDOM_SIDE[this.rnd.int(4)]; if (n === (d ^ 2) || n === E && this.rnd.bool()) continue; if (g.get(fx + DX[n], fy + DY[n]) === FREE && g.get(fx + DX[n] * 2, fy + DY[n] * 2) === FREE) { this.hall(g, fx + DX[n], fy + DY[n], n, left - 1); break; } }
    for (const [a, b] of [[x, y], [fx, fy]]) for (const n of [r, l]) g.claim(a + DX[n], b + DY[n], ROOM); g.claim(x + DX[d] * 2, y + DY[d] * 2, ROOM); for (const n of [r, l]) g.claim(x + DX[n] * 2, y + DY[n] * 2, ROOM);
  }
  /** пустые углы внутри дома застроить */
  private smooth(g: Grid) {
    let any = false; each((x, y) => { if (g.get(x, y) !== FREE) return; const n = SIDES.filter(d => g.house(x + DX[d], y + DY[d])).length;
      if (n >= 3 || n === 2 && [[1, 1], [-1, 1], [1, -1], [-1, -1]].filter(([a, b]) => g.house(x + a, y + b)).length <= 1) { g.set(x, y, ROOM); any = true; } }); return any;
  }
  /** третий этаж: лестница — в случайной комнате 1×2 второго, от неё новый коридор */
  private upstairs() {
    const f = this.rooms[1], g = this.third, l: [number, number][] = [], none = () => g.fill(0, 0, SIZE, SIZE, SHUT); each((x, y) => { const v = f.get(x, y); if ((v & KIND) === TWO && v & DOOR) l.push([x, y]); }); if (!l.length) return none();
    const [x, y] = l[this.rnd.int(l.length)], v = f.get(x, y), d = this.beside(x, y, 1, v & ID), ex = x + DX[d], ey = y + DY[d]; f.set(x, y, v | STAIRS);
    each((a, b) => { if (!this.base.house(a, b)) g.set(a, b, SHUT); else if (a === x && b === y) g.set(a, b, START); else if (a === ex && b === ey) { g.set(a, b, START); this.rooms[2].set(a, b, OPEN); } });
    const ways = SIDES.filter(n => g.get(ex + DX[n], ey + DY[n]) === FREE); if (!ways.length) { none(); f.set(x, y, v); return; }
    const n = ways[this.rnd.int(ways.length)]; this.hall(g, ex + DX[n], ey + DY[n], n, 4); while (this.smooth(g));
  }
  same(x: number, y: number, floor: number, id: number) { return (this.rooms[floor].get(x, y) & ID) === id; }
  /** с какой стороны вторая клетка той же комнаты */
  beside(x: number, y: number, floor: number, id: number) { return SIDES.find(d => this.same(x + DX[d], y + DY[d], floor, id)) ?? NONE; }
  /** поделить свободные клетки на комнаты: 2×2, если влезет, потом 1×2, потом 1×1; дверь — у клетки рядом с коридором */
  private divide(from: Grid, to: Grid) {
    const l: [number, number][] = [], rnd = this.rnd; each((x, y) => { if (from.get(x, y) === ROOM) l.push([x, y]); }); for (let i = l.length; i > 1; i--) { const k = rnd.int(i); [l[i - 1], l[k]] = [l[k], l[i - 1]]; }
    let id = 10; for (const [x, y] of l) { if (to.get(x, y) !== FREE) continue; const free = (a: number, b: number) => to.get(x + a, y + b) === FREE && from.get(x + a, y + b) === ROOM;
      const big = [[1, 1], [-1, 1], [-1, -1]].find(([a, b]) => free(a, 0) && free(0, b) && free(a, b)), long = big ?? [[1, 0], [0, 1], [-1, 0], [0, -1]].find(([a, b]) => free(a, b)), [a, b] = long ?? [0, 0], kind = big ? FOUR : long ? TWO : ONE;
      const x0 = Math.min(x, x + a), x1 = Math.max(x, x + a), y0 = Math.min(y, y + b), y1 = Math.max(y, y + b); let dx = rnd.bool() ? x0 : x1, dy = rnd.bool() ? y0 : y1, door = DOOR; const flipX = () => { dx = dx === x0 ? x1 : x0; }, flipY = () => { dy = dy === y0 ? y1 : y0; };
      if (!from.by(dx, dy)) { flipX(); flipY(); if (!from.by(dx, dy)) { flipY(); if (!from.by(dx, dy)) { flipX(); flipY(); if (!from.by(dx, dy)) { door = 0; dx = x0; dy = y0; } } } }
      for (let q = y0; q <= y1; q++) for (let p = x0; p <= x1; p++) to.set(p, q, kind | id | (p === dx && q === dy ? MAIN | door : 0)); id++; }
  }
}

// ─── части ───
class Bit implements Piece {
  box: Box; readonly name: string; private t: Template; private at: Pos; private r: number; private flip: Mirror;
  constructor(t: Template, name: string, at: Pos, r: number, flip: Mirror) { this.t = { ...t, mobs: [] } /* мобов шаблона игра не ставит */; this.name = name; this.at = at; this.r = r; this.flip = flip; this.box = boxOf(t, at, r, ZERO, flip); }
  place(w: Site, rnd: GameRandom, c: Box) {
    for (const { p, what } of stamp(w, this.t, this.at, this.r, ZERO, c, rnd, { flip: this.flip })) {
      if (what.startsWith('Chest')) { const side = /^Chest(West|East|South)$/.exec(what)?.[1].toLowerCase(), s = state('chest', { facing: side ?? 'north' }); w.set(...p, side || what === 'ChestNorth' ? rotate(s, this.r) : s); w.data.set(p.join(), { id: 'minecraft:chest', LootTable: 'chests/woodland_mansion', LootTableSeed: String(rnd.long()) }); continue; }
      const type = ({ Mage: 'evoker', Warrior: 'vindicator', 'Group of Allays': 'allay' } as Record<string, string>)[what]; if (!type) continue; w.set(...p, null);
      for (let n = type === 'allay' ? legacyAt(0n, p[0], w.ry(p[1]), p[2]).int(3) + 1 : 1; n > 0; n--) w.mobs.push({ type, x: p[0] + .5, y: p[1], z: p[2] + .5, yaw: 0 }); // сколько тихонь, игра берёт из случайного мира — его не повторить
    }
  }
}
/** комнаты этажа: сколько видов у каждой; половина — с дверью сбоку, front — напротив второй клетки */
const LOOKS = [{ one: ['1x1_a', 5], side: ['1x2_a', 9], front: ['1x2_b', 5], secret: ['1x2_s', 2], four: ['2x2_a', 4] }, { one: ['1x1_b', 5], side: ['1x2_c', 4], front: ['1x2_d', 5], secret: ['1x2_se', 1], four: ['2x2_b', 5] }] as Record<string, [string, number]>[];
type Way = [e: number, s: number, turn: number, flip?: Mirror];
/** комната 1×2 и 2×2: «дверь, вторая клетка» → сдвиг на восток и юг, поворот, зеркало */
const SIDE: Record<string, Way> = { [`${E}${S}`]: [1, 0, 0], [`${E}${N}`]: [1, 6, 0, 'lr'], [`${W}${N}`]: [7, 6, 2], [`${W}${S}`]: [7, 0, 0, 'fb'], [`${S}${E}`]: [1, 0, 1, 'lr'], [`${S}${W}`]: [7, 0, 1], [`${N}${W}`]: [7, 6, 1, 'fb'], [`${N}${E}`]: [1, 6, 3] };
const FRONT: Record<string, Way> = { [`${S}${N}`]: [1, -8, 0], [`${N}${S}`]: [7, 14, 2], [`${W}${E}`]: [15, 0, 1], [`${E}${W}`]: [-7, 6, 3] }, SECRET: Record<string, Way> = { [`${UP}${E}`]: [15, 0, 1], [`${UP}${S}`]: [1, 0, 0] };
const SQUARE: Record<string, Way> = { [`${E}${S}`]: [-7, 0, 0], [`${E}${N}`]: [-7, 6, 0, 'lr'], [`${N}${E}`]: [1, 14, 3], [`${N}${W}`]: [7, 14, 3, 'lr'], [`${S}${W}`]: [7, -8, 1], [`${S}${E}`]: [1, -8, 1, 'lr'], [`${W}${N}`]: [15, 6, 2], [`${W}${S}`]: [15, 0, 0, 'fb'] };
/** комната 1×1: дверь → сдвиг и поворот */
const SMALL: Record<number, Way> = { [E]: [1, 0, 0], [N]: [1, 6, 3], [W]: [7, 6, 2], [S]: [7, 0, 1] };

/** сдвиг на восток и юг дома, повёрнутого на r */
const go = ([x, y, z]: Pos, r: number, e: number, s: number, up = 0): Pos => r === 1 ? [x - s, y + up, z + e] : r === 2 ? [x - e, y + up, z - s] : r === 3 ? [x + s, y + up, z - e] : [x + e, y + up, z + s];
/** низ дома: самый низкий из углов площадки 5×5; x, z — угол чанка */
export const mansionFloor = (r: number, x: number, z: number, land: Land) => { const a = r === 1 || r === 2 ? -5 : 5, b = r === 2 || r === 3 ? -5 : 5; return Math.min(...[[0, 0], [0, b], [a, 0], [a, b]].map(([i, j]) => land.top(x + 7 + i, z + 7 + j))); };

export function mansion(rnd: GameRandom, x: number, z: number, t: Record<string, Template>, _seed: bigint, land?: Land): Piece[] {
  const r = rnd.int(4), home: Pos = [x + 7, land ? mansionFloor(r, x, z, land) : 0, z + 7], plan = new Plan(rnd), out: Piece[] = [], SX = DOORX + 1, SY = DOORY + 1;
  const add = (n: string, at: Pos, turn: number, flip: Mirror = null) => { out.push(new Bit(t[DIR + n], n, at, turn & 3, flip)); };
  /** клетка плана: угол */ const cell = (up: number, a: number, b: number) => go(home, r, (a - SX) * 8, 8 + (b - SY) * 8, up);
  // стены: обход дома по краю, он всегда слева
  type Walk = { at: Pos, r: number, wall: string };
  const wall = (w: Walk) => { add(w.wall, go(w.at, w.r, 7, 0), w.r); w.at = go(w.at, w.r, 0, 8); };
  const around = (w: Walk, g: Grid, x0: number, y0: number, x1: number, y1: number) => { let gx = x0, gy = y0, d = S; const end = () => gx === x1 && gy === y1 && d === S;
    do { const l = d + 3 & 3, nx = gx + DX[d], ny = gy + DY[d];
      if (!g.house(nx, ny)) { w.at = go(w.at, w.r, 0, -1); add('wall_corner', w.at, w.r); w.at = go(w.at, w.r, 6, -7); w.r = w.r + 1 & 3; d = d + 1 & 3; if (!end()) wall(w); }
      else if (g.house(nx + DX[l], ny + DY[l])) { w.at = go(w.at, w.r, 8, 6); w.r = w.r + 3 & 3; gx = nx; gy = ny; d = l; }
      else { gx = nx; gy = ny; if (!end()) wall(w); }
    } while (!end()); };
  add('entrance', go(home, r, -9, 0), r); const low: Walk = { at: go(home, r, 0, 16), r, wall: 'wall_flat' }, mid: Walk = { at: go(home, r, 0, 16, 8), r, wall: 'wall_window' }, { base, third } = plan;
  around(low, base, SX, SY, SX, DOORY); around(mid, base, SX, SY, SX, DOORY);
  top: for (let b = 0; b < SIZE; b++) for (let a = SIZE - 1; a >= 0; a--) if (third.house(a, b)) { const high: Walk = { at: go(low.at, r, (a - SX) * 8, 8 + (b - SY) * 8, 19), r: low.r, wall: 'wall_window' }; wall(high); around(high, third, a, b, a, b); break top; }
  // крыша: над каждой клеткой, над которой нет этажа; по краям — скаты и углы
  const roof = (up: number, g: Grid, above: Grid | null) => { const put = (n: string, at: Pos, e: number, s: number, k: number) => add(n, go(at, r, e, s), r + k), covered = (a: number, b: number) => !!above?.house(a, b);
    each((a, b) => { if (!g.house(a, b) || covered(a, b)) return; const at = cell(up, a, b), no = (d: number) => !g.house(a + DX[d], b + DY[d]); add('roof', go(at, r, 0, 0, 3), r); if (no(E)) put('roof_front', at, 6, 0, 0); if (no(W)) put('roof_front', at, 0, 7, 2); if (no(N)) put('roof_front', at, -1, 0, 3); if (no(S)) put('roof_front', at, 6, 6, 1); });
    if (above) each((a, b) => { if (!g.house(a, b) || !covered(a, b)) return; const at = cell(up, a, b), [n, e, s, w] = SIDES.map(d => !g.house(a + DX[d], b + DY[d])), c = 'small_wall_corner';
      if (e) put('small_wall', at, 7, 0, 0); if (w) put('small_wall', at, -1, 6, 2); if (n) put('small_wall', at, 0, -1, 3); if (s) put('small_wall', at, 6, 7, 1);
      if (e && n) put(c, at, 7, -2, 0); if (e && s) put(c, at, 8, 7, 1); if (w && n) put(c, at, -2, -1, 3); if (w && s) put(c, at, -1, 8, 2); });
    each((a, b) => { if (!g.house(a, b) || covered(a, b)) return; const at = cell(up, a, b), no = (i: number, j: number) => !g.house(a + i, b + j), c = 'roof_corner', q = 'roof_inner_corner';
      if (no(1, 0)) { if (no(0, 1)) put(c, at, 6, 6, 0); else if (!no(1, 1)) put(q, at, 6, 5, 0); if (no(0, -1)) put(c, at, 6, 0, 3); else if (!no(1, -1)) put(q, at, 9, -2, 1); }
      if (no(-1, 0)) { if (no(0, 1)) put(c, at, 0, 6, 1); else if (!no(-1, 1)) put(q, at, -3, 8, 3); if (no(0, -1)) put(c, at, 0, 0, 2); else if (!no(-1, -1)) put(q, at, 0, 1, 2); } }); };
  roof(16, base, third); roof(27, third, null);
  // этажи: сначала коридоры с коврами, потом внутренние стены и комнаты
  for (let f = 0; f < 3; f++) { const up = f * 8 + (f === 2 ? 3 : 0), g = f === 2 ? third : base, rooms = plan.rooms[f], look = LOOKS[f && 1], n = f ? '_2' : '_1', any = (k: string) => look[k][0] + (rnd.int(look[k][1]) + 1);
    each((a, b) => { if (g.get(a, b) !== HALL) return; const at = cell(up, a, b), on = (d: number) => g.get(a + DX[d], b + DY[d]) === HALL || !!(rooms.get(a + DX[d], b + DY[d]) & OPEN); add('corridor_floor', at, r);
      if (on(N)) add('carpet_north', go(at, r, 1, 0, 1), r); if (on(E)) add('carpet_east', go(at, r, 5, 1, 1), r); if (on(S)) add('carpet_south' + n, go(at, r, -1, 5), r); if (on(W)) add('carpet_west' + n, go(at, r, -1, -1), r); });
    each((a, b) => { const v = rooms.get(a, b), id = v & ID, kind = v & KIND, start = f === 2 && g.get(a, b) === START; if (g.get(a, b) !== ROOM && !start) return; const landing = start && !!(v & OPEN);
      const doors = v & DOOR ? SIDES.filter(d => g.get(a + DX[d], b + DY[d]) === HALL) : [], door = doors.length ? doors[rnd.int(doors.length)] : v & MAIN ? UP : NONE, at = go(cell(up, a, b), r, -1, 0);
      const inner = (d: number, e: number, s: number, k: number) => add((door === d ? 'indoors_door' : 'indoors_wall') + n, go(at, r, e, s), r + k), other = (d: number) => g.house(a + DX[d], b + DY[d]) && !plan.same(a + DX[d], b + DY[d], f, id), hall = (d: number) => g.get(a + DX[d], b + DY[d]) === HALL && !landing;
      if (other(W)) inner(W, 0, 0, 0); if (hall(E)) inner(E, 8, 0, 0); if (other(S)) inner(S, 7, 7, 1); if (hall(N)) inner(N, 7, -1, 1);
      const put = (n: string, [e, s, k, flip]: Way) => add(n, go(at, r, e, s), r + k, flip);
      if (kind === ONE) { const n = any('one'); if (SMALL[door]) put(n, SMALL[door]); else put('1x1_as' + (rnd.int(4) + 1), [1, 0, 0]); }
      else if (kind === TWO && door !== NONE) { const k = `${door}${plan.beside(a, b, f, id)}`, st = !!(v & STAIRS); if (SIDE[k]) put(st ? '1x2_c_stairs' : any('side'), SIDE[k]); else if (FRONT[k]) put(st ? '1x2_d_stairs' : any('front'), FRONT[k]); else if (SECRET[k]) put(any('secret'), SECRET[k]); }
      else if (kind === FOUR && door === UP) put('2x2_s1', [1, 0, 0]); else if (kind === FOUR && door !== NONE) { let d = door + 1 & 3; if (!plan.same(a + DX[d], b + DY[d], f, id)) d ^= 2; put(any('four'), SQUARE[`${door}${d}`]); } }); }
  return out;
}
/** под домом до твёрдой земли досыпается булыжник (afterPlace) */
export function footing(w: Site, p: Piece[], c: Box) {
  const y = Math.min(...p.map(q => q.box[1])), low = p.filter(q => q.box[1] === y);
  for (let x = c[0]; x <= c[3]; x++) for (let z = c[2]; z <= c[5]; z++) { if (w.get(x, y, z) === undefined || !low.some(({ box: b }) => x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5])) continue;
    for (let h = y - 1; h >= w.land.min; h--) { const s = w.get(x, h, z); if (s && !fluid(s)) break; w.set(x, h, z, state('cobblestone')); } }
}
