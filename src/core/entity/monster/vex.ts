// Вредина (Vex): летает сквозь стены, бросается на цель с мечом. Призванная держится у места призыва, бьёт того же, кого хозяин, и через полминуты — две начинает таять
import { box, f32 } from '../base.ts';
import { monster, type Kind } from '../mob.ts';
import { MOVE, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2 } from '../ai/angles.ts';
import { watch, watchMob } from '../ai/goal/look.ts';
import { float } from '../ai/goal/move.ts';
import { avenge, keep, player, type Memo } from '../ai/goal/target.ts';
import { RAIDER } from './illager.ts';

const S = state(() => ({ /** летит на цель */ rush: false }));
/** VexChargeAttackGoal */
function charge(b: Brain) {
  const { e, env, rnd: r } = b, s = S(b), aim = () => { const t = b.enemy()!; b.aimAt([t.x, b.eyesOf(t), t.z], 1); };
  b.goal(4, MOVE, {
    every: true, can: () => { const t = b.enemy(); return !!t && b.op !== 'move' && r.int(4) === 0 && b.far(t) > 4; }, go: () => b.op === 'move' && s.rush && !!b.enemy(),
    start: () => { aim(); s.rush = true; env.sound(e, 'entity.vex.charge', 1, 1); }, stop: () => { s.rush = false; },
    tick: () => { const t = b.enemy(); if (!t) return; const p = box(e), q = box(t); if ([0, 1, 2].every(i => p[i] < q[i + 3] && p[i + 3] > q[i])) { env.strike(e, t); s.rush = false; } else if (b.far(t) < 9) aim(); },
  });
}
/** VexRandomMoveGoal: в пустую клетку недалеко от дома */
function flit(b: Brain) {
  const { e, env, rnd: r } = b;
  b.goal(8, MOVE, {
    can: () => b.op !== 'move' && r.int(4) === 0, go: () => false,
    tick: () => { const h: number[] = e.mem?.at ?? b.cell(); for (let i = 0; i < 3; i++) { const x = h[0] + r.int(15) - 7, y = h[1] + r.int(11) - 5, z = h[2] + r.int(15) - 7; if (y < env.minY || env.get(x, y, z)) continue; b.aimAt([x + .5, y + .5, z + .5], .25); if (!b.enemy()) b.lookAt(x + .5, y + .5, z + .5, 180, 20); break; } },
  });
}
/** VexMoveControl: разгоняется к точке, у самой — тормозит */
function steer(b: Brain) {
  if (b.op !== 'move') return; const { e } = b, d = [b.want[0] - e.x, b.want[1] - e.y, b.want[2] - e.z], l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), a = box(e);
  if (l < (a[3] - a[0] + (a[4] - a[1]) + (a[5] - a[2])) / 3) { b.op = 'wait'; e.vx *= .5; e.vy *= .5; e.vz *= .5; return; }
  const k = b.wantSpeed * .05 / l; e.vx += d[0] * k; e.vy += d[1] * k; e.vz += d[2] * k; const t = b.enemy();
  e.rot = e.yaw = f32(-f32(t ? atan2(t.x - e.x, t.z - e.z) : atan2(e.vx, e.vz)) * DEG);
}
export const vex: Kind = {
  ...monster, w: f32(.4), h: f32(.8), eye: f32(.51875), hp: 14, xp: 3, speed: f32(.7), hit: 9 /* 4 и железный меч */, swims: true, shines: true, fireproof: true, ghostly: true, loot: [], steer,
  goals: b => {
    float(b); charge(b); flit(b); watch(b, 9, 3, undefined, 1); watchMob(b, 10, 8, /./, f32(.02)); avenge(b, 1, true, undefined, RAIDER);
    const { e, env } = b, st: Memo = { un: 0, lim: 30, id: null }, boss = () => { const o = e.mem?.own !== undefined ? env.find(e.mem.own) : null; return o ? env.mind(o).enemy() : null; };
    b.hunt(2, { can: () => !!boss(), go: () => keep(b, st, false), start: () => { b.foe = boss()!.id; st.un = 0; }, stop: () => { b.foe = null; } }, 0); // VexCopyOwnerTargetGoal
    player(b, 3);
  },
  tick: (w, e, b) => { b.light = true; const m = e.mem; if (m?.life !== undefined && --m.life <= 0) { m.life = 20; w.hurt(e, 1, { fall: true }); } }, act: (_e, b) => S(b).rush ? 512 : 0,
};
