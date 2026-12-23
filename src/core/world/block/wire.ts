// Провод редстоуна (RedstoneWireBlock, DefaultRedstoneWireEvaluator)
import { parse, str } from '../blocks.ts';
import { faceFull, sturdyTop } from '../shapes.ts';
import type { Redstone } from '../redstone.ts';
import { D, DIRS, HORIZ, K, OPP, P, SOURCE, around, conductorOf, type Block, type Dir, type Info } from './block.ts';

type Get = (dx: number, dy: number, dz: number) => string | undefined;
type Full = (s: string) => boolean;
const on = (v?: string) => !!v && v !== 'none';

// ─── куда тянется ───
/** к блоку s (направление — от провода к нему; null — сверху или снизу: тогда только к проводу). Повторитель — только вдоль своей оси, наблюдатель — только сзади */
function wireTo(s: string | undefined, dir: Dir | null) {
  if (!s) return false; const { name: n, props: p } = parse(s);
  if (n === 'redstone_wire') return true;
  if (!dir || !SOURCE.test(n)) return false;
  if (n === 'repeater') return p.facing === dir || p.facing === OPP[dir];
  if (n === 'observer') return p.facing === dir;
  return true;
}
/** getConnectingSide: вбок, вверх по блоку или нет */
function side(get: Get, full: Full, d: Dir, canUp: boolean): string {
  const [a, , c] = D[d], rel = get(a, 0, c);
  if (canUp) { const n = rel && parse(rel).name; if (n && (n.endsWith('_trapdoor') || sturdyTop(rel) || n === 'hopper') && wireTo(get(a, 1, c), null)) return faceFull(rel, OPP[d]) ? 'up' : 'side'; }
  return !wireTo(rel, d) && (conductorOf(rel, full) || !wireTo(get(a, -1, c), null)) ? 'none' : 'side';
}
const sides = (get: Get, full: Full) => { const canUp = !conductorOf(get(0, 1, 0), full), now: Record<string, string> = {}; for (const d of HORIZ) now[d] = side(get, full, d, canUp); return now; };
/** одна связь или ни одной — линия через клетку: нет north/south — east и west «вбок», и наоборот */
function through(now: Record<string, string>) {
  const ns = !on(now.north) && !on(now.south), ew = !on(now.east) && !on(now.west);
  if (ns) { if (!on(now.west)) now.west = 'side'; if (!on(now.east)) now.east = 'side'; }
  if (ew) { if (!on(now.north)) now.north = 'side'; if (!on(now.south)) now.south = 'side'; }
  return now;
}
/** getConnectionState: все стороны заново; была точкой и осталась — точка */
function connect(power: string, wasDot: boolean, get: Get, full: Full) {
  const now = sides(get, full); return str('redstone_wire', { power, ...(wasDot && !HORIZ.some(d => on(now[d])) ? now : through(now)) });
}
/** провод в клетке после правки: get(dx, dy, dz) — соседи; placed — только что поставили */
export function wireState(state: string, get: Get, full: Full, placed: boolean) {
  const { name, props } = parse(state); if (name !== 'redstone_wire') return state;
  const now = sides(get, full), old = HORIZ.map(d => on(props[d])), con = HORIZ.map(d => on(now[d])), keep = str(name, { ...props, ...now });
  if (!placed && !old.some(Boolean) && !con.some(Boolean)) return keep; // точка остаётся точкой
  if (!placed && !old.every(Boolean) && con.every((v, i) => v === old[i])) return keep; // связи те же — только вверх/вбок
  return str(name, { ...props, ...through(now) });
}

// ─── сила ───
export const powerOf = (r: Redstone, s: string | undefined) => { const i = r.of(s); return i?.n === 'redstone_wire' ? +i.p.power || 0 : 0; };
function target(r: Redstone, x: number, y: number, z: number) {
  r.wireOff = true; const block = r.bestNeighbor(x, y, z); r.wireOff = false; if (block === 15) return 15;
  let w = 0; const above = r.get(x, y + 1, z);
  for (const d of HORIZ) {
    const X = x + D[d][0], Z = z + D[d][2], ns = r.get(X, y, Z); w = Math.max(w, powerOf(r, ns));
    if (r.conductor(ns) && !r.conductor(above)) w = Math.max(w, powerOf(r, r.get(X, y + 1, Z))); else if (!r.conductor(ns)) w = Math.max(w, powerOf(r, r.get(X, y - 1, Z)));
  }
  return Math.max(block, w - 1);
}
/** порядок обхода HashSet<BlockPos> в игре (updatePowerStrength оповещает клетку и 6 соседей из HashSet): ёмкость 16,
 *  корзина = (hash ^ hash >>> 16) & 15, hash = (y + z·31)·31 + x (Vec3i.hashCode); в одной корзине — в порядке добавления */
