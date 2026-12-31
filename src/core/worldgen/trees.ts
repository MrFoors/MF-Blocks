// Деревья, упавшие стволы и большие грибы при создании мира (TreeFeature, FallenTreeFeature, AbstractHugeMushroomFeature) — по файлам игры, бросок в бросок.
// Деревья из саженцев — отдельно, core/world/trees.ts: там случайное своё, порядок бросков не важен.
import type { GameRandom } from '../random.ts';
import { mcos, msin } from '../mth.ts';
import { fluidOf } from '../world/fluid.ts';
import { FLAG, info } from '../world/game.ts';
import { faceFull } from '../world/shapes.ts';
import { LITTER, lies, needsSupport, settle } from '../world/support.ts';
import { state } from '../structure/site.ts';
import type { Region } from './chunk.ts';
import type { Feature } from './features.ts';
import { carpetAt } from './plants.ts';
import { holds, int, name, nameOf, oneOf, pick, soft, test, type Pick, type Tags, type Test } from './blocks.ts';

export type V = [number, number, number]; export type Dir = readonly [string, number, number, number];
/** куда растёт крона: точка, прибавка к радиусу, ствол 2×2 */ type Tip = { p: V, wide: number, big: boolean };
const f = Math.fround, bare = (s: string) => s.replace('minecraft:', ''), PI2 = f(Math.PI * 2);
const N: Dir = ['north', 0, 0, -1], EA: Dir = ['east', 1, 0, 0], SO: Dir = ['south', 0, 0, 1], W: Dir = ['west', -1, 0, 0];
export const FLAT = [N, EA, SO, W], ALL: Dir[] = [['down', 0, -1, 0], ['up', 0, 1, 0], N, SO, W, EA], OPP: Record<string, string> = { up: 'down', down: 'up', north: 'south', south: 'north', west: 'east', east: 'west' };
export const go = (p: V, d: Dir, n = 1): V => [p[0] + d[1] * n, p[1] + d[2] * n, p[2] + d[3] * n], up = (p: V, n = 1): V => [p[0], p[1] + n, p[2]], back = (d: Dir) => FLAT[(FLAT.indexOf(d) + 2) % 4], right = (d: Dir) => FLAT[(FLAT.indexOf(d) + 1) % 4];
const axis = (d: Dir) => d[1] ? 'x' : d[3] ? 'z' : 'y';
const turned = (s: string, a: string) => s.replace(/axis=\w/, 'axis=' + a), wet = (w: Region, p: V) => fluidOf(w.get(...p))?.t === 'water', dry = (s: string, yes: boolean) => s.replace(/waterlogged=\w+/, 'waterlogged=' + yes);
/** Util.shuffle */ export function shuffled<T>(l: T[], r: GameRandom) { l = [...l]; for (let i = l.length; i > 1; i--) { const j = r.int(i), t = l[i - 1]; l[i - 1] = l[j]; l[j] = t; } return l; }

/** набор клеток с порядком HashSet игры: от него зависит, кому достанется следующий бросок и какое расстояние запишется в листву.
 *  Корзины по хешу, внутри — как добавляли; таблица растёт вдвое. ponytail: корзина из восьми и больше в игре становится деревом — на деревьях не встречается */
export class Cells {
  /** номер клетки: дерево меньше 1024 блоков — младших битов хватает; строка была вдвое медленнее */ private key(p: V) { return p[1] + 64 << 20 | (p[2] & 1023) << 10 | p[0] & 1023; } private keys = new Set<number>(); private table: V[][] = Array.from({ length: 16 }, () => []); private low = 0; get size() { return this.keys.size; }
  private at(p: V) { const h = Math.imul(p[1] + Math.imul(p[2], 31) | 0, 31) + p[0] | 0; return (h ^ h >>> 16) & this.table.length - 1; }
  has(p: V) { return this.keys.has(this.key(p)); }
  add(p: V) {
    const k = this.key(p); if (this.keys.has(k)) return; this.keys.add(k); const b = this.at(p); this.table[b].push([...p]); this.low = Math.min(this.low, b);
    if (this.keys.size > this.table.length * .75) { const old = this.table; this.low = 0; this.table = Array.from({ length: old.length * 2 }, () => []); for (const l of old) for (const q of l) this.table[this.at(q)].push(q); }
  }
  /** то же без остановок на каждой клетке */ each(f: (p: V) => void) { for (const l of this.table) for (const p of l) f(p); }
  *values() { for (const l of this.table) yield* l; }
  /** достать первую */ take() { while (!this.table[this.low].length) this.low++; const p = this.table[this.low].shift()!; this.keys.delete(this.key(p)); return p; }
  /** как в TreeDecorator.Context: устойчиво по высоте */ sorted() { return [...this.values()].sort((a, b) => a[1] - b[1]); }
}

/** общее для деревьев и стволов: что можно заменить, чем украшают */
type Rules = { free: Set<string>, leaves: Set<string>, logs: Set<string>, /** trunkFar */ far: Map<string, number> };
const rules = (t: Tags): Rules => ({ free: t.replaceable_by_trees, leaves: t.leaves, logs: t.logs, far: new Map() });
const air = (n: string) => n === 'air' || n === 'cave_air', open = (w: Region, k: Rules, p: V) => { const n = name(w, ...p); return air(n) || k.free.has(n); };

