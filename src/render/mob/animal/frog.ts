// Лягушка и головастик (FrogModel, TadpoleModel): шаг, прыжок, кваканье, язык и плавание — по кадрам из игры
import { state, type MobLook, type View } from '../view.ts';
import { play } from '../anim.ts';

const JUMP = 64, CROAK = 128, TONGUE = 256, WET = 512, S = state(() => ({ /** что делает и с какого возраста */ does: 0, since: 0, floats: false, afloat: 0 }));
export const frog: MobLook = {
  layers: v => [{ m: 'frog', t: `frog/frog_${v.coat || 'temperate'}` }], stride: v => v.act & JUMP ? 0 : 25, moves: v => !!(v.act & (JUMP | CROAK | TONGUE | WET)),
  tick: v => { const s = S(v), does = v.act & (JUMP | CROAK | TONGUE), floats = !!(v.act & WET) && v.spd < 1e-5; if (does !== s.does) { s.does = does; s.since = v.age; } if (floats && !s.floats) s.afloat = v.age; s.floats = floats; },
  pose: (v, p) => {
    const { P, age } = p, s = S(v), sec = Math.max(0, age - s.since) / 20, H = P.head; H.rotation.set(H.userData.base[3], H.userData.base[4], H.userData.base[5]); for (const n in P) P[n].scale.setScalar(1); P.croaking_body.visible = s.does === CROAK;
    if (s.does) play(p, s.does === JUMP ? 'frog_jump' : s.does === CROAK ? 'frog_croak' : 'frog_tongue', sec);
    const wet = v.act & WET; play(p, wet ? 'frog_swim' : 'frog_walk', p.pos * (wet ? .05 : .075), Math.min(1, p.spd * 2.5)); if (s.floats) play(p, 'frog_idle_water', Math.max(0, age - s.afloat) / 20);
  },
};
export const tadpole: MobLook = { layers: () => [{ m: 'tadpole', t: 'tadpole/tadpole' }], moves: () => true, pose: (v: View, { P, age }) => { P.tail.rotation.y = -(v.act & WET ? 1 : 1.5) * .25 * Math.sin(.3 * age); } };
