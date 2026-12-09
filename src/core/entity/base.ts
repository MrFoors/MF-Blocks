// Общее у сущностей ядра (Э7): один список в порядке появления (ServerLevel тикает сущности по очереди), движение со столкновениями
// (Entity.move: коробки блоков из игры, сначала Y, потом бо́льшая из X/Z; отскок по данным игры — слизь, кровать), опорный блок
// (трение, замедление — на нём), блоки, через которые прошла сущность (паутина, рыхлый снег, воронка).
// Координаты — как в игре: клетка x занимает [x, x + 1), сущность — центр по x и z, низ по y.
import { info, sturdy } from '../world/game.ts';
import { fluidOf, type Fl } from '../world/fluid.ts';
import { BLOCK_PHYS, FLUID_BLOCKING, NO_BOUNCE } from '../world/gen/items.ts';

export const f32 = Math.fround;
export const DRAG = f32(.98); // getAirDrag: 0.98F
const NAME = /^minecraft:([^\[]+)/;
export const nm = (s: string | null | undefined) => s ? NAME.exec(s)?.[1] ?? '' : '';
const NOBOUNCE = new Set(NO_BOUNCE);
/** трение блока (Block.getFriction): обычный — 0.6, лёд — 0.98, синий лёд — 0.989, слизь — 0.8 */
export const friction = (s: string | null | undefined) => BLOCK_PHYS[nm(s)]?.[0] ?? f32(.6);
export const speedFactor = (s: string | null | undefined) => BLOCK_PHYS[nm(s)]?.[1] ?? 1;
const bounce = (s: string | null | undefined) => BLOCK_PHYS[nm(s)]?.[3] ?? 0;

export type Get = (x: number, y: number, z: number) => string | null | undefined;
export type Ent = {
  id: number, kind: 'falling' | 'item', x: number, y: number, z: number, vx: number, vy: number, vz: number,
  xo: number, yo: number, zo: number, tickCount: number, removed: boolean, onGround: boolean,
  /** опорный блок (mainSupportingBlockPos), null — нет */
  support: [number, number, number] | null,
  /** застрял (паутина, рыхлый снег): следующий шаг умножается на это (Entity.makeStuckInBlock) */
  stuck?: number[],
  /** путь за тик (для блоков, через которые прошла) */
  path: number[][],
};
/** половина ширины и высота (EntityType: предмет 0.25 × 0.25, падающий блок 0.98 × 0.98) */
export const SIZE = { falling: [.49, .98], item: [.125, .25] } as const;

/** коробки столкновений блоков вокруг (в координатах игры); ниже minY — пол редактора */
export function boxesNear(get: Get, minY: number, a: number[], m: number[]) {
  const out: number[][] = [], x0 = Math.floor(Math.min(a[0], a[0] + m[0])) - 1, x1 = Math.floor(Math.max(a[3], a[3] + m[0])) + 1;
  const y0 = Math.floor(Math.min(a[1], a[1] + m[1])) - 1, y1 = Math.floor(Math.max(a[4], a[4] + m[1])) + 1;
  const z0 = Math.floor(Math.min(a[2], a[2] + m[2])) - 1, z1 = Math.floor(Math.max(a[5], a[5] + m[2])) + 1;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    if (y < minY) { out.push([x, y, z, x + 1, y + 1, z + 1, x, y, z]); continue; }
    const s = get(x, y, z); if (!s) continue; const c = info(s)?.collision; if (!c) continue;
    for (const b of c) out.push([x + .5 + b[0], y + .5 + b[1], z + .5 + b[2], x + .5 + b[3], y + .5 + b[4], z + .5 + b[5], x, y, z]);
  }
  return out;
}
/** Shapes.collide по одной оси: коробки, что пересекаются по двум другим */
function clip(boxes: number[][], a: number[], ax: number, d: number) {
  if (Math.abs(d) < 1e-7) return 0;
  const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3;
  for (const b of boxes) {
    if (b[o1 + 3] <= a[o1] + 1e-7 || b[o1] >= a[o1 + 3] - 1e-7 || b[o2 + 3] <= a[o2] + 1e-7 || b[o2] >= a[o2 + 3] - 1e-7) continue;
    if (d > 0 && b[ax] >= a[ax + 3] - 1e-7) d = Math.min(d, b[ax] - a[ax + 3]);
    else if (d < 0 && b[ax + 3] <= a[ax] + 1e-7) d = Math.max(d, b[ax + 3] - a[ax]);
  }
  return d;
}
export const box = (e: Ent): number[] => { const [h, ht] = SIZE[e.kind]; return [e.x - h, e.y, e.z - h, e.x + h, e.y + ht, e.z + h]; };

