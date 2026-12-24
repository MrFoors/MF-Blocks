// Попугай (ParrotModel): летит, стоит, сидит, танцует у проигрывателя
import { lerp, sparks, state, type MobLook } from '../view.ts';

const SITS = 32, { PI, cos, sin } = Math, S = state(() => ({ flap: 0, flapO: 0, sp: 0, spO: 0, k: 1, party: false }));
export const parrot: MobLook = {
  layers: v => [{ m: 'parrot', t: 'parrot/parrot_' + (v.coat.split(':')[0] || 'red_blue') }],
  tick: v => { // calculateFlapping
    const s = S(v); s.flapO = s.flap; s.spO = s.sp; s.sp = Math.max(0, Math.min(1, s.sp + (v.ground ? -.3 : 1.2))); if (!v.ground && s.k < 1) s.k = 1; s.k *= .9; s.flap += s.k * 2;
    if (Math.floor(v.age) % 10 === 0) s.party = !!sparks.disco?.(v.to.x + .5, v.to.y + .5, v.to.z + .5);
  },
  moves: v => { const s = S(v); return !v.ground || s.sp > 0 || s.party; },
  pose: (v, { P, pt, a, spd, age }) => {
    const s = S(v), { head: H, body: B, tail: T, left_wing: L, right_wing: R, left_leg: l, right_leg: r } = P, f = (sin(lerp(pt, s.flapO, s.flap)) + 1) * lerp(pt, s.spO, s.sp);
    if (s.party) {
      const x = cos(age), y = sin(age); l.rotation.z = -PI / 9; r.rotation.z = PI / 9; H.rotation.set(0, 0, sin(age) * .4); for (const p of [H, B, L, R, T]) { p.position.x += x; p.position.y += y; } L.rotation.z = -.0873 - f; R.rotation.z = .0873 + f; return;
    }
    if (v.act & SITS) { for (const p of [H, T, B, L, R, l, r]) p.position.y += 1.9; T.rotation.x += PI / 6; L.rotation.z = -.0873; R.rotation.z = .0873; l.rotation.x++; r.rotation.x++; return; }
    if (v.ground) { l.rotation.x += cos(a) * 1.4 * spd; r.rotation.x -= cos(a) * 1.4 * spd; } else { l.rotation.x += PI * 2 / 9; r.rotation.x += PI * 2 / 9; }
    const bob = f * .3; for (const p of [H, T, B, L, R, l, r]) p.position.y += bob; T.rotation.x += cos(a) * .3 * spd; L.rotation.z = -.0873 - f; R.rotation.z = .0873 + f;
  },
};
