// Поиск пути мобов — как в игре: вид клетки (PathType — из данных игры, у каждого состояния), WalkNodeEvaluator (соседи: шаг, прыжок на 1.125,
// спуск до 3 блоков, углы), PathFinder (A* с запасом 1.5 и двоичной кучей — порядок равных клеток от неё). Двери открывает только житель.
import { info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { dims, f32, type Ent, type Get } from '../base.ts';
import { Shapes, bumps } from './bump.ts';
import { fastPath } from './pathFast.ts';

/** PathType.ordinal */
export const PT = { BLOCKED: 0, OPEN: 1, WALKABLE: 2, DOOR: 3, TRAPDOOR: 4, SNOW: 5, ON_SNOW: 6, FENCE: 7, LAVA: 8, WATER: 9, WATER_BORDER: 10, RAIL: 11, NO_RAIL: 12, NEAR_FIRE: 13, FIRE: 14, NEAR_DAMAGE: 15, DAMAGE: 16, DOOR_OPEN: 17, DOOR_WOOD: 18, DOOR_IRON: 19,
  BREACH: 20, LEAVES: 21, HONEY: 22, COCOA: 23, CAUTIOUS: 24, ON_TRAPDOOR: 25, NEAR_DANGER_BIG: 26 } as const;
/** цена клетки (PathType.getMalus): меньше нуля — нельзя */
const MALUS = [-1, 0, 0, 0, 0, -1, 0, -1, -1, 8, 8, 0, -1, 8, 16, 8, -1, 0, -1, -1, 4, -1, 8, 0, 0, 0, 4];
/** чем моб отличается: свои цены, умеет ли плавать (canFloat) */
export type Walker = { /** цена шага — без высоты: подъём не дороже (хранитель) */ flat?: boolean, /** ходит по лаве */ wades?: boolean, /** перешагивает заборы */ fences?: boolean, /** дальше 32 блоков отсюда не уходит (скрипун — от сердца) */ tied?: number[], get: Get, minY: number, e: Ent, inFluid: boolean, float: boolean, malus?: Record<number, number>, /** сколько клеток перебрать (FOLLOW_RANGE × 16) */ range: number, /** с какой высоты спрыгнет */ drop?: number, /** открывает двери рукой (canOpenDoors) */ doors?: boolean, /** плавает (WaterBoundPathNavigation) или летает (FlyingPathNavigation) */ nav?: 'swim' | 'fly' | 'amphi', /** выныривает (дельфин) */ breach?: boolean, /** по-лягушачьи: над кувшинкой и капельником — пусто, на них прыгают (FrogNodeEvaluator) */ frogs?: boolean, /** случайное моба: летучему — откуда начать, если стоит в плохой клетке */ rnd?: { int: (n: number) => number }, /** что узнали о клетках прошлые поиски этого же хода */ memo?: Memo };
/** клетки одного поиска: таблица 64×64×32 вокруг моба, у каждого поиска свой номер; дальше — словарь */ const NODES: Node[] = new Array(131072), NODES_OF = new Uint32Array(131072); let search = 0;
/** Память о клетках на один ход одного моба: пока он выбирает место для дальнего прыжка, мир и сам он не двигаются, а путь ищется к десяткам мест вокруг — раньше каждый раз с нуля, и лягушка занимала ядро на 20 мс (на телефоне — сотни).
 *  Виды клеток от цен не зависят, а вид «что заденет моб» — зависит: сменились цены (costs) — его заново */
export type Memo = { cells: Known, types: Known, floors: Known, shapes: Shapes | null, costs: string, steps: Map<number, Steps> };
/** Куда можно из клетки: что findAcceptedNode ответил на каждую сторону и что при этом записал в клетки пути. Сам ответ от поиска не зависит — только от земли и моба, — поэтому следующему поиску он повторяется по записи */
type Steps = { here: number, jump: number, h: number, by: (Step | undefined)[] }; type Step = { /** [что, x, y, z, вид, цена] подряд */ ops: number[], to: number[] | null };
export const memo = (get?: Get, minY = 0, c?: number[]): Memo => ({ cells: new Known(CELLS), types: new Known(TYPES), floors: new Known(FLOORS), shapes: get && c ? new Shapes(get, minY, c[0], c[1], c[2]) : null, costs: '', steps: new Map() });
/** Что известно о клетках вокруг моба: таблица 64×64×32 одна на все поиски, у каждого поиска свой номер (stamp) — чистить её не надо. Дальше таблицы — по словарю. Раньше везде был словарь: он и стоил половину поиска */
type Table = { mark: Uint32Array, v: Float64Array | Int8Array }; let stamp = 0; const table = (v: Float64Array | Int8Array): Table => ({ mark: new Uint32Array(131072), v }), CELLS = table(new Int8Array(131072)), TYPES = table(new Int8Array(131072)), FLOORS = table(new Float64Array(131072));
class Known {
  private t: Table; private n = ++stamp; private rest: Map<number, number> | null = null; constructor(t: Table) { this.t = t; }
  /** x, y, z — от клетки моба */
  at(x: number, y: number, z: number): number | undefined { x += 32; y += 16; z += 32; if ((x | z) & ~63 || y & ~31) return this.rest?.get((x * 8192 + z) * 8192 + y); const i = x << 11 | z << 5 | y; return this.t.mark[i] === this.n ? this.t.v[i] : undefined; }
  put(x: number, y: number, z: number, v: number) { x += 32; y += 16; z += 32; if ((x | z) & ~63 || y & ~31) (this.rest ??= new Map()).set((x * 8192 + z) * 8192 + y, v); else { const i = x << 11 | z << 5 | y; this.t.mark[i] = this.n; this.t.v[i] = v; } return v; }
  clear() { this.n = ++stamp; this.rest = null; }
}
export const malusOf = (w: Pick<Walker, 'malus'>, t: number) => w.malus?.[t] ?? MALUS[t];

/** вид клетки сам по себе (getPathTypeFromState); под полом сцены — сплошной блок */
// ponytail: путь (и здесь, и в path.rs) считает, что под дном мира пол; заметно только в нижнем слое без бедрока — понадобится, дать модулю признак бездны
const raw = (get: Get, minY: number, x: number, y: number, z: number) => { if (y < minY) return PT.BLOCKED; const s = get(x, y, z); return s ? info(s)?.path ?? PT.BLOCKED : PT.OPEN; };
/** getPathTypeStatic: пустая клетка — по тому, что под ней и вокруг */
export function pathType(get: Get, minY: number, x: number, y: number, z: number): number {
  const t = raw(get, minY, x, y, z); if (t !== PT.OPEN || y < minY) return t;
  const b = raw(get, minY, x, y - 1, z);
  if (b === PT.OPEN || b === PT.WATER || b === PT.LAVA || b === PT.WALKABLE) return PT.OPEN;
  if (b === PT.FIRE || b === PT.DAMAGE || b === PT.HONEY || b === PT.CAUTIOUS) return b;
  if (b === PT.SNOW) return PT.ON_SNOW; if (b === PT.TRAPDOOR) return PT.ON_TRAPDOOR;
  return around(get, minY, x, y, z, PT.WALKABLE);
}
/** checkNeighbourBlocks: рядом огонь, вода, колючее */
function around(get: Get, minY: number, x: number, y: number, z: number, t: number) {
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { if (!dx && !dz) continue;
    const n = raw(get, minY, x + dx, y + dy, z + dz);
    if (n === PT.DAMAGE) return PT.NEAR_DAMAGE; if (n === PT.FIRE || n === PT.LAVA) return PT.NEAR_FIRE; if (n === PT.WATER) return PT.WATER_BORDER; if (n === PT.CAUTIOUS) return n; }
  return t;
}
/** FlyNodeEvaluator.getPathType: воздух — везде можно, над полом — «ходьба» */
function flyType(get: Get, minY: number, x: number, y: number, z: number, own: number[]) {
  let t = raw(get, minY, x, y, z); if (t !== PT.OPEN && t !== PT.WALKABLE) return t;
  if (t === PT.OPEN) {
    const b = raw(get, minY, x, y - 1, z); if (b === PT.FIRE || b === PT.LAVA) return PT.FIRE; if (b === PT.DAMAGE || b === PT.COCOA) return b;
    if (b === PT.FENCE) { if (x !== own[0] || y - 1 !== own[1] || z !== own[2]) return PT.FENCE; } else if (b !== PT.WALKABLE && b !== PT.OPEN && b !== PT.WATER) t = PT.WALKABLE;
  }
  return around(get, minY, x, y, z, t);
}
/** соседи летучего (FlyNodeEvaluator.getNeighbors): сдвиг и кто ещё должен быть свободен (номера раньше в списке) */
const S = 0, WE = 1, EA = 2, N = 3, UP = 4, DN = 5, FLY: [number, number, number, number[]][] = [[0, 0, 1, []], [-1, 0, 0, []], [1, 0, 0, []], [0, 0, -1, []], [0, 1, 0, []], [0, -1, 0, []],
  [0, 1, 1, [S, UP]], [-1, 1, 0, [WE, UP]], [1, 1, 0, [EA, UP]], [0, 1, -1, [N, UP]], [0, -1, 1, [S, DN]], [-1, -1, 0, [WE, DN]], [1, -1, 0, [EA, DN]], [0, -1, -1, [N, DN]], // 6…13
  [1, 0, -1, [N, EA]], [1, 0, 1, [S, EA]], [-1, 0, -1, [N, WE]], [-1, 0, 1, [S, WE]], // 14…17
  [1, 1, -1, [14, N, EA, UP, 9, 8]], [1, 1, 1, [15, S, EA, UP, 6, 8]], [-1, 1, -1, [16, N, WE, UP, 9, 7]], [-1, 1, 1, [17, S, WE, UP, 6, 7]],
  [1, -1, -1, [14, N, EA, DN, 13, 12]], [1, -1, 1, [15, S, EA, DN, 10, 12]], [-1, -1, -1, [16, N, WE, DN, 13, 11]], [-1, -1, 1, [17, S, WE, DN, 10, 11]]];
const SWIM = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]], CROSS = [[2, 5], [5, 3], [3, 4], [4, 2]]; // вниз, вверх, С, Ю, З, В; наискосок: СВ, ЮВ, ЮЗ, СЗ
/** верх пола под клеткой (getFloorLevel) */
export function floorLevel(get: Get, minY: number, x: number, y: number, z: number) {
  if (y - 1 < minY) return y; const s = get(x, y - 1, z), c = s ? info(s)?.collision : null; let top = 0;
  if (c) for (const b of c) top = Math.max(top, b[4] + .5); return y - 1 + top;
}
export type Node = { x: number, y: number, z: number, i: number, g: number, h: number, f: number, from: Node | null, closed: boolean, walked: number, malus: number, type: number };
export type Path = { nodes: Node[], next: number, target: number[], /** дошёл ли до цели (canReach) */ ok: boolean };
const dist = (a: Node, b: { x: number, y: number, z: number }) => { const x = f32(b.x - a.x), y = f32(b.y - a.y), z = f32(b.z - a.z); return f32(Math.sqrt(f32(f32(f32(x * x) + f32(y * y)) + f32(z * z)))); };
const flatDist = (a: Node, b: Node) => { const x = f32(b.x - a.x), z = f32(b.z - a.z); return f32(Math.sqrt(f32(f32(x * x) + f32(z * z)))); }; // Node.distanceToXZ
/** Direction.Plane.HORIZONTAL: север, восток, юг, запад — по часовой */
const H = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const AROUND = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
/** PathFinder.findPath: до клетки target (или рядом — reach); целей несколько — до той, что ближе; null не бывает: не дошёл — путь к ближайшей */
export function findPath(w: Walker, target: number[] | number[][], reach: number, maxLen: number): Path {
  const { get, minY, e } = w, amphi = w.nav === 'amphi', [hw, ht] = dims(e); if (amphi) w = { ...w, malus: { ...w.malus, [PT.WATER]: 0, [PT.WALKABLE]: 6, [PT.WATER_BORDER]: 4 } }; { const q = fastPath(w, t => malusOf(w, t), typeof target[0] === 'number' ? [target as number[]] : target as number[][], reach, maxLen); if (q) return q; } /* модуль path.rs; не взялся — дальше прежний код */ const width = f32(hw * 2), W = Math.floor(f32(width + 1)), HT = Math.floor(f32(f32(ht) + 1)), cost = (t: number) => malusOf(w, t);
  const know = w.memo ?? memo(); if (w.memo) { const c = MALUS.map((_, t) => cost(t)).join(); if (c !== know.costs) { know.costs = c; know.types.clear(); know.steps.clear(); } }
  const nodes = new Map<number, Node>(), { types, cells, floors } = know, /** клетка числом: от моба дальше 4096 путь не ищут */ key = (x: number, y: number, z: number) => ((x - own[0] + 4096) * 8192 + z - own[2] + 4096) * 8192 + y + 4096, own = [Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)], away = (c: number[], x: number, y: number, z: number) => (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2, at = (x: number, y: number, z: number) => { const X = x - own[0], Y = y - own[1], Z = z - own[2]; return cells.at(X, Y, Z) ?? cells.put(X, Y, Z, kindOf(x, y, z)); }, kindOf = (x: number, y: number, z: number): number => w.tied && away(w.tied, x, y, z) > 1024 && away(w.tied, x, y, z) >= away(w.tied, own[0], own[1], own[2]) ? PT.BLOCKED : w.nav === 'fly' ? flyType(get, minY, x, y, z, own) : w.frogs && /^minecraft:(lily_pad|big_dripleaf)\b/.test(get(x, y - 1, z) ?? '') ? PT.OPEN : amphi && raw(get, minY, x, y, z) === PT.WATER ? AROUND.some(d => raw(get, minY, x + d[0], y + d[1], z + d[2]) === PT.BLOCKED) ? PT.WATER_BORDER : PT.WATER : pathType(get, minY, x, y, z);
  const mine = ++search, fresh = (x: number, y: number, z: number): Node => ({ x, y, z, i: -1, g: 0, h: 0, f: 0, from: null, closed: false, walked: 0, malus: 0, type: PT.BLOCKED });
  const node = (x: number, y: number, z: number) => { const X = x - own[0] + 32, Y = y - own[1] + 16, Z = z - own[2] + 32; if ((X | Z) & ~63 || Y & ~31) { const k = key(x, y, z); let n = nodes.get(k); if (!n) nodes.set(k, n = fresh(x, y, z)); return n; } const i = X << 11 | Z << 5 | Y; if (NODES_OF[i] === mine) return NODES[i]; NODES_OF[i] = mine; return NODES[i] = fresh(x, y, z); };
  /** что записывают в клетки, пока ответ ещё не запомнен */ let log: number[] | null = null;
  const bx = Math.floor(e.x), by = Math.floor(e.y), bz = Math.floor(e.z), onRail = at(bx, by, bz) === PT.RAIL || at(bx, by - 1, bz) === PT.RAIL;
  /** getPathTypeOfMob: всё, что заденет коробка моба, — самое дорогое */
  const type = (x: number, y: number, z: number) => { const X = x - own[0], Y = y - own[1], Z = z - own[2]; return types.at(X, Y, Z) ?? types.put(X, Y, Z, ofMob(x, y, z)); };
  const ofMob = (x: number, y: number, z: number) => {
    let set = 0; for (let a = 0; a < W; a++) for (let b = 0; b < HT; b++) for (let c = 0; c < W; c++) { let t = at(x + a, y + b, z + c); if (t === PT.RAIL && !onRail) t = PT.NO_RAIL; if (t === PT.DOOR_WOOD && w.doors) t = PT.DOOR; set |= 1 << t; } // видов 27 — набор битами
    if (!(set & set - 1)) return 31 - Math.clz32(set); if (set >> PT.FENCE & 1) return PT.FENCE; if (set >> PT.NO_RAIL & 1) return PT.NO_RAIL;
    let hi: number = PT.BLOCKED, m = cost(hi); for (let t = 0; t < MALUS.length; t++) { if (!(set >> t & 1)) continue; const v = cost(t); if (v < 0) return t; if (v >= m) { m = v; hi = t; } }
    const cur = at(x, y, z); if (W > 1) return cost(cur) < m && cost(PT.NEAR_DANGER_BIG) < m ? PT.NEAR_DANGER_BIG : hi;
    return cur === PT.OPEN && hi !== PT.OPEN && m === 0 ? PT.OPEN : hi;
  };
  const level = (x: number, y: number, z: number) => { const X = x - own[0], Y = y - own[1], Z = z - own[2]; return floors.at(X, Y, Z) ?? floors.put(X, Y, Z, stand(x, y, z)); }, stand = (x: number, y: number, z: number) => (w.float || amphi) && y >= minY && fluidOf(get(x, y, z) ?? undefined) ? y + .5 : floorLevel(get, minY, x, y, z);
  const hits = (a: number[]) => know.shapes ? know.shapes.hit(a) : bumps(get, minY, a);
  const upd = (x: number, y: number, z: number, t: number, c: number) => { log?.push(0, x, y, z, t, c); const n = node(x, y, z); n.type = t; n.malus = Math.max(n.malus, c); return n; }, blocked = (x: number, y: number, z: number) => { log?.push(1, x, y, z, 0, 0); const n = node(x, y, z); n.type = PT.BLOCKED; n.malus = -1; return n; };
  const partial = (t: number) => t === PT.FENCE || t === PT.DOOR_WOOD || t === PT.DOOR_IRON;
  const reachable = (to: Node) => { const d = [to.x - e.x + hw, to.y - e.y + ht / 2, to.z - e.z + hw], n = Math.ceil(Math.hypot(...d) / ((hw * 4 + ht) / 3)); // canReachWithoutCollision
    let a = [e.x - hw, e.y, e.z - hw, e.x + hw, e.y + ht, e.z + hw]; for (let i = 1; i <= n; i++) { a = a.map((v, j) => v + d[j % 3] * f32(1 / n)); if (hits(a)) return false; } return true; };
  /** findAcceptedNode: можно ли в соседнюю клетку — так, прыжком выше или спрыгнув */
  const accept = (x: number, y: number, z: number, jump: number, h: number, dir: number[], cur: number): Node | null => {
    if (level(x, y, z) - h > Math.max(1.125, e.kind === 'mob' ? e.step ?? 0 : 0)) return null;
    const t = type(x, y, z), c = cost(t); let best: Node | null = c >= 0 ? upd(x, y, z, t, c) : null;
    if (partial(cur) && best && best.malus >= 0 && !reachable(best)) best = null;
    if (t === PT.WALKABLE || amphi && t === PT.WATER) return best;
    if ((!best || best.malus < 0) && jump > 0 && (t !== PT.FENCE || w.fences) && t !== PT.NO_RAIL && t !== PT.TRAPDOOR && t !== PT.SNOW) { // tryJumpOn
      const up = accept(x, y + 1, z, jump - 1, h, dir, cur); if (!up || width >= 1 || up.type !== PT.OPEN && up.type !== PT.WALKABLE) return up;
      const cx = x - dir[0] + .5, cz = z - dir[1] + .5; return hits([cx - width / 2, level(Math.floor(cx), y + 1, Math.floor(cz)) + .001, cz - width / 2, cx + width / 2, ht + level(up.x, up.y, up.z) - .002, cz + width / 2]) ? null : up;
    }
    if (t === PT.WATER && !w.float && !amphi) { for (let q = y - 1; q > minY; q--) { const l = type(x, q, z); if (l !== PT.WATER) return best; best = upd(x, q, z, l, cost(l)); } return best; } // tryFindFirstNonWaterBelow
    if (t === PT.OPEN) { for (let q = y - 1; q >= minY; q--) { if (y - q > (w.drop ?? 3)) return blocked(x, q, z); const l = type(x, q, z); if (l !== PT.OPEN) return cost(l) >= 0 ? upd(x, q, z, l, cost(l)) : blocked(x, q, z); } return blocked(x, y, z); } // tryFindFirstGroundNodeBelow
    if (partial(t) && !best) { log?.push(2, x, y, z, t, 0); best = node(x, y, z); best.closed = true; best.type = t; best.malus = MALUS[t]; }
    return best;
  };
  /** accept по памяти: i — номер стороны у клетки s */
  const step = (s: Steps, i: number, x: number, y: number, z: number, jump: number, dir: number[]): Node | null => {
    if (!w.memo) return accept(x, y, z, jump, s.h, dir, s.here); const m = s.by[i];
    if (!m) { log = []; const n = accept(x, y, z, jump, s.h, dir, s.here); s.by[i] = { ops: log, to: n && [n.x, n.y, n.z] }; log = null; return n; }
    const { ops, to } = m; let n: Node | null = null;
    for (let q = 0; q < ops.length; q += 6) { n = node(ops[q + 1], ops[q + 2], ops[q + 3]); if (ops[q] === 0) { n.type = ops[q + 4]; n.malus = Math.max(n.malus, ops[q + 5]); } else if (ops[q] === 1) { n.type = PT.BLOCKED; n.malus = -1; } else { n.closed = true; n.type = ops[q + 4]; n.malus = MALUS[n.type]; } }
    return !to ? null : n && n.x === to[0] && n.y === to[1] && n.z === to[2] ? n : node(to[0], to[1], to[2]);
  };
  const start = (): Node => { // getStart
    if (amphi && w.inFluid) { const n = node(Math.floor(e.x - hw), Math.floor(e.y + (w.frogs ? 0 : .5)), Math.floor(e.z - hw)); n.type = type(n.x, n.y, n.z); n.malus = cost(n.type); return n; }
    let sy = by; const at0 = (y: number) => y < minY ? undefined : get(bx, y, bz) ?? undefined;
    if (w.wades && fluidOf(at0(by))?.t === 'lava') { while (fluidOf(at0(sy))?.t === 'lava') sy++; sy--; }
    else if (w.float && w.inFluid) { while (fluidOf(at0(sy))) sy++; if (sy > by || !fluidOf(at0(by))) sy--; }
    else if (e.onGround) sy = Math.floor(e.y + .5);
    else { let q = Math.floor(e.y + 1); while (q > minY) { sy = q; q--; const t = raw(get, minY, bx, q, bz); if (get(bx, q, bz) && (t === PT.BLOCKED || t === PT.LEAVES || partial(t))) break; } }
    const can = (x: number, z: number) => { const t = type(x, sy, z); return t !== PT.OPEN && cost(t) >= 0; }, mk = (x: number, z: number) => { const n = node(x, sy, z); n.type = type(x, sy, z); n.malus = cost(n.type); return n; };
    if (!can(bx, bz)) for (const [dx, dz] of [[-hw, -hw], [-hw, hw], [hw, -hw], [hw, hw]]) { const x = Math.floor(e.x + dx), z = Math.floor(e.z + dz); if (can(x, z)) return mk(x, z); }
    return mk(bx, bz);
  };
  const near = (cur: Node): Node[] => { // getNeighbors
    const out: Node[] = [], k = key(cur.x, cur.y, cur.z); let s = w.memo && know.steps.get(k); if (!s) { const above = type(cur.x, cur.y + 1, cur.z), here = type(cur.x, cur.y, cur.z); s = { here, jump: cost(above) >= 0 && here !== PT.HONEY ? 1 : 0, h: level(cur.x, cur.y, cur.z), by: [] }; if (w.memo) know.steps.set(k, s); } const S = s, { here, jump } = s;
    const side = H.map((d, i) => { const n = step(S, i, cur.x + d[0], cur.y, cur.z + d[1], jump, d); if (n && !n.closed && (n.malus >= 0 || cur.malus < 0)) out.push(n); return n; });
    H.forEach((d, i) => { const j = (i + 1) % 4, ew = side[i], ns = side[j]; // isDiagonalValid
      if (!ns || !ew || ns.y > cur.y || ew.y > cur.y || ew.type === PT.DOOR || ns.type === PT.DOOR || width > 1 && (ew.malus > 0 || ns.malus > 0)) return;
      const posts = ns.type === PT.FENCE && ew.type === PT.FENCE && width < .5; if (!((ns.y < cur.y || ns.malus >= 0 || posts) && (ew.y < cur.y || ew.malus >= 0 || posts))) return;
      const n = step(S, 4 + i, cur.x + d[0] + H[j][0], cur.y, cur.z + d[1] + H[j][1], jump, d); if (n && !n.closed && n.type !== PT.DOOR && n.malus >= 0) out.push(n); });
    if (amphi) { const up = step(S, 8, cur.x, cur.y + 1, cur.z, Math.max(0, jump - 1), [0, 0]), down = step(S, 9, cur.x, cur.y - 1, cur.z, jump, [0, 0]); for (const n of [up, here === PT.TRAPDOOR ? null : down]) if (n && !n.closed && (n.malus >= 0 || cur.malus < 0) && n.type === PT.WATER) out.push(n); } // AmphibiousNodeEvaluator
    return out;
  };
  /** SwimNodeEvaluator: клетка годится, если моб в ней весь в воде */
  const sea = (x: number, y: number, z: number) => y >= minY && fluidOf(get(x, y, z) ?? undefined)?.t === 'water';
  const wet = (x: number, y: number, z: number) => { for (let a = 0; a < W; a++) for (let b = 0; b < HT; b++) for (let c = 0; c < W; c++) { const s = y + b < minY ? 'x' : get(x + a, y + b, z + c); if (w.breach && !s && sea(x + a, y + b - 1, z + c)) { const n = upd(x, y, z, PT.BREACH, cost(PT.BREACH)); if (!fluidOf(get(x, y, z) ?? undefined)) n.malus += 8; return n; } if (!sea(x + a, y + b, z + c)) return null; } return upd(x, y, z, PT.WATER, cost(PT.WATER)); };
  const nearSwim = (c: Node) => { const l = SWIM.map(d => wet(c.x + d[0], c.y + d[1], c.z + d[2])), out = l.filter(n => n && !n.closed) as Node[]; for (const [a, b] of CROSS) if (l[a] && l[b]) { const n = wet(c.x + SWIM[a][0] + SWIM[b][0], c.y, c.z + SWIM[a][2] + SWIM[b][2]); if (n && !n.closed) out.push(n); } return out; };
  const nearFly = (c: Node) => { const l: (Node | null)[] = [], out: Node[] = []; for (const [dx, dy, dz, need] of FLY) { const x = c.x + dx, y = c.y + dy, z = c.z + dz, t = type(x, y, z), m = cost(t), n = m >= 0 ? upd(x, y, z, t, m) : null; if (n && t === PT.WALKABLE) n.malus++; l.push(n); if (n && !n.closed && need.every(i => l[i])) out.push(n); } return out; };
  const startFly = (): Node => {
    let y = Math.floor(e.y + .5); if (w.float && w.inFluid) { y = by; while (/^minecraft:water\b/.test(get(bx, y, bz) ?? '')) y++; } const mk = (x: number, y: number, z: number) => { const n = node(x, y, z); n.type = type(x, y, z); n.malus = cost(n.type); return n; };
    if (cost(type(bx, y, bz)) < 0) { const p = Math.max(0, f32(1.1) - width), q = Math.max(0, f32(1.1) - ht), lo = [e.x - hw - p, e.y - q, e.z - hw - p].map(Math.floor), hi = [e.x + hw + p, e.y + ht + q, e.z + hw + p].map(Math.floor);
      for (let i = 0; i < 10 && w.rnd; i++) { const c = lo.map((v, k) => v + w.rnd!.int(hi[k] - v + 1)); if (cost(type(c[0], c[1], c[2])) >= 0) return mk(c[0], c[1], c[2]); } }
    return mk(bx, y, bz);
  };
  // BinaryHeap: при равной цене порядок зависит от кучи — такая же, как в игре
  const heap: Node[] = [];
  const up = (i: number) => { const n = heap[i]; while (i > 0) { const p = i - 1 >> 1; if (!(n.f < heap[p].f)) break; heap[i] = heap[p]; heap[i].i = i; i = p; } heap[i] = n; n.i = i; };
  const down = (i: number) => { const n = heap[i]; for (;;) { const l = 1 + (i << 1), r = l + 1; if (l >= heap.length) break; const lf = heap[l].f, rf = r < heap.length ? heap[r].f : Infinity, c = lf < rf ? l : r; if (!(Math.min(lf, rf) < n.f)) break; heap[i] = heap[c]; heap[i].i = i; i = c; } heap[i] = n; n.i = i; };
  const goals = (typeof target[0] === 'number' ? [target as number[]] : target as number[][]).map(c => ({ c, x: c[0], y: c[1], z: c[2], best: null as Node | null, h: Infinity })), far = (n: Node, t: typeof goals[0]) => Math.abs(t.x - n.x) + Math.abs(t.y - n.y) + Math.abs(t.z - n.z); let met: typeof goals = [];
  const est = (n: Node) => { let r = Infinity; for (const t of goals) { const h = dist(n, t); if (h < t.h) { t.h = h; t.best = n; } r = Math.min(r, h); } return r; };
  const from = w.nav === 'swim' ? node(Math.floor(e.x - hw), Math.floor(e.y + .5), Math.floor(e.z - hw)) : w.nav === 'fly' ? startFly() : start(), next = w.nav === 'swim' ? nearSwim : w.nav === 'fly' ? nearFly : near; from.h = est(from); from.f = from.h; heap.push(from); from.i = 0;
  for (let count = 1; heap.length && count < w.range; count++) {
    const cur = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; down(0); } cur.i = -1; cur.closed = true;
    met = goals.filter(t => far(cur, t) <= reach); if (met.length) break;
    if (dist(cur, from) >= maxLen) continue;
    for (const n of next(cur)) {
      const d = (w.flat ? flatDist : dist)(cur, n), g = f32(f32(cur.g + d) + n.malus); n.walked = f32(cur.walked + d);
      if (n.walked < maxLen && (n.i < 0 || g < n.g)) { n.from = cur; n.g = g; n.h = f32(est(n) * 1.5); const f = f32(n.g + n.h);
        if (n.i >= 0) { const old = n.f; n.f = f; if (f < old) up(n.i); else down(n.i); } else { n.f = f; heap.push(n); up(heap.length - 1); } }
    }
  }
  const ok = met.length > 0, all = (ok ? met : goals).map(t => { const nodes: Node[] = []; for (let n: Node | null = t.best; n; n = n.from) nodes.unshift(n); return { nodes, next: 0, target: t.c, ok, d: ok ? 0 : far(nodes[nodes.length - 1], t) }; });
  const { d: _, ...path } = all.reduce((a, b) => b.d < a.d || b.d === a.d && b.nodes.length < a.nodes.length ? b : a); return path;
}
