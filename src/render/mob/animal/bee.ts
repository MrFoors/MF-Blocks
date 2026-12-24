// Пчела (BeeModel, AdultBeeModel, BeeRenderer): машет крыльями, покачивается, злая — красноглазая и летит прямо; перед уколом переворачивается жалом вперёд
import { lerp, sparks, state, type MobLook } from '../view.ts';

const ROLLS = 64, STUNG = 128, { PI, cos, max, min } = Math, S = state(() => ({ roll: 0, rollO: 0, key: {} }));
const angry = (coat: string) => coat.endsWith(':angry'), nectar = (coat: string) => coat.startsWith('nectar'), wrapRad = (d: number) => { d %= 2 * PI; return d >= PI ? d - 2 * PI : d < -PI ? d + 2 * PI : d; };
export const bee: MobLook = {
  layers: v => [{ m: v.baby ? 'bee_baby' : 'bee', t: `bee/bee${angry(v.coat) ? '_angry' : ''}${nectar(v.coat) ? '_nectar' : ''}${v.baby ? '_baby' : ''}` }],
  tick: v => {
    const s = S(v); s.rollO = s.roll; s.roll = v.act & ROLLS ? min(1, s.roll + .2) : max(0, s.roll - .24); if (v.dead) return;
    const go = Math.hypot(v.to.x - v.from.x, v.to.z - v.from.z), lo = v.baby ? 1.1 : .7, hi = lo + .4; // BeeSoundInstance: чем быстрее, тем громче и выше
    sparks.hum?.(s.key, angry(v.coat), go >= .01 ? min(go, .5) * 1.2 : 0, lerp(max(lo, min(hi, go)), lo, hi), v.to.x, v.to.y, v.to.z);
    if (nectar(v.coat) && Math.random() < .05) for (let i = 0; i < Math.floor(Math.random() * 2) + 1; i++) sparks.nectar?.(v.to.x + .5 + (Math.random() - .5) * .6, v.to.y + .75, v.to.z + .5 + (Math.random() - .5) * .6);
  },
  moves: v => !v.ground || S(v).rollO > 0,
  pose: (v, { P, pt, age }) => {
    const s = S(v), { bone: B, right_wing: R, left_wing: L, front_legs: f, middle_legs: m, back_legs: b } = P; P.stinger.visible = !(v.act & STUNG);
    if (!v.ground) {
      R.rotation.y = 0; R.rotation.z = cos(age * 120.32113 * PI / 180) * PI * .15; L.rotation.x = R.rotation.x; L.rotation.y = 0; L.rotation.z = -R.rotation.z; f.rotation.x = m.rotation.x = b.rotation.x = PI / 4;
      if (!angry(v.coat)) { const c = cos(age * .18); B.rotation.x = .1 + c * PI * .025; B.position.y -= c * .9; f.rotation.x = -c * PI * .1 + PI / 8; b.rotation.x = -c * PI * .05 + PI / 4; if (P.left_antenna) P.left_antenna.rotation.x = P.right_antenna.rotation.x = c * PI * .03; }
    }
    const roll = lerp(pt, s.rollO, s.roll); if (roll > 0) B.rotation.x += roll * wrapRad(3.0915928 - B.rotation.x);
  },
};
