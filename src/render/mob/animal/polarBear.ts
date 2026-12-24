// Белый медведь (PolarBearModel): злой — встаёт на дыбы за 6 тиков
import { lerp, state, type MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

const S = state(() => ({ up: 0, upO: 0 })), UP = 64, { PI } = Math;
export const polar_bear: MobLook = {
  layers: v => [v.baby ? { m: 'polar_bear_baby', t: 'bear/polarbear_baby' } : { m: 'polar_bear', t: 'bear/polarbear' }],
  tick: v => { const s = S(v); s.upO = s.up; s.up = Math.max(0, Math.min(6, s.up + (v.act & UP ? 1 : -1))); },
  moves: v => { const s = S(v); return s.up !== s.upO || s.up > 0 && s.up < 6; },
  pose: (v, p) => {
    quadruped(v, p); const s = S(v), { P } = p, k = (lerp(p.pt, s.upO, s.up) / 6) ** 2, q = v.baby ? .5 : 1; if (!k) return;
    P.body.rotation.x -= k * PI * .35; P.body.position.y += k * q * 2; P.head.position.y -= k * 24; P.head.position.z += k * 13; P.head.rotation.x += k * PI * .15;
    for (const side of ['right', 'left']) { const f = P[side + '_front_leg']; f.position.y -= k * q * 20; f.position.z += k * q * 4; f.rotation.x -= k * PI * .45; }
  },
};
