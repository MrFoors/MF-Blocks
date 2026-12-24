// Коза (GoatModel, BabyGoatModel): перед тараном опускает голову за секунду, поднимает вдвое быстрее; рога — какие остались
import { state, type MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';

const LOW = 64, S = state(() => ({ low: 0, lowO: 0 })), { PI } = Math;
export const goat: MobLook = {
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'goat' + b, t: 'goat/goat' + b }]; },
  tick: v => { const s = S(v); s.lowO = s.low; s.low = Math.max(0, Math.min(20, s.low + (v.act & LOW ? 1 : -2))); }, moves: v => { const s = S(v); return s.low !== s.lowO; },
  pose: (v, p) => {
    quadruped(v, p); const { P } = p, { low } = S(v), horns = +(v.coat.split(':')[1] || 3);
    P.left_horn.visible = !!(horns & 1); P.right_horn.visible = !!(horns & 2);
    if (low) P.head.rotation.x = low / 20 * (v.baby ? 52.5 : 30) * PI / 180; else if (v.baby) P.head.rotation.x = PI / 8;
  },
};