/** одно дерево, пока оно растёт */
class Tree {
  readonly w: Region; readonly r: GameRandom; readonly o: Kind; logs = new Cells(); leaves = new Cells(); roots = new Cells(); extra = new Cells();
  constructor(w: Region, r: GameRandom, o: Kind) { this.w = w; this.r = r; this.o = o; }
  put(to: Cells, p: V, s: string) { to.add(p); this.w.set(...p, s); }
  /** ствол пройдёт сквозь клетку */ valid(p: V) { return open(this.w, this.o.k, p) || !!this.o.through?.has(name(this.w, ...p)); }
  free(p: V) { return this.valid(p) || this.o.k.logs.has(name(this.w, ...p)); }
  below(p: V) { const q = up(p, -1), s = this.o.below(this.w, this.r, ...q); if (s) this.put(this.logs, q, s); }
  log(p: V, a?: string) { if (!this.valid(p)) return false; const s = this.o.trunk(this.w, this.r, ...p)!; this.put(this.logs, p, a ? turned(s, a) : s); return true; }
  leaf(p: V) { const was = this.w.get(...p); if (was?.includes('persistent=true') || !open(this.w, this.o.k, p)) return false; const q = fluidOf(was); this.put(this.leaves, p, dry(this.o.foliage(this.w, this.r, ...p)!, q?.t === 'water' && q.a >= 8)); return true; }
  /** ряд кроны; skip — пропустить ли клетку (по расстоянию от ствола) */
  row(o: V, n: number, y: number, big: boolean, skip: (x: number, y: number, z: number, n: number) => boolean, corner?: (x: number, z: number) => boolean) {
    const e = big ? 1 : 0, m = (v: number) => big ? Math.min(Math.abs(v), Math.abs(v - 1)) : Math.abs(v);
    for (let x = -n; x <= n + e; x++) for (let z = -n; z <= n + e; z++) if (!corner?.(x, z) && !skip(m(x), y, m(z), n)) this.leaf([o[0] + x, o[1] + y, o[2] + z]);
  }
}

// ─── стволы ───
const four = (p: V): V[] => [p, go(p, EA), go(p, SO), go(go(p, SO), EA)], tip = (p: V, wide = 0, big = false): Tip => ({ p, wide, big });
type Trunk = (t: Tree, h: number, o: V, j: any) => Tip[];
const giant: Trunk = (t, h, o) => { four(o).forEach(p => t.below(p)); for (let y = 0; y < h; y++) for (const [x, z] of y < h - 1 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0]]) { const p: V = [o[0] + x, o[1] + y, o[2] + z]; if (t.free(p)) t.log(p); } return [tip(up(o, h), 0, true)]; };
const TRUNKS: Record<string, Trunk> = {
  straight_trunk_placer: (t, h, o) => { t.below(o); for (let y = 0; y < h; y++) t.log(up(o, y)); return [tip(up(o, h))]; },
  giant_trunk_placer: giant,
  mega_jungle_trunk_placer: (t, h, o) => {
    const out = giant(t, h, o, null), { r } = t; for (let b = h - 2 - r.int(4); b > Math.trunc(h / 2); b -= 2 + r.int(4)) { const a = f(r.float() * PI2); let x = 0, z = 0;
      for (let i = 0; i < 5; i++) { x = Math.trunc(f(1.5 + f(mcos(a) * i))); z = Math.trunc(f(1.5 + f(msin(a) * i))); t.log([o[0] + x, o[1] + b - 3 + (i >> 1), o[2] + z]); } out.push(tip([o[0] + x, o[1] + b, o[2] + z], -2)); } return out;
  },
  forking_trunk_placer: (t, h, o) => {
    t.below(o); const { r } = t, out: Tip[] = [], d = FLAT[r.int(4)], from = h - r.int(4) - 1; let n = 3 - r.int(3), x = o[0], z = o[2], top = NaN;
    for (let y = 0; y < h; y++) { if (y >= from && n > 0) { x += d[1]; z += d[3]; n--; } if (t.log([x, o[1] + y, z])) top = o[1] + y + 1; } if (top === top) out.push(tip([x, top, z], 1));
    const e = FLAT[r.int(4)]; if (e === d) return out; x = o[0]; z = o[2]; top = NaN; let y = from - r.int(2) - 1; n = 1 + r.int(3);
    for (; y < h && n > 0; n--, y++) if (y >= 1) { x += e[1]; z += e[3]; if (t.log([x, o[1] + y, z])) top = o[1] + y + 1; } if (top === top) out.push(tip([x, top, z])); return out;
  },
  dark_oak_trunk_placer: (t, h, o) => {
    four(o).forEach(p => t.below(p)); const { r } = t, d = FLAT[r.int(4)], from = h - r.int(4), end = o[1] + h - 1; let n = 2 - r.int(3), x = o[0], z = o[2];
    for (let y = 0; y < h; y++) { if (y >= from && n > 0) { x += d[1]; z += d[3]; n--; } const p: V = [x, o[1] + y, z], s = name(t.w, ...p); if (air(s) || t.o.k.leaves.has(s)) for (const q of four(p)) t.log(q); }
    const out = [tip([x, end, z], 0, true)]; for (let a = -1; a <= 2; a++) for (let b = -1; b <= 2; b++) if ((a < 0 || a > 1 || b < 0 || b > 1) && r.int(3) <= 0) { const len = r.int(3) + 2; for (let i = 0; i < len; i++) t.log([o[0] + a, end - i - 1, o[2] + b]); out.push(tip([o[0] + a, end, o[2] + b])); } return out;
  },
  fancy_trunk_placer: (t, tall, o) => {
    const { r } = t, h = tall + 2, trunk = Math.floor(h * .618), top = o[1] + trunk, ends: { p: V, base: number }[] = [{ p: up(o, h - 5), base: top }]; t.below(o);
    const limb = (a: V, b: V, build: boolean) => { const d = b.map((v, i) => v - a[i]), n = Math.max(...d.map(Math.abs)); if (!build && !n) return true; const k = d.map(v => f(v / n));
      for (let i = 0; i <= n; i++) { const p = a.map((v, q) => v + Math.floor(f(.5 + f(i * k[q])))) as V; if (build) { const x = Math.abs(p[0] - a[0]), z = Math.abs(p[2] - a[2]); t.log(p, Math.max(x, z) ? x >= z ? 'x' : 'z' : 'y'); } else if (!t.free(p)) return false; } return true; };
    const wide = (y: number) => { if (y < f(h * f(.3))) return -1; const q = f(h / 2), a = f(q - y); return a === 0 ? f(q * .5) : Math.abs(a) >= q ? 0 : f(f(Math.sqrt(f(f(q * q) - f(a * a)))) * .5); }, some = Math.min(1, Math.floor(1.382 + (h / 13) ** 2));
    for (let y = h - 5; y >= 0; y--) { const s = wide(y); if (s < 0) continue; for (let i = 0; i < some; i++) {
      const q = s * (r.float() + .328), a = f(r.float() * 2) * Math.PI, p: V = [o[0] + Math.floor(q * Math.sin(a) + .5), o[1] + y - 1, o[2] + Math.floor(q * Math.cos(a) + .5)]; if (!limb(p, up(p, 5), false)) continue;
      const x = o[0] - p[0], z = o[2] - p[2], b = p[1] - Math.sqrt(x * x + z * z) * .381, base = b > top ? top : Math.trunc(b); if (limb([o[0], base, o[2]], p, false)) ends.push({ p, base }); } }
    limb(o, up(o, trunk), true); const ok = (e: { base: number }) => e.base - o[1] >= h * .2; for (const e of ends) { const b: V = [o[0], e.base, o[2]]; if (b.join() !== e.p.join() && ok(e)) limb(b, e.p, true); } return ends.filter(ok).map(e => tip(e.p));
  },
  cherry_trunk_placer: (t, h, o, j) => {
    t.below(o); const { r } = t, u = { ...j.branch_start_offset_from_top, type: 'uniform' }, a = Math.max(0, h - 1 + int(u, r)); let b = Math.max(0, h - 1 + int({ ...u, max_inclusive: u.max_inclusive - 1 }, r)); if (b >= a) b++;
    const n = int(j.branch_count, r), high = n === 3 ? h : n >= 2 ? Math.max(a, b) + 1 : a + 1; for (let y = 0; y < high; y++) t.log(up(o, y)); const out = n === 3 ? [tip(up(o, high))] : [], d = FLAT[r.int(4)];
    const branch = (e: Dir, from: number) => { const end = h - 1 + int(j.branch_end_offset_from_top, r), away = from < high - 1 || end < from, q = up(go(o, e, int(j.branch_horizontal_length, r) + +away), end); let p = up(o, from);
      for (let i = away ? 2 : 1; i > 0; i--) t.log(p = go(p, e), axis(d)); const s = q[1] > p[1] ? 1 : -1;
      for (;;) { const far = Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); if (!far) break; const v = r.float() < f(Math.abs(q[1] - p[1]) / far); p = v ? up(p, s) : go(p, e); t.log(p, v ? undefined : axis(d)); } out.push(tip(up(q))); };
    branch(d, a); if (n >= 2) branch(back(d), b); return out;
  },
  poplar_trunk_placer: (t, h, o, j) => {
    t.below(o); const { r } = t, to = h - int(j.trunk_height_above_branches, r); for (let y = 0; y < h; y++) { t.log(up(o, y)); const l = shuffled(ALL, r).filter(d => !d[2]); if (y === to - 1) { const n = int(j.branch_amount, r); for (let i = 0; i < n; i++) t.log(go(up(o, y), l[i]), axis(l[i])); } } return [tip(up(o, to))];
  },
  bending_trunk_placer: (t, h, o, j) => {
    const { r } = t, d = FLAT[r.int(4)], out: Tip[] = []; let p = o; t.below(o); for (let i = 0; i < h; i++) { if (i + 1 >= h - 1 + r.int(2)) p = go(p, d); t.log(p); if (i >= (j.min_height_for_leaves ?? 1)) out.push(tip(p)); p = up(p); }
    for (let n = int(j.bend_length, r); n >= 0; n--) { t.log(p); out.push(tip(p)); p = go(p, d); } return out;
  },
  upwards_branching_trunk_placer: (t, h, o, j) => {
    const { r } = t, out: Tip[] = []; for (let i = 0; i < h; i++) { const p = up(o, i); if (t.log(p) && i < h - 1 && r.float() < f(j.place_branch_per_log_probability)) {
      const d = FLAT[r.int(4)], len = int(j.extra_branch_length, r); let at = Math.max(0, len - int(j.extra_branch_length, r) - 1), n = int(j.extra_branch_steps, r), y = p[1] + at, x = o[0], z = o[2];
      for (; at < h && n > 0; at++, n--) if (at >= 1) { y = p[1] + at; x += d[1]; z += d[3]; const q: V = [x, y, z]; if (t.log(q)) y++; out.push(tip(q)); } if (y - p[1] > 1) out.push(tip([x, y, z]), tip([x, y - 2, z])); }
      if (i === h - 1) out.push(tip(up(p))); } return out;
  },
};

