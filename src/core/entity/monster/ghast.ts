// Гаст (Ghast): парит и плюётся взрывными шарами; шар можно отбить — он убьёт самого гаста
import { box, boxesNear, dims, f32, sweptHits } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { drop, monster, type Kind } from '../mob.ts';
import { LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2 } from '../ai/angles.ts';
import { player } from '../ai/goal/target.ts';

const S = state(() => ({ /** через сколько тиков толкнётся; раскрыл рот — сейчас плюнет */ wait: 0, hot: false })), D = f32(Math.PI / 180);
/** RandomFloatAroundGoal: выбирает точку в 16 блоках */
function wander(b: Brain, prio: number) {
  const { e, rnd: r } = b, k = () => f32(f32(f32(r.float() * 2) - 1) * 16);
  b.goal(prio, MOVE, {
    can: () => { if (b.op !== 'move') return true; const d = (b.want[0] - e.x) ** 2 + (b.want[1] - e.y) ** 2 + (b.want[2] - e.z) ** 2; return d < 1 || d > 3600; }, go: () => false,
    start: () => { b.aimAt([e.x + k(), e.y + k(), e.z + k()], 1); },
  });
}
/** GhastLookGoal: смотрит, куда летит, а есть цель — на неё */
function face(b: Brain, prio: number) {
  const { e } = b; b.goal(prio, LOOK, { every: true, can: () => true, go: () => true, tick: () => { const t = b.enemy(); if (t && !(b.far(t) < 4096)) return; e.rot = e.yaw = f32(-f32(atan2(t ? t.x - e.x : e.vx, t ? t.z - e.z : e.vz)) * DEG); } });
}
/** GhastShootFireballGoal: секунду целится — шар, потом две секунды отдыха */
function shoot(b: Brain, prio: number) {
  const { e, env } = b, s = S(b), can = () => !!b.enemy(), call = (ev: string) => env.sound(e, 'entity.ghast.' + ev, 10, (env.random() - env.random()) * .2 + 1); let load = 0;
  b.goal(prio, 0, {
    every: true, can, go: can, start: () => { load = 0; }, stop: () => { s.hot = false; },
    tick: () => {
      const t = b.enemy(); if (!t) return;
      if (b.far(t) < 4096 && b.see(t)) {
        if (++load === 10) call('warn');
        if (load === 20) {
          const p = f32(e.pitch * D), y = f32(-e.head * D), v = [f32(msin(y) * mcos(p)), f32(mcos(y) * mcos(p))], mid = e.y + dims(e)[1] * .5; call('shoot');
          env.spit(e, [e.x + v[0] * 4, mid + .5, e.z + v[1] * 4], [t.x - (e.x + v[0] * 4), t.y + f32(dims(t)[1]) * .5 - (.5 + mid), t.z - (e.z + v[1] * 4)], 'fireball'); load = -40;
        }
      } else if (load > 0) load--;
      s.hot = load > 10;
    },
  });
}
/** GhastMoveControl: раз в 2–6 тиков толкается к точке; путь закрыт — выберет другую */
function steer(b: Brain) {
  const { e, env } = b, s = S(b); if (b.op !== 'move' || s.wait-- > 0) return; s.wait += b.rnd.int(5) + 2;
  const d = [b.want[0] - e.x, b.want[1] - e.y, b.want[2] - e.z], a = box(e), from = [e.x, e.y, e.z], to = b.want, here = (c: number[]) => a[0] < c[6] + 1 && a[3] > c[6] && a[1] < c[7] + 1 && a[4] > c[7] && a[2] < c[8] + 1 && a[5] > c[8];
  if (boxesNear(env.get, env.minY, a, d).some(c => !here(c) && sweptHits(e, from, to, c))) { b.op = 'wait'; return; }
  const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), k = l < f32(1e-5) ? 0 : .06 * 5 / 3; e.vx += d[0] / l * k; e.vy += d[1] / l * k; e.vz += d[2] / l * k;
}
export const ghast: Kind = {
  ...monster, w: 4, h: 4, eye: f32(2.6), hp: 10, speed: f32(.7), range: 100, vol: 5, swims: false, noFall: true, fireproof: true, silent: true, drifts: true, glides: true, noClimb: true, steer, loot: [drop('ghast_tear', 0, 1), drop('gunpowder', 0, 2)],
  goals: b => { wander(b, 5); face(b, 7); shoot(b, 7); player(b, 1, undefined, () => { const p = b.env.player(); return !!p && Math.abs(p.y - b.e.y) <= 4; }); }, act: (_e, b) => S(b).hot ? 512 : 0,
};
