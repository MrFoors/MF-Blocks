// Крипер (Creeper): подходит, шипит 1,5 секунды и взрывается; боится кошек
import { f32 } from '../base.ts';
import { drop, monster, type Kind } from '../mob.ts';
import { MOVE, state, type Brain } from '../ai/brain.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { avoid, float, nearest, stroll } from '../ai/goal/move.ts';
import { avenge, player } from '../ai/goal/target.ts';

const S = state(() => ({ /** шипит (1) или гаснет (−1); подожгли огнивом */ swell: -1, lit: false }));

/** SwellGoal: цель ближе 3 блоков — шипит, дальше 7 или не видно — гаснет */
function swell(b: Brain, prio: number) {
  const s = S(b); let id: number | null = null; const close = () => { const t = b.enemy(); return s.swell > 0 || !!t && b.far(t) < 9; };
  b.goal(prio, MOVE, {
    every: true, can: close, go: close, start: () => { b.path = null; id = b.foe; }, stop: () => { id = null; },
    tick: () => { const t = b.enemy(id); s.swell = !t || b.far(t) > 49 || !b.see(t) ? -1 : 1; },
  });
}
export const creeper: Kind = {
  ...monster, w: .6, h: 1.7, eye: 1.445, hp: 20, swims: true, mute: true, plainSteps: true, speed: .25, loot: [drop('gunpowder', 0, 2)],
  goals: b => { float(b); swell(b, 2); avoid(b, 3, 6, 1, 1.2, nearest(b, /^ocelot$/, 6)); avoid(b, 3, 6, 1, 1.2, nearest(b, /^cat$/, 6)); melee(b, 4, { strikes: false }); stroll(b, 5, .8); watch(b, 6, 8); idle(b, 6); player(b, 1); avenge(b, 2); },
  begin: (w, e, b) => { // Creeper.tick
    if (e.hp <= 0) return; const s = S(b), f = e.fuse ?? 0; if (s.lit) s.swell = 1; if (s.swell > 0 && !f) w.env.sound(e, 'entity.creeper.primed', 1, .5);
    e.fuse = Math.max(0, f + s.swell); if (e.fuse >= 30) { w.remove(e); w.env.explode(e, e.charged ? 6 : 3); return true; }
  },
  use: (w, e, item, b) => { // поджечь огнивом
    if (!/^(flint_and_steel|fire_charge)$/.test(item)) return;
    w.env.sound(e, item === 'fire_charge' ? 'item.firecharge.use' : 'item.flintandsteel.use', 1, f32(f32(b.rnd.float() * f32(.4)) + f32(.8))); S(b).lit = true; return 'lit';
  },
  fell: e => { if (e.fall > 0) e.fuse = Math.min(25, (e.fuse ?? 0) + Math.trunc(e.fall * 1.5)); }, brave: e => Math.floor(e.hp - 1), act: (e, b) => (S(b).swell > 0 ? 8 : 0) | (e.charged ? 512 : 0), zapped: (_w, e) => { e.charged = true; },
};