// ─── кроны: high — высота, wide — радиус, place — сама крона ───
type Crown = { high: (r: GameRandom, h: number, j: any) => number, wide?: (r: GameRandom, n: number, trunk: number) => number, place: (t: Tree, a: Tip, h: number, n: number, off: number, j: any) => void };
const edge = (x: number, _y: number, z: number, n: number) => x === n && z === n && n > 0, round = (x: number, _y: number, z: number, n: number) => x + z >= 7 || x * x + z * z > n * n, fixed = (_r: GameRandom, _h: number, j: any) => j.height, asked = (r: GameRandom, _h: number, j: any) => int(j.height, r);
const CROWNS: Record<string, Crown> = {
  blob_foliage_placer: { high: fixed, place: (t, a, h, n, off) => { for (let y = off; y >= off - h; y--) t.row(a.p, Math.max(n + a.wide - 1 - Math.trunc(y / 2), 0), y, a.big, (x, y, z, n) => x === n && z === n && (t.r.int(2) === 0 || y === 0)); } },
  bush_foliage_placer: { high: fixed, place: (t, a, h, n, off) => { for (let y = off; y >= off - h; y--) t.row(a.p, n + a.wide - 1 - y, y, a.big, (x, _y, z, n) => x === n && z === n && t.r.int(2) === 0); } },
  fancy_foliage_placer: { high: fixed, place: (t, a, h, n, off) => { for (let y = off; y >= off - h; y--) t.row(a.p, n + (y !== off && y !== off - h ? 1 : 0), y, a.big, (x, _y, z, n) => (x + .5) ** 2 + (z + .5) ** 2 > n * n); } },
  acacia_foliage_placer: { high: () => 0, place: (t, a, h, n, off) => { const p = up(a.p, off), skip = (x: number, y: number, z: number, n: number) => y === 0 ? (x > 1 || z > 1) && x !== 0 && z !== 0 : edge(x, y, z, n); t.row(p, n + a.wide, -1 - h, a.big, skip); t.row(p, n - 1, -h, a.big, skip); t.row(p, n + a.wide - 1, 0, a.big, skip); } },
  spruce_foliage_placer: { high: (r, h, j) => Math.max(4, h - int(j.trunk_height, r)), place: (t, a, h, n, off) => { let c = t.r.int(2), max = 1, min = 0; for (let y = off; y >= -h; y--) { t.row(a.p, c, y, a.big, edge); if (c >= max) { c = min; min = 1; max = Math.min(max + 1, n + a.wide); } else c++; } } },
  pine_foliage_placer: { high: asked, wide: (r, n, trunk) => n + r.int(Math.max(trunk + 1, 1)), place: (t, a, h, n, off) => { let c = 0; for (let y = off; y >= off - h; y--) { t.row(a.p, c, y, a.big, edge); if (c >= 1 && y === off - h + 1) c--; else if (c < n + a.wide) c++; } } },
  mega_pine_foliage_placer: { high: (r, _h, j) => int(j.crown_height, r), place: (t, a, h, n, off) => { let was = 0; for (let y = a.p[1] - h + off; y <= a.p[1] + off; y++) { const d = a.p[1] - y, c = n + a.wide + Math.floor(f(f(f(d) / h) * 3.5)); t.row([a.p[0], y, a.p[2]], d > 0 && c === was && !(y & 1) ? c + 1 : c, 0, a.big, round); was = c; } } },
  jungle_foliage_placer: { high: fixed, place: (t, a, h, n, off) => { const k = a.big ? h : 1 + t.r.int(2); for (let y = off; y >= off - k; y--) t.row(a.p, n + a.wide + 1 - y, y, a.big, round); } },
  dark_oak_foliage_placer: { high: () => 4, place: (t, a, _h, n, off) => {
    const p = up(a.p, off), b = a.big, row = (n: number, y: number) => t.row(p, n, y, b, (x, y, z, n) => y === -1 && !b ? x === n && z === n : y === 1 && x + z > n * 2 - 2, y === 0 && b ? (x, z) => (x === -n || x >= n) && (z === -n || z >= n) : undefined);
    row(n + 2, -1); row(n + (b ? 3 : 1), 0); if (b) { row(n + 2, 1); if (t.r.bool()) row(n, 2); } } },
  random_spread_foliage_placer: { high: (r, _h, j) => int(j.foliage_height, r), place: (t, a, h, n, _off, j) => { const { r } = t, d = (k: number) => r.int(k) - r.int(k); for (let i = 0; i < j.leaf_placement_attempts; i++) { const x = d(n), y = d(h); t.leaf([a.p[0] + x, a.p[1] + y, a.p[2] + d(n)]); } } },
  cherry_foliage_placer: { high: asked, place: (t, a, h, n, off, j) => {
    const { r } = t, p = up(a.p, off), b = a.big, c = n + a.wide - 1, hole = f(j.corner_hole_chance), skip = (x: number, y: number, z: number, n: number) => { if (y === -1 && (x === n || z === n) && r.float() < f(j.wide_bottom_layer_hole_chance)) return true; const e = x === n && z === n; return n > 2 ? e || x + z > n * 2 - 2 && r.float() < hole : e && r.float() < hole; };
    const more = (q: V, chance: number) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1] + 1) + Math.abs(q[2] - p[2]) < 7 && !(r.float() > f(chance)) && t.leaf(q);
    /** под краем ряда свисает листва */ const fringe = (n: number, y: number) => { t.row(p, n, y, b, skip); for (const d of FLAT) { const e = right(d); let q = go(go(up(p, y - 1), e, e[1] + e[3] > 0 && b ? n + 1 : n), d, -n); for (let i = -n; i < n + +b; i++, q = go(q, d)) if (t.leaves.has(up(q)) && more(q, j.hanging_leaves_chance)) more(up(q, -1), j.hanging_leaves_extension_chance); } };
    t.row(p, c - 2, h - 3, b, skip); t.row(p, c - 1, h - 4, b, skip); for (let y = h - 5; y >= 0; y--) t.row(p, c, y, b, skip); fringe(c, -1); fringe(c - 1, -2); } },
  poplar_foliage_placer: { high: asked, place: (t, a, h, n, off, j) => {
    const { r, w } = t, p = up(a.p, off), c = n + a.wide - 1, flip = r.bool(), part = (y: number) => h - 1 === y || h - 2 === y, cut = (x: number, z: number, n: number, y: number) => (flip ? x > 0 && z > 0 || z < 0 && x < 0 : x > 0 && z < 0 || z > 0 && x < 0) ? n - 1 : part(y) ? n + 1 : n, e = +a.big;
    const each = (n: number, go: (x: number, z: number) => void) => { for (let x = -n; x <= n + e; x++) for (let z = -n; z <= n + e; z++) go(x, z); }, row = (n: number, y: number) => each(n, (x, z) => { const X = Math.abs(x), Z = Math.abs(z); if (part(y) && (X === n || Z === n)) return; const k = r.float() <= f(j.side_hole_chance) ? 1 : 0; if (X + Z <= n * 2 - cut(x, z, n, y) - k) t.leaf([p[0] + x, p[1] + y, p[2] + z]); });
    row(c - 2, h - 1); row(c - 1, h - 2); row(c - 1, h - 3); for (let y = h - 4; y >= 1; y--) row(c, y);
    each(c, (x, z) => { const X = Math.abs(x), Z = Math.abs(z), y = h - 4; if (X + Z > c * 2 - cut(x, z, c, y) - 2 || !(Z === 0 && c - X >= 4 || X === 0 && c - Z >= 4)) return; const q: V = [p[0] + x, p[1] + y, p[2] + z]; if (w.get(...q) === t.o.foliage(w, r, ...q)) t.put(t.leaves, q, turned(t.o.trunk(w, r, ...q)!, Z === 0 ? 'x' : 'z')); });
    row(c - 1, 0); row(Math.max(1, Math.min(2, c - 2)), -1); } },
};

