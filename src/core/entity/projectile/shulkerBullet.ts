// Пуля шалкера (ShulkerBullet): летит по осям к цели, поворачивая раз в полсекунды-две с половиной; попала — 4 урона и левитация. Ударить — разлетится
import { GameRandom } from '../../random.ts';
import { box, f32, type Ent } from '../base.ts';
import { DIRS, firm } from '../monster/shulker.ts';
import type { Shots } from './projectile.ts';
import type { Thrown } from './throw.ts';

export type Bullet = Thrown & { /** номер цели; куда летит (Direction), сколько тиков до поворота, скорость, к которой стремится */ prey: number, way: number, turnIn: number, pull: number[] };
const rolls = new WeakMap<Bullet, GameRandom>(), rnd = (w: Shots, e: Bullet) => { let r = rolls.get(e); if (!r) rolls.set(e, r = new GameRandom(w.replay ? 0n : BigInt(Math.floor(w.env.random() * 2 ** 48)))); return r; };
const target = (w: Shots, id: number) => id < 0 ? w.env.player?.() ?? null : w.env.list.find(o => o.id === id && !o.removed) ?? null, cell = (o: { x: number, y: number, z: number }) => [Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)];
const FACES = [0, 1, 2, 3, 4, 5], AX = [1, 1, 2, 2, 0, 0];

/** selectNextMoveDirection: по любой оси, кроме прежней, если путь свободен */
function steer(w: Shots, e: Bullet, avoid: number, t: Ent) {
  const r = rnd(w, e), up = f32(t.tall ?? 1.8) * .5, to = [Math.floor(t.x), Math.floor(t.y + up), Math.floor(t.z)], at = cell(e), empty = (d: number) => !w.env.get(at[0] + DIRS[d][0], at[1] + DIRS[d][1], at[2] + DIRS[d][2]); let goal = [to[0] + .5, to[1] + up, to[2] + .5];
  if (!((to[0] + .5 - e.x) ** 2 + (to[1] + .5 - e.y) ** 2 + (to[2] + .5 - e.z) ** 2 < 4)) {
    const ways: number[] = []; for (const [ax, more, less] of [[0, 5, 4], [1, 1, 0], [2, 3, 2]]) if (avoid !== ax) { if (at[ax] < to[ax] && empty(more)) ways.push(more); else if (at[ax] > to[ax] && empty(less)) ways.push(less); }
    let d = FACES[r.int(6)]; if (ways.length) d = ways[r.int(ways.length)]; else for (let i = 5; !empty(d) && i > 0; i--) d = FACES[r.int(6)]; e.way = d; goal = [e.x + DIRS[d][0], e.y + DIRS[d][1], e.z + DIRS[d][2]];
  } else e.way = -1;
  const v = [goal[0] - e.x, goal[1] - e.y, goal[2] - e.z], l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); e.pull = v.map(q => l === 0 ? 0 : q / l * .15); e.turnIn = 10 + r.int(5) * 10;
}
export function tickBullet(w: Shots, e: Bullet) {
  e.xo = e.x; e.yo = e.y; e.zo = e.z; w.leave(e); const t = target(w, e.prey); if (!t || (t as { hp?: number }).hp! <= 0) e.vy -= .04; else { e.pull = e.pull.map(v => Math.max(-1, Math.min(1, v * 1.025))); e.vx += (e.pull[0] - e.vx) * .2; e.vy += (e.pull[1] - e.vy) * .2; e.vz += (e.pull[2] - e.vz) * .2; }
  const from = [e.x, e.y, e.z], to = [e.x + e.vx, e.y + e.vy, e.z + e.vz], hit = w.clip(from, to), ent = w.nearestTarget(e, from, hit ? hit.slice(0, 3) : to); [e.x, e.y, e.z] = to; w.effects(e, from, to); w.changed.add(e);
  if (ent) { w.env.hitEntity?.(e, ent.t, 4); return w.remove(e); } if (hit) { w.env.sound?.(e, 'entity.shulker_bullet.hit', 1, 1); w.env.burst?.(e, true); return w.remove(e); }
  if (!t) return; if (e.turnIn > 0 && --e.turnIn === 0) steer(w, e, e.way < 0 ? -1 : AX[e.way], t);
  if (e.way < 0) return; const c = cell(e), ax = AX[e.way], q = DIRS[e.way]; if (firm(w, [c[0] + q[0], c[1] + q[1], c[2] + q[2]], 1) || c[ax] === cell(t)[ax]) steer(w, e, ax, t);
}
export function bullet(w: Shots, own: Ent, t: Ent, axis: number) {
  const a = box(own), e = w.add<Bullet>({ own: own.id, from: 'shulker', ...w.base(w.taped('shulker_bullet')?.[0] ?? 0, (a[0] + a[3]) / 2, (a[1] + a[4]) / 2, (a[2] + a[5]) / 2, [0, 0, 0]), kind: 'bottle', wet: false, what: 'shulker_bullet', fire: 0, wide: .15625, tall: .3125, prey: t.id, way: 1, turnIn: 0, pull: [0, 0, 0] });
  steer(w, e, axis, t); return e;
}
/** ударили — разлетелась */
export function burst(w: Shots, e: Ent) { w.env.sound?.(e, 'entity.shulker_bullet.hurt', 1, 1); w.env.burst?.(e, false); w.remove(e); }
