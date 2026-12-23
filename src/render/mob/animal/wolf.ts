// Волк (AdultWolfModel, BabyWolfModel): дикий, злой, приручённый; сидит, просит еду, отряхивается; хвост — по здоровью
import { lerp, sparks, state, type MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';
import { wet } from '../skins.ts';
import { collar, petCoat } from './pet.ts';

const S = state(() => ({ /** отряхивается (0…2) */ shake: 0, shakeO: 0, /** склонил голову, когда просит (0…1) */ beg: 0, begO: 0 }));
const ANGRY = 16, SITS = 32, BEGS = 64, SHAKES = 128, WET = 256, { PI, sin, cos } = Math;

export const wolf: MobLook = {
  layers: v => {
    const { skin, collar } = petCoat(v), b = v.baby ? '_baby' : '', m = 'wolf' + b;
    return [{ m, t: `wolf/wolf${skin}${collar ? '_tame' : v.act & ANGRY ? '_angry' : ''}${b}` }, ...(collar ? [{ m, t: `wolf/wolf_collar${b}`, dye: 'collar' as const }] : [])];
  },
  dress: v => { collar(v); if (v.act & WET && !v.red) for (const [m, s] of v.meshes) m.material = wet(s); },
  changed: (v, was) => { if (v.act & SHAKES && !(was.act & SHAKES)) { const s = S(v); s.shake = s.shakeO = 0; } },
  tick: v => { // Wolf.tick
    const s = S(v), R = Math.random; s.begO = s.beg; s.beg += ((v.act & BEGS ? 1 : 0) - s.beg) * .4; s.shakeO = s.shake; if (!(v.act & SHAKES)) { s.shake = s.shakeO = 0; return; }
    s.shake = Math.min(2, s.shake + .05); if (s.shake > .4) for (let n = Math.trunc(sin((s.shake - .4) * PI) * 7); n > 0; n--) sparks.drop?.(v.to.x + .5 + (R() - .5) * .6, v.to.y + 1.3, v.to.z + .5 + (R() - .5) * .6);
  },
  moves: v => { const { beg } = S(v); return !!(v.act & SHAKES) || beg > .01 && beg < .99; },
  pose: (v, p) => {
    const { P, pt, a, spd } = p, s = S(v), { collar, hp } = petCoat(v), k = v.baby ? .5 : 1, mad = v.act & ANGRY, tail = P.tail, shake = lerp(pt, s.shakeO, s.shake);
    const roll = (o: number) => { const q = Math.max(0, Math.min(1, (shake + o) / 1.8)); return sin(q * PI) * sin(q * PI * 11) * .15 * PI; }; // getBodyRollAngle
    tail.rotation.y = mad ? 0 : cos(a) * 1.4 * spd; tail.rotation.x = mad ? 1.5393804 : collar ? (.55 - (40 - hp) / 40 * .4) * PI : PI / 5;
    P.body.rotation.z = roll(-.16); (P.real_head ?? P.head).rotation.z = lerp(pt, s.begO, s.beg) * .15 * PI + roll(0); (P.real_tail ?? tail).rotation.z = roll(-.2); if (P.upper_body) P.upper_body.rotation.z = roll(-.08);
    if (!(v.act & SITS)) return quadruped(v, p);
    P.body.position.y += 4 * k; P.body.position.z -= 2 * k; P.body.rotation.x = PI / 4 - (v.baby ? 1 : 0); tail.position.y += 9 * k; tail.position.z -= 2 * k;
    for (const [side, d] of [['right', 1], ['left', -1]] as const) {
      const h = P[side + '_hind_leg'], f = P[side + '_front_leg']; h.position.y += 6.7 * k; h.position.z -= 5 * k; h.rotation.x = PI * 1.5; f.rotation.x = 5.811947; f.position.x += .01 * k * d; f.position.y += k;
    }
    if (P.upper_body) { P.upper_body.position.y += 2; P.upper_body.rotation.x = PI * .4; P.upper_body.rotation.y = 0; }
  },
};
