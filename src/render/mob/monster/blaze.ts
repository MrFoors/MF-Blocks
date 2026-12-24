// Ифрит (BlazeModel): вокруг головы летают три кольца стержней, дымит
import { sparks, type MobLook } from '../view.ts';

const { PI, cos, sin, random: R } = Math;
export const blaze: MobLook = {
  layers: () => [{ m: 'blaze', t: 'blaze/blaze', bright: true }], moves: () => true,
  tick: v => { // Blaze.aiStep на клиенте
    if (v.dead) return; const { x, y, z } = v.to; if (R() < 1 / 24) sparks.burn?.(x + .5, y + .5, z + .5); for (let i = 0; i < 2; i++) sparks.smoke?.(x + .5 + (R() - .5) * .6, y + .5 + R() * 1.8, z + .5 + (R() - .5) * .6);
  },
  pose: (_v, { P, age: t }) => {
    const ring = (from: number, a: number, r: number, y: (i: number) => number) => { for (let i = from; i < from + 4; i++, a++) P['part' + i]?.position.set(cos(a) * r, y(i), sin(a) * r); };
    ring(0, -t * PI * .1, 9, i => -2 + cos((i * 2 + t) * .25)); ring(4, PI / 4 + t * PI * .03, 7, i => 2 + cos((i * 2 + t) * .25)); ring(8, .47123894 - t * PI * .05, 5, i => 11 + cos((i * 1.5 + t) * .5));
  },
};