// ─── корни мангра (MangroveRootPlacer) ───
function mangrove(t: Tree, o: V, trunk: V, j: any, k: { pass: Set<string>, muddy: Set<string>, root: Pick, mud: Pick, over: Pick | null }) {
  const { w, r } = t, q = j.mangrove_root_placement, max = q.max_root_length, far = q.max_root_width, skew = f(q.random_skew_chance), can = (p: V) => open(w, t.o.k, p) || k.pass.has(name(w, ...p)), all: V[] = [up(trunk, -1)];
  for (let p = o; p[1] < trunk[1]; p = up(p)) if (!can(p)) return false;
  const next = (p: V, d: Dir): V[] => { const low = up(p, -1), side = go(p, d), n = Math.abs(p[0] - trunk[0]) + Math.abs(p[1] - trunk[1]) + Math.abs(p[2] - trunk[2]); return n > far ? [low] : n > far - 3 ? r.float() < skew ? [low, up(side, -1)] : [low] : r.float() < skew ? [low] : r.bool() ? [side] : [low]; };
  const grow = (p: V, d: Dir, l: V[], n: number): boolean => { if (n === max || l.length > max) return false; for (const s of next(p, d)) if (can(s)) { l.push(s); if (!grow(s, d, l, n + 1)) return false; } return true; };
  for (const d of FLAT) { const p = go(trunk, d), l: V[] = []; if (!grow(p, d, l, 0)) return false; all.push(...l, p); }
  for (const p of all) {
    if (k.muddy.has(name(w, ...p))) { t.put(t.roots, p, dry(k.mud(w, r, ...p)!, wet(w, p))); continue; } if (!can(p)) continue; t.put(t.roots, p, dry(k.root(w, r, ...p)!, wet(w, p)));
    if (k.over) { const h = up(p); if (r.float() < f(j.above_root_placement.above_root_placement_chance) && !w.get(...h)) t.put(t.roots, h, dry(k.over(w, r, ...h)!, false)); }
  }
  return true;
}