/** Level.findSupportingBlock: блок под сущностью (коробка на 1e-6 ниже), ближайший к ней по центру */
function findSupport(boxes: number[][], a: number[], e: Ent): [number, number, number] | null {
  const t = [a[0], a[1] - 1e-6, a[2], a[3], a[1], a[5]]; let best: [number, number, number] | null = null, bd = Infinity;
  for (const b of boxes) {
    if (!(b[0] < t[3] && b[3] > t[0] && b[1] < t[4] && b[4] > t[1] && b[2] < t[5] && b[5] > t[2])) continue;
    const d = (b[6] + .5 - e.x) ** 2 + (b[7] + .5 - e.y) ** 2 + (b[8] + .5 - e.z) ** 2;
    if (d < bd || d === bd && best && (b[7] < best[1] || b[7] === best[1] && (b[6] < best[0] || b[6] === best[0] && b[8] < best[2]))) { bd = d; best = [b[6], b[7], b[8]]; }
  }
  return best;
}
/** Entity.getOnPos(offset): опорный блок (по высоте — на offset ниже ног), иначе клетка под ногами */
export function onPos(e: Ent, offset: number, get: Get): [number, number, number] {
  if (e.support) { const p = e.support; if (!(offset > 1e-5)) return p; const s = nm(get(p[0], p[1], p[2]));
    return offset <= .5 && /_fence$|_wall$|_fence_gate$/.test(s) ? p : [p[0], Math.floor(e.y - offset), p[2]]; }
  return [Math.floor(e.x), Math.floor(e.y - offset), Math.floor(e.z)];
}

/** Entity.move (MoverType.SELF): застревание, столкновения, на земле ли, отскок (restituteMovementAfterCollisions), замедление блока */
export function move(e: Ent, get: Get, minY: number, gravity: number) {
  let m = [e.vx, e.vy, e.vz];
  if (e.stuck) { m = [m[0] * e.stuck[0], m[1] * e.stuck[1], m[2] * e.stuck[2]]; e.stuck = undefined; e.vx = e.vy = e.vz = 0; }
  const a = box(e), boxes = boxesNear(get, minY, a, m), r = [0, 0, 0];
  const go = (ax: number) => { r[ax] = clip(boxes, a, ax, m[ax]); a[ax] += r[ax]; a[ax + 3] += r[ax]; };
  go(1); if (Math.abs(m[0]) < Math.abs(m[2])) { go(2); go(0); } else { go(0); go(2); }
  const len = r[0] * r[0] + r[1] * r[1] + r[2] * r[2], dl = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
  if (len > 1e-7 || dl - len < 1e-7) { const from = [e.x, e.y, e.z]; e.x += r[0]; e.y += r[1]; e.z += r[2]; e.path.push([...from, e.x, e.y, e.z]); }
  const xc = Math.abs(r[0] - m[0]) >= f32(1e-5), zc = Math.abs(r[2] - m[2]) >= f32(1e-5), vert = m[1] !== r[1], below = vert && m[1] < 0;
  e.onGround = below; // setOnGroundWithMovement
  if (below) e.support = findSupport(boxesNear(get, minY, box(e), [0, -1e-6, 0]), box(e), e); else e.support = null; // checkSupportingBlock
  const effPos = onPos(e, f32(.2), get), effState = get(effPos[0], effPos[1], effPos[2]);
  if (vert && Math.abs(m[1]) > 0 || xc || zc) { // restituteMovementAfterCollisions
    let rest = 0; const cur = [e.vx, e.vy, e.vz], nv = [...cur];
    if (xc) nv[0] = -cur[0] * rest; if (zc) nv[2] = -cur[2] * rest;
    if (vert) {
      if (below) rest = !(-cur[1] <= gravity) && !NOBOUNCE.has(nm(effState)) ? Math.max(rest, f32(bounce(effState) * f32(.8))) : 0; // не живое — отскок × 0.8
      let gc = 0, dr = 1; if (rest > 0) { const part = r[1] / cur[1]; gc = part * gravity; dr = 1 + part * (DRAG - 1); }
      nv[1] = (gc - cur[1]) * dr * rest;
    }
    e.vx = nv[0]; e.vy = nv[1]; e.vz = nv[2];
  }
  const sf = speedFactor(get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))), bp = onPos(e, f32(.999999), get); // getBlockSpeedFactor
  const f = sf === 1 ? speedFactor(get(bp[0], bp[1], bp[2])) : sf; if (f !== 1) { e.vx *= f; e.vz *= f; }
}

