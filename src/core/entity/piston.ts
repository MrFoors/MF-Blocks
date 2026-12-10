// Поршень толкает сущности (PistonMovingBlockEntity: getCollisionShape, moveCollidedEntities, Entity.move(PISTON)).
// Движущийся блок: столкновения — по его форме, сдвинутой на прогресс; толкает то, что попало в полосу его хода.
import { info } from '../world/game.ts';
import { str } from '../world/blocks.ts';
import { box, moveBy, type Ent, type Get } from './base.ts';

export type Dir = 'down' | 'up' | 'north' | 'south' | 'west' | 'east';
export const DV: Record<Dir, number[]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const OPP: Record<Dir, Dir> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
/** движущийся блок: что едет, куда, прогресс (как видит мир сейчас) */
export type Mover = { x: number, y: number, z: number, moved: string, dir: Dir, extending: boolean, source: boolean, p: number };

const isBase = (s: string) => /^minecraft:(sticky_)?piston\[/.test(s);
const shape = (s: string): number[][] => (info(s)?.collision ?? []).map(b => [b[0] + .5, b[1] + .5, b[2] + .5, b[3] + .5, b[4] + .5, b[5] + .5]);
const off = (bs: number[][], d: number[]) => bs.map(b => [b[0] + d[0], b[1] + d[1], b[2] + d[2], b[3] + d[0], b[4] + d[1], b[5] + d[2]]);
const ext = (m: Mover) => m.extending ? m.p - 1 : 1 - m.p; // getExtendedProgress
const movement = (m: Mover) => m.extending ? m.dir : OPP[m.dir];
const head = (m: Mover, short: boolean) => str('piston_head', { facing: m.dir, short: String(short), type: m.moved.startsWith('minecraft:sticky_piston') ? 'sticky' : 'normal' });

/** форма для столкновений (getCollisionShape), в долях клетки; noclip — направление толчка, которым сейчас двигают */
export function moverBoxes(m: Mover, noclip: Dir | null): number[][] {
  const headShape = !m.extending && m.source && isBase(m.moved) ? shape(m.moved.replace('extended=false', 'extended=true')) : [];
  if (m.p < 1 && noclip === movement(m)) return headShape;
  const st = m.source ? head(m, m.extending !== (1 - m.p < .25)) : m.moved, e = ext(m), d = DV[m.dir];
  return [...headShape, ...off(shape(st), [d[0] * e, d[1] * e, d[2] * e])];
}

const hit = (a: number[], b: number[]) => a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]; // AABB.intersects
/** PistonMath.getMovementArea: полоса, которую грань проходит за шаг */
function area(a: number[], d: Dir, amount: number) {
  const s = DV[d][0] + DV[d][1] + DV[d][2], v = amount * s, lo = Math.min(v, 0), hi = Math.max(v, 0), ax = DV[d][0] ? 0 : DV[d][1] ? 1 : 2, r = [...a];
  const edge = s > 0 ? a[ax + 3] : a[ax]; r[ax] = edge + lo; r[ax + 3] = edge + hi; return r;
}
/** getMovement: насколько вытолкнуть, чтобы коробка b вышла из a по направлению d */
const outOf = (a: number[], d: Dir, b: number[]) => d === 'east' ? a[3] - b[0] : d === 'west' ? b[3] - a[0] : d === 'down' ? b[4] - a[1] : d === 'south' ? a[5] - b[2] : d === 'north' ? b[5] - a[2] : a[4] - b[1];

/** moveCollidedEntities за один шаг поршня (до +0,5 прогресса) */
export function pushEntities(m: Mover, np: number, list: Ent[], get: Get, minY: number, time: number) {
  const mv = movement(m), dp = np - m.p;
  const st = !m.extending && m.source && isBase(m.moved) ? head(m, m.p > .25) : m.moved; // getCollisionRelatedBlockState
  const e = ext(m), d = DV[m.dir], boxes = off(shape(st), [m.x + d[0] * e, m.y + d[1] * e, m.z + d[2] * e]); if (!boxes.length) return;
  const b = [Math.min(...boxes.map(q => q[0])), Math.min(...boxes.map(q => q[1])), Math.min(...boxes.map(q => q[2])), Math.max(...boxes.map(q => q[3])), Math.max(...boxes.map(q => q[4])), Math.max(...boxes.map(q => q[5]))];
  const ar = area(b, mv, dp), big = [Math.min(ar[0], b[0]), Math.min(ar[1], b[1]), Math.min(ar[2], b[2]), Math.max(ar[3], b[3]), Math.max(ar[4], b[4]), Math.max(ar[5], b[5])];
  const slime = m.moved.startsWith('minecraft:slime_block');
  for (const en of list.filter(q => !q.removed && hit(box(q), big))) {
    if (slime) { const v = DV[mv]; if (v[0]) en.vx = v[0]; else if (v[1]) en.vy = v[1]; else en.vz = v[2]; } // отскок от слизи
    let delta = 0;
    for (const q of boxes) { const ma = area(q, mv, dp), eb = box(en); if (hit(ma, eb)) { delta = Math.max(delta, outOf(ma, mv, eb)); if (delta >= dp) break; } }
    if (delta <= 0) continue;
    moveBy(en, get, minY, mv, Math.min(delta, dp) + .01, time);
    if (!m.extending && m.source) { // fixEntityWithinPistonBase: втягивание — сущность, заехавшую в клетку основания, выталкивает обратно
      const eb = box(en), cell = [m.x, m.y, m.z, m.x + 1, m.y + 1, m.z + 1];
      if (hit(eb, cell)) { const op = OPP[mv], cut = [Math.max(eb[0], cell[0]), Math.max(eb[1], cell[1]), Math.max(eb[2], cell[2]), Math.min(eb[3], cell[3]), Math.min(eb[4], cell[4]), Math.min(eb[5], cell[5])];
        const a = outOf(cell, op, eb) + .01; if (Math.abs(a - (outOf(cell, op, cut) + .01)) < .01) moveBy(en, get, minY, op, Math.min(a, dp) + .01, time, mv); }
    }
  }
}