// ─── украшения дерева ───
type Ready = { w: Region, r: GameRandom, logs: V[], leaves: V[], roots: V[], set: (p: V, s: string) => void, k: Rules };
type Decor = (c: Ready) => void;
const SIDES: [Dir, string][] = [[W, 'east'], [EA, 'west'], [N, 'south'], [SO, 'north']], vine = (d: string) => state('vine', { [d]: 'true' });
/** низ дерева: корни или ствол */ const lowest = (c: Ready) => !c.roots.length ? c.logs : c.logs.length && c.roots[0][1] === c.logs[0][1] ? [...c.logs, ...c.roots] : c.roots;
/** isSolidRender */ export const full = (s: string | undefined) => { const g = s && info(s); return !!g && !!(g.flags & FLAG.occlude) && g.occlusion.some(b => b[0] <= -.4999 && b[1] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[4] >= .4999 && b[5] >= .4999); };
const DECOR: Record<string, (j: any, tags: Tags) => Decor> = {
  trunk_vine: () => ({ w, r, logs, set }) => { for (const p of logs) for (const [d, s] of SIDES) if (r.int(3) > 0) { const q = go(p, d); if (!w.get(...q)) set(q, vine(s)); } },
  leave_vine: j => ({ w, r, leaves, set }) => { for (const p of leaves) for (const [d, s] of SIDES) if (r.float() < f(j.probability)) { let q = go(p, d); if (w.get(...q)) continue; set(q, vine(s)); q = up(q, -1); for (let n = 4; n > 0 && !w.get(...q); n--, q = up(q, -1)) set(q, vine(s)); } },
  cocoa: j => ({ w, r, logs, set }) => { if (r.float() >= f(j.probability) || !logs.length) return; const y = logs[0][1]; for (const p of logs) if (p[1] - y <= 2) for (const d of FLAT) if (r.float() <= .25) { const q = go(p, d, -1); if (!w.get(...q)) set(q, state('cocoa', { age: String(r.int(3)), facing: d[0] })); } },
  place_on_ground: (j, tags) => { const what = pick(j.block_state_provider, tags), { tries = 128, radius = 2, height = 1 } = j; return c => {
    const { w, r } = c, l = lowest(c); if (!l.length) return; const y = l[0][1], low = l.filter(p => p[1] === y), xs = low.map(p => p[0]), zs = low.map(p => p[2]), x0 = Math.min(...xs) - radius, x1 = Math.max(...xs) + radius, z0 = Math.min(...zs) - radius, z1 = Math.max(...zs) + radius, any = (a: number, b: number) => r.int(b - a + 1) + a;
    for (let i = 0; i < tries; i++) { const x = any(x0, x1), h = any(y - height, y + height), z = any(z0, z1), n = name(w, x, h + 1, z); if ((air(n) || n === 'vine') && full(w.get(x, h, z)) && w.top('MOTION_BLOCKING_NO_LEAVES', x, z) <= h + 1) c.set([x, h + 1, z], what(w, r, x, h + 1, z)!); } }; },
  alter_ground: (j, tags) => { const what = pick(j.provider, tags); return c => {
    const { w, r } = c, l = lowest(c); if (!l.length) return; const y = l[0][1];
    const at = (p: V) => { for (let h = 2; h >= -3; h--) { const q = up(p, h), s = what(w, r, ...q); if (s) { c.set(q, s); break; } if (w.get(...q) && h < 0) break; } }, circle = (x: number, z: number) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.abs(a) !== 2 || Math.abs(b) !== 2) at([x + a, y, z + b]); };
    for (const [x, h, z] of l) if (h === y) { circle(x - 1, z - 1); circle(x + 2, z - 1); circle(x - 1, z + 2); circle(x + 2, z + 2); for (let i = 0; i < 5; i++) { const n = r.int(64), a = n % 8, b = n >> 3; if (a === 0 || a === 7 || b === 0 || b === 7) circle(x - 3 + a, z - 3 + b); } } }; },
  beehive: j => ({ w, r, logs, leaves, set }) => {
    if (!logs.length || r.float() >= f(j.probability)) return; const y = leaves.length ? Math.max(leaves[0][1] - 1, logs[0][1] + 1) : Math.min(logs[0][1] + 1 + r.int(3), logs.at(-1)![1]), l = logs.filter(p => p[1] === y).flatMap(p => [EA, SO, W].map(d => go(p, d))); if (!l.length) return;
    const p = shuffled(l, r).find(p => !w.get(...p) && !w.get(...go(p, SO))); if (!p) return; set(p, state('bee_nest', { facing: 'south' })); const c = w.chunk(p[0], p[2]); if (!c) return; // улей за окном — без пчёл, и бросков на них нет
    const bees = []; for (let n = 2 + r.int(2); n > 0; n--) bees.push({ entity_data: { id: 'minecraft:bee' }, ticks_in_hive: r.int(599), min_ticks_in_hive: 600 }); c.data.set(p.join(), { id: 'minecraft:beehive', bees });
  },
  attached_to_leaves: (j, tags) => { const what = pick(j.block_provider, tags), dirs = (j.directions as string[]).map(n => ALL.find(d => d[0] === n)!); return ({ w, r, leaves, set }) => {
    const ban = new Set<string>(), a = j.exclusion_radius_xz, b = j.exclusion_radius_y; for (const p of shuffled(leaves, r)) { const d = dirs[r.int(dirs.length)], q = go(p, d); if (ban.has(q.join()) || !(r.float() < f(j.probability))) continue; let ok = true; for (let i = 1; ok && i <= j.required_empty_blocks; i++) ok = !w.get(...go(p, d, i)); if (!ok) continue;
      for (let x = -a; x <= a; x++) for (let y = -b; y <= b; y++) for (let z = -a; z <= a; z++) ban.add([q[0] + x, q[1] + y, q[2] + z].join()); set(q, what(w, r, ...q)!); } }; },
  attached_to_logs: (j, tags) => { const what = pick(j.block_provider, tags), dirs = (j.directions as string[]).map(n => ALL.find(d => d[0] === n)!); return ({ w, r, logs, set }) => { for (const p of shuffled(logs, r)) { const q = go(p, dirs[r.int(dirs.length)]); if (r.float() <= f(j.probability) && !w.get(...q)) set(q, what(w, r, ...q)!); } }; },
  /** бледный мох: пятно под деревом (patch — отдельное украшение) и свисающие пряди */
  pale_moss: j => ({ w, r, logs, leaves, set }) => {
    const l = shuffled(logs, r); if (!l.length) return; const low = l.reduce((a, p) => p[1] < a[1] ? p : a); if (r.float() < f(j.ground_probability)) (j.patch as Feature).place(w, r, ...up(low));
    const hang = (p: V) => { while (!w.get(...up(p, -1)) && !(r.float() < .5)) { set(p, state('pale_hanging_moss', { tip: 'false' })); p = up(p, -1); } set(p, state('pale_hanging_moss', { tip: 'true' })); }, from = (l: V[], n: number) => { for (const p of l) if (r.float() < f(n) && !w.get(...up(p, -1))) hang(up(p, -1)); }; from(logs, j.trunk_probability); from(leaves, j.leaves_probability); },
  /** сердце скрипуна — в стволе, со всех сторон закрытое брёвнами */
  creaking_heart: j => ({ w, r, logs, k, set }) => { if (!logs.length || r.float() >= f(j.probability)) return; const p = shuffled(logs, r).find(p => ALL.every(d => k.logs.has(name(w, ...go(p, d))))); if (p) set(p, state('creaking_heart', { creaking_heart_state: 'dormant', natural: 'true' })); },
  shelf_mushroom: j => ({ w, r, logs, set }) => {
    if (r.float() >= f(j.probability) || !logs.length) return; const is = (p: V) => name(w, ...p) === 'shelf_mushroom', fits = (p: V) => soft(w.get(...p)) && ![p, ...FLAT.map(d => go(p, d))].some(q => name(w, ...q) === 'water'), grow = (p: V, d: Dir) => set(p, state('shelf_mushroom', { age: String(r.int(2)), facing: d[0] })), near = (p: V) => FLAT.some(d => is(go(p, d)));
    const a = logs[0], b = logs.at(-1)!; if (a[1] === b[1]) { for (const p of logs) for (const d of a[0] !== b[0] ? [N, SO] : [EA, W]) if (!(r.float() > .25)) { const q = go(p, d); if (fits(q) && !near(q) && !near(p)) grow(q, d); } return; }
    const first = FLAT[r.int(4)]; for (const p of logs) { const h = p[1] - a[1]; if (h >= 1 && h <= 4) for (const d of [first, right(first)]) if (!(r.float() > .25)) { const q = go(p, d); if (fits(q) && !is(up(q, -1))) { grow(q, d); break; } } }
  },
};
/** деревья бледного сада — с версии генерации 7 */ export const pale = (o: any) => (o.decorators ?? []).some((d: any) => /pale_moss|creaking_heart/.test(d.type));
/** чего ещё нет */ export const knows = (o: any) => [...o.decorators ?? [], ...o.stump_decorators ?? [], ...o.log_decorators ?? []].every((d: any) => bare(d.type) in DECOR);
export const TREE_TAGS = ['replaceable_by_trees', 'leaves', 'logs', 'replaceable_by_mushrooms', 'beneath_bamboo_podzol_replaceable'];

