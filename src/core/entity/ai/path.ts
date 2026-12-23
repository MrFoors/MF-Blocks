// Поиск пути мобов — как в игре: вид клетки (PathType — из данных игры, у каждого состояния), WalkNodeEvaluator (соседи: шаг, прыжок на 1.125,
// спуск до 3 блоков, углы), PathFinder (A* с запасом 1.5 и двоичной кучей — порядок равных клеток от неё). Двери открывает только житель.
import { info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { boxesNear, dims, f32, type Ent, type Get } from '../base.ts';

/** PathType.ordinal */
export const PT = { BLOCKED: 0, OPEN: 1, WALKABLE: 2, DOOR: 3, TRAPDOOR: 4, SNOW: 5, ON_SNOW: 6, FENCE: 7, LAVA: 8, WATER: 9, WATER_BORDER: 10, RAIL: 11, NO_RAIL: 12, NEAR_FIRE: 13, FIRE: 14, NEAR_DAMAGE: 15, DAMAGE: 16, DOOR_OPEN: 17, DOOR_WOOD: 18, DOOR_IRON: 19,
  BREACH: 20, LEAVES: 21, HONEY: 22, COCOA: 23, CAUTIOUS: 24, ON_TRAPDOOR: 25, NEAR_DANGER_BIG: 26 } as const;
/** цена клетки (PathType.getMalus): меньше нуля — нельзя */
const MALUS = [-1, 0, 0, 0, 0, -1, 0, -1, -1, 8, 8, 0, -1, 8, 16, 8, -1, 0, -1, -1, 4, -1, 8, 0, 0, 0, 4];
/** чем моб отличается: свои цены, умеет ли плавать (canFloat) */
export type Walker = { get: Get, minY: number, e: Ent, inFluid: boolean, float: boolean, malus?: Record<number, number>, /** сколько клеток перебрать (FOLLOW_RANGE × 16) */ range: number, /** с какой высоты спрыгнет */ drop?: number, /** открывает двери рукой (canOpenDoors) */ doors?: boolean };
export const malusOf = (w: Pick<Walker, 'malus'>, t: number) => w.malus?.[t] ?? MALUS[t];

/** вид клетки сам по себе (getPathTypeFromState); под полом сцены — сплошной блок */
const raw = (get: Get, minY: number, x: number, y: number, z: number) => { if (y < minY) return PT.BLOCKED; const s = get(x, y, z); return s ? info(s)?.path ?? PT.BLOCKED : PT.OPEN; };
/** getPathTypeStatic: пустая клетка — по тому, что под ней и вокруг */
export function pathType(get: Get, minY: number, x: number, y: number, z: number): number {
  const t = raw(get, minY, x, y, z); if (t !== PT.OPEN || y < minY) return t;
  const b = raw(get, minY, x, y - 1, z);
  if (b === PT.OPEN || b === PT.WATER || b === PT.LAVA || b === PT.WALKABLE) return PT.OPEN;
  if (b === PT.FIRE || b === PT.DAMAGE || b === PT.HONEY || b === PT.CAUTIOUS) return b;
  if (b === PT.SNOW) return PT.ON_SNOW; if (b === PT.TRAPDOOR) return PT.ON_TRAPDOOR;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { if (!dx && !dz) continue; // checkNeighbourBlocks
    const n = raw(get, minY, x + dx, y + dy, z + dz);
    if (n === PT.DAMAGE) return PT.NEAR_DAMAGE; if (n === PT.FIRE || n === PT.LAVA) return PT.NEAR_FIRE; if (n === PT.WATER) return PT.WATER_BORDER; if (n === PT.CAUTIOUS) return n; }
  return PT.WALKABLE;
}
/** верх пола под клеткой (getFloorLevel) */
export function floorLevel(get: Get, minY: number, x: number, y: number, z: number) {
  if (y - 1 < minY) return y; const s = get(x, y - 1, z), c = s ? info(s)?.collision : null; let top = 0;
  if (c) for (const b of c) top = Math.max(top, b[4] + .5); return y - 1 + top;
}
export type Node = { x: number, y: number, z: number, i: number, g: number, h: number, f: number, from: Node | null, closed: boolean, walked: number, malus: number, type: number };
export type Path = { nodes: Node[], next: number, target: number[], /** дошёл ли до цели (canReach) */ ok: boolean };
const dist = (a: Node, b: { x: number, y: number, z: number }) => { const x = f32(b.x - a.x), y = f32(b.y - a.y), z = f32(b.z - a.z); return f32(Math.sqrt(f32(f32(f32(x * x) + f32(y * y)) + f32(z * z)))); };
/** Direction.Plane.HORIZONTAL: север, восток, юг, запад — по часовой */
const H = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** PathFinder.findPath: до клетки target (или рядом — reach); целей несколько — до той, что ближе; null не бывает: не дошёл — путь к ближайшей */
export function findPath(w: Walker, target: number[] | number[][], reach: number, maxLen: number): Path {
  const { get, minY, e } = w, [hw, ht] = dims(e), width = f32(hw * 2), W = Math.floor(f32(width + 1)), HT = Math.floor(f32(f32(ht) + 1)), cost = (t: number) => malusOf(w, t);
  const nodes = new Map<string, Node>(), types = new Map<string, number>(), at = (x: number, y: number, z: number) => pathType(get, minY, x, y, z);
  const node = (x: number, y: number, z: number) => { const k = x + ',' + y + ',' + z; let n = nodes.get(k); if (!n) nodes.set(k, n = { x, y, z, i: -1, g: 0, h: 0, f: 0, from: null, closed: false, walked: 0, malus: 0, type: PT.BLOCKED }); return n; };
  const bx = Math.floor(e.x), by = Math.floor(e.y), bz = Math.floor(e.z), onRail = at(bx, by, bz) === PT.RAIL || at(bx, by - 1, bz) === PT.RAIL;
  /** getPathTypeOfMob: всё, что заденет коробка моба, — самое дорогое */
  const type = (x: number, y: number, z: number) => { const k = x + ',' + y + ',' + z, c = types.get(k); if (c !== undefined) return c; const r = ofMob(x, y, z); types.set(k, r); return r; };
  const ofMob = (x: number, y: number, z: number) => {
    const set = new Set<number>(); for (let a = 0; a < W; a++) for (let b = 0; b < HT; b++) for (let c = 0; c < W; c++) { let t = at(x + a, y + b, z + c); if (t === PT.RAIL && !onRail) t = PT.NO_RAIL; if (t === PT.DOOR_WOOD && w.doors) t = PT.DOOR; set.add(t); }
    if (set.size === 1) return [...set][0]; if (set.has(PT.FENCE)) return PT.FENCE; if (set.has(PT.NO_RAIL)) return PT.NO_RAIL;
    let hi: number = PT.BLOCKED, m = cost(hi); for (const t of [...set].sort((p, q) => p - q)) { const v = cost(t); if (v < 0) return t; if (v >= m) { m = v; hi = t; } }
    const cur = at(x, y, z); if (W > 1) return cost(cur) < m && cost(PT.NEAR_DANGER_BIG) < m ? PT.NEAR_DANGER_BIG : hi;
    return cur === PT.OPEN && hi !== PT.OPEN && m === 0 ? PT.OPEN : hi;
  };
  const level = (x: number, y: number, z: number) => w.float && y >= minY && fluidOf(get(x, y, z) ?? undefined) ? y + .5 : floorLevel(get, minY, x, y, z);
  const hits = (a: number[]) => boxesNear(get, minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7);
  const upd = (x: number, y: number, z: number, t: number, c: number) => { const n = node(x, y, z); n.type = t; n.malus = Math.max(n.malus, c); return n; }, blocked = (x: number, y: number, z: number) => { const n = node(x, y, z); n.type = PT.BLOCKED; n.malus = -1; return n; };
  const partial = (t: number) => t === PT.FENCE || t === PT.DOOR_WOOD || t === PT.DOOR_IRON;
  const reachable = (to: Node) => { const d = [to.x - e.x + hw, to.y - e.y + ht / 2, to.z - e.z + hw], n = Math.ceil(Math.hypot(...d) / ((hw * 4 + ht) / 3)); // canReachWithoutCollision
    let a = [e.x - hw, e.y, e.z - hw, e.x + hw, e.y + ht, e.z + hw]; for (let i = 1; i <= n; i++) { a = a.map((v, j) => v + d[j % 3] * f32(1 / n)); if (hits(a)) return false; } return true; };
  /** findAcceptedNode: можно ли в соседнюю клетку — так, прыжком выше или спрыгнув */
  const accept = (x: number, y: number, z: number, jump: number, h: number, dir: number[], cur: number): Node | null => {
    if (level(x, y, z) - h > 1.125) return null;
    const t = type(x, y, z), c = cost(t); let best: Node | null = c >= 0 ? upd(x, y, z, t, c) : null;
    if (partial(cur) && best && best.malus >= 0 && !reachable(best)) best = null;
    if (t === PT.WALKABLE) return best;
    if ((!best || best.malus < 0) && jump > 0 && t !== PT.FENCE && t !== PT.NO_RAIL && t !== PT.TRAPDOOR && t !== PT.SNOW) { // tryJumpOn
      const up = accept(x, y + 1, z, jump - 1, h, dir, cur); if (!up || width >= 1 || up.type !== PT.OPEN && up.type !== PT.WALKABLE) return up;
      const cx = x - dir[0] + .5, cz = z - dir[1] + .5; return hits([cx - width / 2, level(Math.floor(cx), y + 1, Math.floor(cz)) + .001, cz - width / 2, cx + width / 2, ht + level(up.x, up.y, up.z) - .002, cz + width / 2]) ? null : up;
    }
    if (t === PT.WATER && !w.float) { for (let q = y - 1; q > minY; q--) { const l = type(x, q, z); if (l !== PT.WATER) return best; best = upd(x, q, z, l, cost(l)); } return best; } // tryFindFirstNonWaterBelow
    if (t === PT.OPEN) { for (let q = y - 1; q >= minY; q--) { if (y - q > (w.drop ?? 3)) return blocked(x, q, z); const l = type(x, q, z); if (l !== PT.OPEN) return cost(l) >= 0 ? upd(x, q, z, l, cost(l)) : blocked(x, q, z); } return blocked(x, y, z); } // tryFindFirstGroundNodeBelow
    if (partial(t) && !best) { best = node(x, y, z); best.closed = true; best.type = t; best.malus = MALUS[t]; }
    return best;
  };
  const start = (): Node => { // getStart
    let sy = by; const at0 = (y: number) => y < minY ? undefined : get(bx, y, bz) ?? undefined;
    if (w.float && w.inFluid) { while (fluidOf(at0(sy))) sy++; if (sy > by || !fluidOf(at0(by))) sy--; }
    else if (e.onGround) sy = Math.floor(e.y + .5);
    else { let q = Math.floor(e.y + 1); while (q > minY) { sy = q; q--; const t = raw(get, minY, bx, q, bz); if (get(bx, q, bz) && (t === PT.BLOCKED || t === PT.LEAVES || partial(t))) break; } }
    const can = (x: number, z: number) => { const t = type(x, sy, z); return t !== PT.OPEN && cost(t) >= 0; }, mk = (x: number, z: number) => { const n = node(x, sy, z); n.type = type(x, sy, z); n.malus = cost(n.type); return n; };
    if (!can(bx, bz)) for (const [dx, dz] of [[-hw, -hw], [-hw, hw], [hw, -hw], [hw, hw]]) { const x = Math.floor(e.x + dx), z = Math.floor(e.z + dz); if (can(x, z)) return mk(x, z); }
    return mk(bx, bz);
  };
  const near = (cur: Node): Node[] => { // getNeighbors
    const out: Node[] = [], above = type(cur.x, cur.y + 1, cur.z), here = type(cur.x, cur.y, cur.z), jump = cost(above) >= 0 && here !== PT.HONEY ? 1 : 0, h = level(cur.x, cur.y, cur.z);
    const side = H.map(d => { const n = accept(cur.x + d[0], cur.y, cur.z + d[1], jump, h, d, here); if (n && !n.closed && (n.malus >= 0 || cur.malus < 0)) out.push(n); return n; });
    H.forEach((d, i) => { const j = (i + 1) % 4, ew = side[i], ns = side[j]; // isDiagonalValid
      if (!ns || !ew || ns.y > cur.y || ew.y > cur.y || ew.type === PT.DOOR || ns.type === PT.DOOR || width > 1 && (ew.malus > 0 || ns.malus > 0)) return;
      const posts = ns.type === PT.FENCE && ew.type === PT.FENCE && width < .5; if (!((ns.y < cur.y || ns.malus >= 0 || posts) && (ew.y < cur.y || ew.malus >= 0 || posts))) return;
      const n = accept(cur.x + d[0] + H[j][0], cur.y, cur.z + d[1] + H[j][1], jump, h, d, here); if (n && !n.closed && n.type !== PT.DOOR && n.malus >= 0) out.push(n); });
    return out;
  };
  // BinaryHeap: при равной цене порядок зависит от кучи — такая же, как в игре
  const heap: Node[] = [];
  const up = (i: number) => { const n = heap[i]; while (i > 0) { const p = i - 1 >> 1; if (!(n.f < heap[p].f)) break; heap[i] = heap[p]; heap[i].i = i; i = p; } heap[i] = n; n.i = i; };
  const down = (i: number) => { const n = heap[i]; for (;;) { const l = 1 + (i << 1), r = l + 1; if (l >= heap.length) break; const lf = heap[l].f, rf = r < heap.length ? heap[r].f : Infinity, c = lf < rf ? l : r; if (!(Math.min(lf, rf) < n.f)) break; heap[i] = heap[c]; heap[i].i = i; i = c; } heap[i] = n; n.i = i; };
  const goals = (typeof target[0] === 'number' ? [target as number[]] : target as number[][]).map(c => ({ c, x: c[0], y: c[1], z: c[2], best: null as Node | null, h: Infinity })), far = (n: Node, t: typeof goals[0]) => Math.abs(t.x - n.x) + Math.abs(t.y - n.y) + Math.abs(t.z - n.z); let met: typeof goals = [];
  const est = (n: Node) => { let r = Infinity; for (const t of goals) { const h = dist(n, t); if (h < t.h) { t.h = h; t.best = n; } r = Math.min(r, h); } return r; };
  const from = start(); from.h = est(from); from.f = from.h; heap.push(from); from.i = 0;
  for (let count = 1; heap.length && count < w.range; count++) {
    const cur = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; down(0); } cur.i = -1; cur.closed = true;
    met = goals.filter(t => far(cur, t) <= reach); if (met.length) break;
    if (dist(cur, from) >= maxLen) continue;
    for (const n of near(cur)) {
      const d = dist(cur, n), g = f32(f32(cur.g + d) + n.malus); n.walked = f32(cur.walked + d);
      if (n.walked < maxLen && (n.i < 0 || g < n.g)) { n.from = cur; n.g = g; n.h = f32(est(n) * 1.5); const f = f32(n.g + n.h);
        if (n.i >= 0) { const old = n.f; n.f = f; if (f < old) up(n.i); else down(n.i); } else { n.f = f; heap.push(n); up(heap.length - 1); } }
    }
  }
  const ok = met.length > 0, all = (ok ? met : goals).map(t => { const nodes: Node[] = []; for (let n: Node | null = t.best; n; n = n.from) nodes.unshift(n); return { nodes, next: 0, target: t.c, ok, d: ok ? 0 : far(nodes[nodes.length - 1], t) }; });
  const { d: _, ...path } = all.reduce((a, b) => b.d < a.d || b.d === a.d && b.nodes.length < a.nodes.length ? b : a); return path;
}
