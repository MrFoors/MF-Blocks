// Хоглин и зоглин (HoglinModel): голова опущена, ударяя — вскидывает; уши качаются на ходу; хоглин вне Незера дрожит
import { state, type MobLook } from '../view.ts';

const S = state(() => ({ hits: -1, left: 0, leftO: 0 })), { PI, sin, cos, abs, max } = Math;
const look = (m: string): MobLook => ({
  layers: v => { const n = m + (v.baby ? '_baby' : ''); return [{ m: n, t: 'hoglin/' + n }]; }, shakes: true, moves: v => S(v).left > 0 || !!(v.act & 64),
  tick: v => { const s = S(v); s.leftO = s.left; s.left = max(0, s.left - 1); if (s.hits !== v.hits) { if (s.hits >= 0) s.left = s.leftO = 10; s.hits = v.hits; } },
  pose: (v, { P, pt, pos, spd }) => {
    const s = S(v), k = 1 - abs(10 - 2 * (s.leftO + (s.left - s.leftO) * pt)) / 10, c = cos(pos) * 1.2 * spd, ear = spd * sin(pos); // AbstractHoglinRenderer: шаг — без множителя 0.6662
    P.head.rotation.x = .87266463 + k * (-PI / 9 - .87266463); if (v.baby) P.head.position.y += k * 2.5; P.right_ear.rotation.z = -PI * 2 / 9 - ear; P.left_ear.rotation.z = PI * 2 / 9 + ear;
    P.right_front_leg.rotation.x = P.left_hind_leg.rotation.x = c; P.left_front_leg.rotation.x = P.right_hind_leg.rotation.x = -c;
  },
});
export const hoglin = look('hoglin'), zoglin = look('zoglin');