/** updateShape у соседей дерева: что держалось за прежний блок — отпадает. from — направление, откуда пришла перемена. Клетка — числами: почти всегда там нечему отпадать, и массив не нужен */
function react(w: Region, x: number, y: number, z: number, from: string) {
  const s = w.get(x, y, z); if (!s || !needsSupport(s)) return; const n = nameOf(s); if (LITTER.has(n)) { if (!lies(n, w.get(x, y - 1, z))) w.set(x, y, z, null); return; } const p: V = [x, y, z]; if (/^(sugar_cane|cactus|bamboo|bamboo_sapling)$/.test(n) || n === 'vine' && from === 'down') return; // тростник, кактус, бамбук ломаются своим тиком
  if (n === 'pale_hanging_moss') { w.set(...p, state(n, { tip: String(name(w, ...up(p, -1)) !== n) })); return; } // без опоры — упадёт своим тиком
  if (n === 'pale_moss_carpet') { const base = s.includes('bottom=true'), low = w.get(...up(p, -1)); w.set(...p, (base ? low : low?.includes('bottom=true') && name(w, ...up(p, -1)) === n) ? carpetAt(w, ...p, base, s) : null); return; }
  const half = /half=(upper|lower)/.exec(s)?.[1]; if (half) { const q = up(p, half === 'lower' ? 1 : -1); if (name(w, ...q) !== n || !w.get(...q)!.includes('half=' + (half === 'lower' ? 'upper' : 'lower'))) { w.set(...p, null); return; } if (half === 'upper') return; }
  if (/^(vine|glow_lichen|sculk_vein|resin_clump)$/.test(n)) { const t = settle(s, (a, b, c) => w.get(p[0] + a, p[1] + b, p[2] + c), 1); if (t !== s) w.set(...p, t); } else if (!holds(w, s, ...p)) w.set(...p, null);
}
/** сколько от блока до ствола: ствол — 0, листва — что в ней записано, прочее — −1. Ответ помнится по строке блока */
function trunkFar(k: Rules, s: string | null | undefined) { if (!s) return -1; let v = k.far.get(s); if (v === undefined) { const m = /distance=(\d)/.exec(s); k.far.set(s, v = k.logs.has(nameOf(s)) ? 0 : m && s.includes('_leaves') ? +m[1] : -1); } return v; }
/** листва с расстоянием 1–6: строки помнятся — их десяток видов, а клеток в кроне сотни */
const FAR = new Map<string, string[]>(), farther = (s: string, n: number) => { let l = FAR.get(s); if (!l) FAR.set(s, l = []); return l[n] ??= s.replace(/distance=\d/, 'distance=' + n); };
/** updateLeaves: расстояние листвы до ствола, потом — перемены у краёв дерева */
function finish(w: Region, k: Rules, t: { logs: Cells, leaves: Cells, roots: Cells, extra: Cells }) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const c of [t.roots, t.logs, t.leaves, t.extra]) c.each(p => { for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } }); const size = lo.map((v, i) => hi[i] - v + 1);
  const at = (x: number, y: number, z: number) => x < lo[0] || y < lo[1] || z < lo[2] || x > hi[0] || y > hi[1] || z > hi[2] ? -1 : ((y - lo[1]) * size[2] + z - lo[2]) * size[0] + x - lo[0], is = new Uint8Array(size[0] * size[1] * size[2]);
  for (const c of [t.extra, t.roots]) c.each(p => { is[at(p[0], p[1], p[2])] = 1; }); const todo = Array.from({ length: 7 }, () => new Cells()); t.logs.each(p => todo[0].add(p)); let n = 0;
  for (;;) { while (n < 7 && !todo[n].size) n++; if (n >= 7) break; const p = todo[n].take(); /* клетка могла уже получить меньшее число — игра перепишет */ if (n) { const s = w.get(...p); if (s) w.set(...p, farther(s, n)); } is[at(p[0], p[1], p[2])] = 1;
    for (const d of ALL) { const j = at(p[0] + d[1], p[1] + d[2], p[2] + d[3]); if (j < 0 || is[j]) continue; const far = trunkFar(k, w.get(p[0] + d[1], p[1] + d[2], p[2] + d[3])); if (far < 0) continue; const e = Math.min(far, n + 1); if (e < 7) { todo[e].add(go(p, d)); n = Math.min(n, e); } } }
  const step = [1, size[0] * size[2], size[0]], p: V = [0, 0, 0]; // шаг по осям x, y, z в is; клетка обхода — одна
  for (const [a, b, c] of [[0, 1, 2], [2, 0, 1], [1, 2, 0]]) { const less = ALL.find(d => +d[c + 1] < 0)!, more = ALL.find(d => +d[c + 1] > 0)!;
    for (let i = 0; i < size[a]; i++) for (let j = 0; j < size[b]; j++) { const row = i * step[a] + j * step[b]; for (let q = 0, last = 0; q <= size[c]; q++) { const now = q < size[c] ? is[row + q * step[c]] : 0; if (now === last) continue; last = now;
      p[a] = lo[a] + i; p[b] = lo[b] + j; p[c] = lo[c] + q; const [x, y, z] = p, l = less; if (now) { react(w, x, y, z, less[0]); react(w, x + l[1], y + l[2], z + l[3], more[0]); } else { react(w, x + l[1], y + l[2], z + l[3], more[0]); react(w, x, y, z, less[0]); } } } }
}

