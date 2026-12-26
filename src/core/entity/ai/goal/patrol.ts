// Патруль (PatrollingMonster.LongDistancePatrolGoal, Raider.HoldGroundAttackGoal): главарь ведёт остальных к далёкой точке; увидев врага издали, стоят и смотрят, пока не подойдёт на 10 блоков
import { mcos, msin } from '../../../mth.ts';
import { leafless } from '../../natural.ts';
import { RAIDER } from '../../raid.ts';
import { LOOK, MOVE, type Brain } from '../brain.ts';

const COS = mcos(90), SIN = msin(90) /* поворот на 90 — в игре радиан, не градусов */;
/** зовётся первой: в игре эта цель добавлена раньше остальных */
export function march(b: Brain) {
  const { e, env, rnd: r } = b, high = (x: number, z: number) => leafless({ get: env.get, min: env.minY, top: (i, k) => env.roof(i, k) - 1 }, x, z) + 1; let wait = -1; const on = () => !!e.patrol?.on && !b.enemy() && !b.driven && !!e.patrol.to && env.time() >= wait;
  b.goal(4, MOVE, {
    can: on, go: on,
    tick: () => {
      if (!b.done()) return; const p = e.patrol!, mates = env.kin(e, 16, 16, RAIDER).filter(o => o !== e && !env.raids.active(o)), to = p.to!; if (!mates.length) { p.on = false; return; }
      if (p.chief && (to[0] + .5 - e.x) ** 2 + (to[1] + .5 - e.y) ** 2 + (to[2] + .5 - e.z) ** 2 < 100) { p.to = aim(b); return; }
      const T = [to[0] + .5, to[1], to[2] + .5], d = [e.x - T[0], e.y - T[1], e.z - T[2]], q = [(d[0] * COS + d[2] * SIN) * .4 + T[0] - e.x, d[1] * .4 + T[1] - e.y, (d[2] * COS - d[0] * SIN) * .4 + T[2] - e.z], l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]), go = (v: number) => l < 1e-5 ? 0 : v / l * 10;
      const x = Math.floor(go(q[0]) + e.x), z = Math.floor(go(q[2]) + e.z), at = [x, high(x, z), z];
      if (!b.moveToward(at, p.chief ? .595 : .7)) { const m = b.cell(), i = m[0] - 8 + r.int(16), j = m[2] - 8 + r.int(16); b.moveTo([i, high(i, j), j], .7); wait = env.time() + 200; } else if (p.chief) for (const o of mates) o.patrol = { ...o.patrol, on: true, to: at };
    },
  });
}
/** findPatrolTarget */
export const aim = (b: Brain) => { const c = b.cell(), x = -500 + b.rnd.int(1000); return [c[0] + x, c[1], c[2] - 500 + b.rnd.int(1000)]; };
export function hold(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, on = () => !e.raid && !!e.patrol?.on && !!b.enemy() && !b.angry && !(b.hurtBy && b.hurtBy.id < 0), call = (bold: boolean) => { for (const o of env.kin(e, 8, 8, RAIDER)) if (o !== e && o.hp > 0 && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 + (o.z - e.z) ** 2 <= 64) { const m = env.mind(o); m.foe = b.foe; if (bold) m.angry = true; } };
  b.goal(prio, MOVE | LOOK, { every: true, can: on, go: on, start: () => { b.path = null; call(false); }, stop: () => { if (b.enemy()) { call(true); b.angry = true; } }, tick: () => { const t = b.enemy(); if (!t) return; if (b.far(t) > 100) { b.watch(t, 30, 30); if (r.int(50) === 0) env.murmur(e); } else b.angry = true; } });
}
