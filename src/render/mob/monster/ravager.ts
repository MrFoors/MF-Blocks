// Разоритель (RavagerModel): кусает — голова вперёд, оглушён — мотает головой, ревёт — раскрывает пасть
import { state, type MobLook } from '../view.ts';

const S = state(() => ({ /** тиков до конца: укус, оглушение, рёв */ bite: 0, stun: 0, roar: 0 })), BITE = 512, STUN = 1024, ROAR = 2048, { PI, sin, cos, abs } = Math;
export const ravager: MobLook = {
  layers: () => [{ m: 'ravager', t: 'illager/ravager' }], moves: v => { const s = S(v); return s.bite + s.stun + s.roar > 0; },
  changed: (v, was) => { const s = S(v), on = (f: number) => !!(v.act & f) && !(was.act & f); if (on(BITE)) s.bite = 10; if (on(STUN)) s.stun = 40; if (on(ROAR)) s.roar = 20; },
  tick: v => { const s = S(v); if (s.bite) s.bite--; if (s.stun) s.stun--; if (s.roar) s.roar--; },
  pose: (v, { P, a, spd, pt }) => {
    const s = S(v), n = P.neck, bite = s.bite ? s.bite - pt : 0, stun = s.stun ? s.stun - pt : 0; let jaw: number;
    if (bite > 0) { const k = ((1 + (abs(bite % 10 - 5) - 2.5) / 2.5) * .5) ** 3 * 12; n.position.set(0, -7, -6.5 + k); jaw = bite > 5 ? sin((bite - 4) / 4) * PI * .4 : PI / 20 * sin(PI * bite / 10); } // Mth.triangleWave
    else { n.rotation.x = stun > 0 ? .21991149 : 0; n.position.set(stun > 0 ? sin(stun / 4) * 3 : 0, -7 + sin(n.rotation.x), 5.5); jaw = PI * (stun > 0 ? .05 : .01); if (!stun && s.roar) jaw = PI / 2 * sin((20 - s.roar + pt) / 20 * PI * .25); }
    if (P.mouth) P.mouth.rotation.x = jaw; const c = cos(a) * .4 * spd; P.right_hind_leg.rotation.x = P.left_front_leg.rotation.x = c; P.left_hind_leg.rotation.x = P.right_front_leg.rotation.x = -c;
  },
};