/** разобранный файл дерева */
type Kind = { k: Rules, below: Pick, trunk: Pick, foliage: Pick, through: Set<string> | null };
export class Trees implements Feature, Kind {
  readonly k: Rules; readonly below: Pick; readonly trunk: Pick; readonly foliage: Pick; readonly through: Set<string> | null; private j: any; private grow: Trunk; private crown: Crown; private decor: Decor[]; private roots: Parameters<typeof mangrove>[4] | null = null;
  constructor(j: any, tags: Tags) {
    this.j = j; this.k = rules(tags); this.below = pick(j.below_trunk_provider, tags); this.trunk = pick(j.trunk_provider, tags); this.foliage = pick(j.foliage_provider, tags); const a = bare(j.trunk_placer.type), b = bare(j.foliage_placer.type); this.grow = TRUNKS[a]; this.crown = CROWNS[b]; if (!this.grow || !this.crown) throw new Error('дерево ' + a + ', ' + b);
    this.through = j.trunk_placer.can_grow_through ? oneOf(j.trunk_placer.can_grow_through, tags) : null; this.decor = j.decorators.map((d: any) => DECOR[bare(d.type)](d, tags)); const q = j.root_placer, m = q?.mangrove_root_placement;
    if (q) this.roots = { pass: oneOf(m.can_grow_through, tags), muddy: oneOf(m.muddy_roots_in, tags), root: pick(q.root_provider, tags), mud: pick(m.muddy_roots_provider, tags), over: q.above_root_placement ? pick(q.above_root_placement.above_root_provider, tags) : null };
  }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const { j, crown: c } = this, g = j.trunk_placer, l = j.foliage_placer, o: V = [x, y, z], h = g.base_height + r.int(g.height_rand_a + 1) + r.int(g.height_rand_b + 1), high = c.high(r, h, l), n = int(l.radius, r), wide = c.wide?.(r, n, h - high) ?? n, from = j.root_placer ? up(o, int(j.root_placer.trunk_offset_y, r)) : o;
    const b = w.chunk(w.cx * 16, w.cz * 16)!; if (y < b.min + 1 || from[1] + h + 1 > b.min + b.height) return false; const t = new Tree(w, r, this), can = this.room(t, h, from), least = j.minimum_size.min_clipped_height; if (can < h && (least === undefined || can < least)) return false;
    if (this.roots && !mangrove(t, o, from, j.root_placer, this.roots)) return false;
    for (const a of this.grow(t, can, from, g)) c.place(t, a, high, wide, int(l.offset, r), l); if (!t.logs.size && !t.leaves.size) return false;
    if (this.decor.length) { const q: Ready = { w, r, k: this.k, logs: t.logs.sorted(), leaves: t.leaves.sorted(), roots: t.roots.sorted(), set: (p, s) => t.put(t.extra, p, s) }; for (const d of this.decor) d(q); }
    finish(w, this.k, t); return true;
  }
  /** getMaxFreeTreeHeight: до какой высоты вокруг ствола свободно */
  private room(t: Tree, h: number, o: V) {
    const s = this.j.minimum_size, three = bare(s.type) === 'three_layers_feature_size', a = s.limit ?? 1, lo = s.lower_size ?? 0, up = s.upper_size ?? 1; for (let y = 0; y <= h + 1; y++) { const n = y < a ? lo : three && y < h - (s.upper_limit ?? 1) ? s.middle_size ?? 1 : up;
      for (let x = -n; x <= n; x++) for (let z = -n; z <= n; z++) { const p: V = [o[0] + x, o[1] + y, o[2] + z]; if (!t.free(p) || !this.j.ignore_vines && name(t.w, ...p) === 'vine') return y - 2; } } return h;
  }
}
/** FallenTreeFeature: пень и лежачий ствол */
export class Fallen implements Feature {
  private k: Rules; private j: any; private trunk: Pick; private stump: Decor[]; private lying: Decor[];
  constructor(j: any, tags: Tags) { this.j = j; this.k = rules(tags); this.trunk = pick(j.trunk_provider, tags); const d = (l: any[]) => l.map(q => DECOR[bare(q.type)](q, tags)); this.stump = d(j.stump_decorators); this.lying = d(j.log_decorators); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const o: V = [x, y, z], one = new Cells(), put = (c: Cells, p: V, a?: string) => { const s = this.trunk(w, r, ...p)!; w.set(...p, a ? turned(s, a) : s); c.add(p); }, dress = (c: Cells, l: Decor[]) => { const logs = c.sorted(); for (const d of l) d({ w, r, k: this.k, logs, leaves: [], roots: [], set: (p, s) => w.set(...p, s) }); }, solid = (p: V) => faceFull(w.get(p[0], p[1] - 1, p[2]), 'up');
    put(one, o); dress(one, this.stump); const d = FLAT[r.int(4)], n = int(this.j.log_length, r) - 2; let p = up(go(o, d, 2 + r.int(2))); for (let i = 0; i < 6 && !(open(w, this.k, p) && solid(p)); i++) p = up(p, -1);
    for (let i = 0, gap = 0; i < n; i++) { const q = go(p, d, i); if (!open(w, this.k, q)) return true; if (solid(q)) gap = 0; else if (++gap > 2) return true; }
    const log = new Cells(); for (let i = 0; i < n; i++) put(log, go(p, d, i), axis(d)); dress(log, this.lying); return true;
  }
}
/** большие грибы: шляпка, потом ножка */
export class Mushroom implements Feature {
  private red: boolean; private j: any; private cap: Pick; private stem: Pick; private on: Test; private over: Set<string>; private leaves: Set<string>;
  constructor(j: any, tags: Tags, red: boolean) { this.red = red; this.j = j; this.cap = pick(j.cap_provider, tags); this.stem = pick(j.stem_provider, tags); this.on = test(j.can_place_on, tags); this.over = tags.replaceable_by_mushrooms; this.leaves = tags.leaves; }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    let h = r.int(3) + 4; if (r.int(12) === 0) h *= 2; const b = w.chunk(X, Z)!, n: number = this.j.foliage_radius ?? 2; if (Y < b.min + 1 || Y + h + 1 > b.min + b.height - 1 || !this.on(w, X, Y - 1, Z)) return false;
    for (let y = 0; y <= h; y++) { const k = this.red || y <= 3 ? 0 : n; for (let x = -k; x <= k; x++) for (let z = -k; z <= k; z++) { const s = name(w, X + x, Y + y, Z + z); if (!air(s) && !this.leaves.has(s)) return false; } }
    const put = (x: number, y: number, z: number, s: string) => { const q = name(w, x, y, z); if (air(q) || this.over.has(q)) w.set(x, y, z, s); }, face = (s: string, o: Record<string, boolean>) => s.replace(/(\w+)=(true|false)/g, (m, k) => k in o ? k + '=' + o[k] : m);
    if (this.red) for (let y = h - 3; y <= h; y++) { const k = y < h ? n : n - 1, c = n - 2; for (let x = -k; x <= k; x++) for (let z = -k; z <= k; z++) if (y >= h || (Math.abs(x) === k) !== (Math.abs(z) === k)) put(X + x, Y + y, Z + z, face(this.cap(w, r, X, Y, Z)!, { up: y >= h - 1, west: x < -c, east: x > c, north: z < -c, south: z > c })); }
    else for (let x = -n; x <= n; x++) for (let z = -n; z <= n; z++) { const a = Math.abs(x) === n, e = Math.abs(z) === n; if (!a || !e) put(X + x, Y + h, Z + z, face(this.cap(w, r, X, Y, Z)!, { west: x === -n || e && x === 1 - n, east: x === n || e && x === n - 1, north: z === -n || a && z === 1 - n, south: z === n || a && z === n - 1 })); }
    for (let y = 0; y < h; y++) put(X, Y + y, Z, this.stem(w, r, X, Y, Z)!); return true;
  }
}
/** BambooFeature: стебель, иногда — круг подзола под ним */
export class Bamboo implements Feature {
  private chance: number; private soil: Set<string>; constructor(j: any, tags: Tags) { this.chance = f(j.probability); this.soil = tags.beneath_bamboo_podzol_replaceable; }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    if (w.get(x, y, z)) return false; const s = (leaves: string, stage: string) => state('bamboo', { age: '1', leaves, stage }); if (!holds(w, s('none', '0'), x, y, z)) return true; const h = r.int(12) + 5;
    if (r.float() < this.chance) { const n = r.int(4) + 1; for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if (a * a + b * b <= n * n) { const t = w.top('WORLD_SURFACE', x + a, z + b) - 1; if (this.soil.has(name(w, x + a, t, z + b))) w.set(x + a, t, z + b, state('podzol')); } }
    let q = y; for (let i = 0; i < h && !w.get(x, q, z); i++) w.set(x, q++, z, s('none', '0')); if (q - y >= 3) { w.set(x, q, z, s('large', '1')); w.set(x, q - 1, z, s('large', '0')); w.set(x, q - 2, z, s('small', '0')); } return true;
  }
}
