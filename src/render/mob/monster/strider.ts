// Страйдер (AdultStriderModel, BabyStriderModel, StriderRenderer): переваливается на ходу, шевелит щетиной; без лавы синеет и дрожит; седло
import { wrap, type MobLook } from '../view.ts';
import { horseCoat } from '../animal/horse.ts';

const COLD = 64, RIDDEN = 256, { cos, sin, PI, min } = Math, D = PI / 180;
export const strider: MobLook = {
  shakes: true, ahead: [{ m: 'strider_saddle', t: 'equipment/strider_saddle/saddle', lift: 1 }], moves: () => true,
  layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'strider' + b, t: `strider/strider${v.act & COLD ? '_cold' : ''}${b}` }, ...(!v.baby && horseCoat(v).saddle ? [{ m: 'strider_saddle', t: 'equipment/strider_saddle/saddle', lift: 1 }] : [])]; },
  pose: (v, { P, pos, spd: s0, age }) => {
    const spd = min(.25, s0), { body: B, left_leg: l, right_leg: r } = P, q = pos * 1.5, turn = [wrap(v.head - v.yaw), v.pitch], k = v.baby ? .5 : 1;
    if (v.act & RIDDEN) B.rotation.x = B.rotation.y = 0; else { B.rotation.x = turn[1] * D; B.rotation.y = turn[0] * D; }
    B.rotation.z = .1 * sin(q) * 4 * spd; l.rotation.x = sin(q * .5) * 2 * spd; r.rotation.x = -l.rotation.x; l.rotation.z = PI / 18 * cos(q * .5) * spd; r.rotation.z = PI / 18 * cos(q * .5 + PI) * spd;
    B.position.y = (v.baby ? 17.25 : 2) - 2 * k * cos(q) * 2 * spd; l.position.y = (v.baby ? 20 : 8) + 2 * sin(q * .5 + PI) * 2 * spd; r.position.y = (v.baby ? 20 : 8) + 2 * sin(q * .5) * 2 * spd;
    const flow = cos(q + PI) * spd, sway = [flow * .6 + .1 * sin(age * .4), flow * 1.2 + .1 * sin(age * .2), flow * 1.3 - .05 * sin(age * .4)];
    if (v.baby) ['bristle2', 'bristle1', 'bristle0'].forEach((n, i) => { P[n].rotation.x = sway[i]; });
    else for (const [side, sg] of [['right', -1], ['left', 1]] as const) ['top', 'middle', 'bottom'].forEach((n, i) => { P[`${side}_${n}_bristle`].rotation.z = sg * [.87266463, 1.134464, 1.2217305][i] + sway[i]; });
  },
};