function hashOrder(pts: number[][]) {
  const idx = (p: number[]) => { const h = (Math.imul((p[1] + Math.imul(p[2], 31)) | 0, 31) + p[0]) | 0; return (h ^ (h >>> 16)) & 15; };
  return pts.map((p, n) => [idx(p), n, p] as [number, number, number[]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(e => e[2]);
}
const isWire = (r: Redstone, x: number, y: number, z: number) => r.of(r.get(x, y, z))?.n === 'redstone_wire';
/** updateIndirectNeighbourShapes: сменил вид — провода по диагонали (на ступень ниже и выше) пересчитывают сторону к нему, если он смотрит туда и рядом не провод */
function indirect(r: Redstone, x: number, y: number, z: number, i: Info) {
  for (const d of HORIZ) {
    if (!on(i.p[d])) continue; const X = x + D[d][0], Z = z + D[d][2]; if (isWire(r, X, y, Z)) continue;
    for (const Y of [y - 1, y + 1]) if (isWire(r, X, Y, Z)) r.shapeOne(K(X, Y, Z), OPP[d]);
  }
}
/** updateNeighborsOfNeighboringWires: поставили или убрали — соседние провода по углам */
function corners(r: Redstone, x: number, y: number, z: number) {
  const corner = (X: number, Y: number, Z: number) => { if (isWire(r, X, Y, Z)) r.bump(X, Y, Z); };
  for (const d of HORIZ) corner(x + D[d][0], y, z + D[d][2]);
  for (const d of HORIZ) { const X = x + D[d][0], Z = z + D[d][2]; corner(X, r.conductor(r.get(X, y, Z)) ? y + 1 : y - 1, Z); }
}

const signal: Block['signal'] = (r, i, k, dir) => {
  if (r.wireOff || dir === 'down') return 0; const { p } = i, pw = +p.power || 0; if (!pw || dir === 'up') return pw;
  // стороны — по миру сейчас, а не из состояния (соседа увёз поршень — провод уже «смотрит» иначе: дюп TNT)
  const [X, Y, Z] = P(k), live = r.of(connect(p.power, HORIZ.every(h => !on(p[h])), (a, b, c) => r.get(X + a, Y + b, Z + c), r.full))!; return on(live.p[OPP[dir]]) ? pw : 0;
};
export const wire: Block = {
  signal, direct: signal, side: true,
  changed: (r, x, y, z, i) => { const t = target(r, x, y, z); if (t !== (+i.p.power || 0)) r.setState(x, y, z, i, { power: String(t) }); },
  notify: (r, x, y, z, _i, k) => { r.shape(k); for (const p of hashOrder([[x, y, z], ...DIRS.map(d => [x + D[d][0], y + D[d][1], z + D[d][2]])])) r.multi(p[0], p[1], p[2]); return true; }, // флаг 2 (формы), потом клетка и 6 соседей, каждой — 6 соседей
  shaped: (r, x, y, z, i, k, d, s) => { // сверху — все стороны заново; сбоку — только эта сторона, если связь та же и он не крест, иначе заново из креста с этой стороной
    if (d === 'down') return; const get: Get = (a, b, c) => r.get(x + a, y + b, z + c); let ns: string;
    if (d === 'up') ns = connect(i.p.power, HORIZ.every(h => !on(i.p[h])), get, r.full);
    else { const v = side(get, r.full, d, !r.conductor(get(0, 1, 0))); ns = on(v) === on(i.p[d]) && !HORIZ.every(h => on(i.p[h])) ? str(i.n, { ...i.p, [d]: v }) : connect(i.p.power, false, get, r.full); }
    if (ns !== s) { r.setQuiet(k, ns); indirect(r, x, y, z, i); indirect(r, x, y, z, r.of(ns)!); } // флаг без 1 — соседи не узнают
  },
  placed: (r, x, y, z) => { r.multi(x, y + 1, z); r.multi(x, y - 1, z); corners(r, x, y, z); }, removed: (r, x, y, z, i, k) => { around(r, x, y, z, i, k); corners(r, x, y, z); },
  relinked: (r, x, y, z, i, was) => { r.src = i.n; for (const d of HORIZ) { const X = x + D[d][0], Z = z + D[d][2]; if (on(i.p[d]) !== on(was.p[d]) && r.conductor(r.get(X, y, Z))) r.multi(X, y, Z, OPP[d]); } }, // крест ↔ точка: где связь сменилась, соседи проводящего блока узнают
};
