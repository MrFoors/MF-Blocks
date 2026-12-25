// Курица: в воздухе машет крыльями
import { lerp, state, type MobLook } from '../view.ts';

const S = state(() => ({ /** взмах крыльев (Chicken.aiStep) */ flap: 0, flapO: 0, power: 0, powerO: 0, fling: 1 }));
export const chicken: MobLook = {
  layers: v => { const k = v.coat || 'temperate'; return [v.baby ? { m: 'chicken_baby', t: `chicken/chicken_${k}_baby` } : { m: k === 'cold' ? 'chicken_cold' : 'chicken', t: 'chicken/chicken_' + k }]; }, // холодная — с хвостом и хохолком
  tick: v => { const s = S(v); s.flapO = s.flap; s.powerO = s.power; s.power = Math.max(0, Math.min(1, s.power + (v.ground ? -1 : 4) * .3)); if (!v.ground && s.fling < 1) s.fling = 1; s.fling *= .9; s.flap += s.fling * 2; },
  pose: (v, { P, pt, a, spd }) => {
    const s = S(v), c = Math.cos(a) * 1.4 * spd, f = (Math.sin(lerp(pt, s.flapO, s.flap)) + 1) * lerp(pt, s.powerO, s.power);
    P.right_leg.rotation.x = c; P.left_leg.rotation.x = -c; P.right_wing.rotation.z = f; P.left_wing.rotation.z = -f;
  },
  moves: v => S(v).power > 0,
};