/** блоки, в которых побывала сущность за тик (applyEffectsFromBlocks: коробка на 1e-5 меньше, вдоль пути) */
export function insideCells(e: Ent): [number, number, number][] {
  const [h, ht] = SIZE[e.kind], seen = new Set<string>(), out: [number, number, number][] = [];
  const steps = e.path.length ? e.path : [[e.x, e.y, e.z, e.x, e.y, e.z]];
  for (const [x0, y0, z0, x1, y1, z1] of steps) {
    const ax = Math.floor(Math.min(x0, x1) - h + 1e-5), bx = Math.floor(Math.max(x0, x1) + h - 1e-5), ay = Math.floor(Math.min(y0, y1) + 1e-5), by = Math.floor(Math.max(y0, y1) + ht - 1e-5);
    const az = Math.floor(Math.min(z0, z1) - h + 1e-5), bz = Math.floor(Math.max(z0, z1) + h - 1e-5);
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) { const k = x + ',' + y + ',' + z; if (!seen.has(k)) { seen.add(k); out.push([x, y, z]); } }
  }
  return out;
}

/** клетки и где сущность в них была: [x, y, z, точно] — точно: сдвинулась почти на блок или коробка в конце пути задевает клетку
 *  (checkInsideBlocks: isPrecise — пузырьковая колонна действует только так) */
export function insideCellsAt(e: Ent): [number, number, number, boolean][] {
  const [h, ht] = SIZE[e.kind], seen = new Map<string, [number, number, number, boolean]>();
  const steps = e.path.length ? e.path : [[e.x, e.y, e.z, e.x, e.y, e.z]];
  for (const [x0, y0, z0, x1, y1, z1] of steps) {
    const far = (x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2 > .9999900000002526 ** 2, d = f32(1e-5);
    const t = [x1 - h + d, y1 + d, z1 - h + d, x1 + h - d, y1 + ht - d, z1 + h - d];
    const ax = Math.floor(Math.min(x0, x1) - h + 1e-5), bx = Math.floor(Math.max(x0, x1) + h - 1e-5), ay = Math.floor(Math.min(y0, y1) + 1e-5), by = Math.floor(Math.max(y0, y1) + ht - 1e-5);
    const az = Math.floor(Math.min(z0, z1) - h + 1e-5), bz = Math.floor(Math.max(z0, z1) + h - 1e-5);
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) {
      const k = x + ',' + y + ',' + z, p = far || t[0] < x + 1 && t[3] > x && t[1] < y + 1 && t[4] > y && t[2] < z + 1 && t[5] > z, o = seen.get(k);
      if (!o) seen.set(k, [x, y, z, p]); else if (p) o[3] = true;
    }
  }
  return [...seen.values()];
}

// ─── ЖИДКОСТИ (EntityFluidInteraction, FlowingFluid.getFlow) ──────────────────────────
const BLOCKS_FLOW = new Set(FLUID_BLOCKING);
const N1E5 = f32(1e-5);
const own = (f: Fl | null) => f ? f32(f.a / 9) : 0; // getOwnHeight: количество / 9F
/** Vec3.normalize: короче 1e-5F — ноль */
const norm = (v: number[]) => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return l < N1E5 ? [0, 0, 0] : [v[0] / l, v[1] / l, v[2] / l]; };
/** высота жидкости в клетке (getHeight): та же жидкость сверху — 1, иначе количество / 9 */
export const fluidHeight = (get: Get, x: number, y: number, z: number, f: Fl) => fluidOf(get(x, y + 1, z) ?? undefined)?.t === f.t ? 1 : own(f);
/** FlowingFluid.isSolidFace: та же жидкость — нет; лёд — нет; иначе целая грань соседа (в ту же сторону) */
function solidFace(get: Get, x: number, y: number, z: number, dir: string, t: Fl['t']) {
  const s = get(x, y, z); if (!s) return false; if (fluidOf(s)?.t === t) return false;
  const n = nm(s); if (n === 'ice' || n === 'frosted_ice') return false;
  const i = info(s); return !!i && sturdy(i, dir);
}
const HOR: [string, number, number][] = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]];
/** FlowingFluid.getFlow: куда течёт (единичный вектор или нули) — к соседям ниже уровнем, у стены падающая тянет вниз */
export function fluidFlow(get: Get, x: number, y: number, z: number, f: Fl): number[] {
  const me = own(f), same = (g: Fl | null) => !g || g.t === f.t; // affectsFlow: пусто или та же жидкость
  let fx = 0, fz = 0;
  for (const [, dx, dz] of HOR) {
    const X = x + dx, Z = z + dz, nf = fluidOf(get(X, y, Z) ?? undefined); if (!same(nf)) continue;
    let nh = own(nf), d = 0;
    if (nh === 0) {
      if (!BLOCKS_FLOW.has(nm(get(X, y, Z)))) { const bf = fluidOf(get(X, y - 1, Z) ?? undefined); if (same(bf)) { nh = own(bf); if (nh > 0) d = f32(me - f32(nh - f32(.8888889))); } }
    } else if (nh > 0) d = f32(me - nh);
    if (d !== 0) { fx += dx * d; fz += dz * d; }
  }
  let v = [fx, 0, fz];
  if (f.fall) for (const [dir, dx, dz] of HOR) if (solidFace(get, x + dx, y, z + dz, dir, f.t) || solidFace(get, x + dx, y + 1, z + dz, dir, f.t)) { v = norm(v); v[1] += -6; break; }
  return norm(v);
}
export type FluidHit = { water: number, lava: number, any: boolean };
/** EntityFluidInteraction.update + applyCurrentTo: в какой жидкости и насколько глубоко (от низа коробки); течение толкает
 *  (вода 0.014, лава 0.0023…; не игрок — по направлению суммы течений; почти стоит — не меньше 0.0045) */
export function fluidPush(e: Ent, get: Get, push = true): FluidHit {
  const a = box(e), b = a.map((v, i) => v + (i < 3 ? .001 : -.001)), ey = a[1];
  const x0 = Math.floor(b[0]), y0 = Math.floor(b[1]), z0 = Math.floor(b[2]), x1 = Math.ceil(b[3]) - 1, y1 = Math.ceil(b[4]) - 1, z1 = Math.ceil(b[5]) - 1;
  const tr = new Map<string, number>(), cur = { water: { h: 0, v: [0, 0, 0], n: 0 }, lava: { h: 0, v: [0, 0, 0], n: 0 } };
  let any = false;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    const f = fluidOf(get(x, y, z) ?? undefined); if (!f) continue;
    const top = y + fluidHeight(get, x, y, z, f); if (top < b[1]) continue;
    any = true; const type = f.t + (f.src ? '' : '_flowing'); // источник и течение — разные жидкости игры (у каждой своя глубина)
    const th = Math.max(top - ey, tr.get(type) ?? 0); tr.set(type, th);
    if (!push) continue;
    const c = cur[f.t]; let v = fluidFlow(get, x, y, z, f); c.h = Math.max(th, c.h); if (c.h < .4) v = v.map(q => q * c.h);
    c.v = [c.v[0] + v[0], c.v[1] + v[1], c.v[2] + v[2]]; c.n++;
  }
  const hit = { water: Math.max(tr.get('water') ?? 0, tr.get('water_flowing') ?? 0), lava: Math.max(tr.get('lava') ?? 0, tr.get('lava_flowing') ?? 0), any };
  for (const [t, scale] of [['water', .014], ['lava', .0023333333333333335]] as const) {
    if (!(t === 'water' ? hit.water : hit.lava) || !push) continue;
    const c = cur[t]; if (!c.n || c.v[0] * c.v[0] + c.v[1] * c.v[1] + c.v[2] * c.v[2] < N1E5) continue;
    let im = norm(c.v).map(q => q * scale);
    if (Math.abs(e.vx) < .003 && Math.abs(e.vz) < .003 && Math.hypot(im[0], im[1], im[2]) < .0045000000000000005) im = norm(im).map(q => q * .0045000000000000005);
    e.vx += im[0]; e.vy += im[1]; e.vz += im[2];
  }
  return hit;
}
/** AABB.collidedAlongVector: коробка сущности, сдвигаемая из from в to, задевает коробку c */
export function sweptHits(e: Ent, seg: number[], c: number[]) {
  const [h, ht] = SIZE[e.kind], f = [seg[0], seg[1] + ht / 2, seg[2]], t = [seg[3], seg[4] + ht / 2, seg[5]], hs = [h, ht / 2, h];
  const lo = [c[0] - hs[0] + 1e-7, c[1] - hs[1] + 1e-7, c[2] - hs[2] + 1e-7], hi = [c[3] + hs[0] - 1e-7, c[4] + hs[1] - 1e-7, c[5] + hs[2] - 1e-7];
  const inside = (p: number[]) => p[0] >= lo[0] && p[0] < hi[0] && p[1] >= lo[1] && p[1] < hi[1] && p[2] >= lo[2] && p[2] < hi[2];
  if (inside(t) || inside(f)) return true;
  let t0 = 0, t1 = 1; // AABB.clip: луч из from в to
  for (let i = 0; i < 3; i++) {
    const d = t[i] - f[i];
    if (Math.abs(d) < 1e-7) { if (f[i] < lo[i] || f[i] > hi[i]) return false; continue; }
    let a = (lo[i] - f[i]) / d, b = (hi[i] - f[i]) / d; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return false;
  }
  return true;
}
