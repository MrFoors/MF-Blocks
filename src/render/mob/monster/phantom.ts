// Фантом (PhantomRenderer, PhantomModel): машет крыльями, наклоняется по полёту, глаза светятся
import * as THREE from 'three';
import { STAND, T, lerp, sparks, state, type MobLook } from '../view.ts';

const D = Math.PI / 180, FLAP = 7.448451 * D, { cos, sin } = Math, S = state(() => ({ /** у каждого — свой взмах */ off: Math.floor(Math.random() * 100) }));
export const phantom: MobLook = {
  layers: () => [{ m: 'phantom', t: 'phantom/phantom' }, { m: 'phantom', t: 'phantom/phantom_eyes', glow: true }], moves: () => true,
  tick: v => { // Phantom.tick на клиенте
    if (v.dead) return; const { x, y, z } = v.to, t = v.age + S(v).off, a = cos(t * FLAP + Math.PI); if (a > 0 && cos((t + 1) * FLAP + Math.PI) <= 0) sparks.flap?.(x + .5, y + .5, z + .5);
    const w = .9 * 1.48, c = cos(v.yaw * D) * w, s = sin(v.yaw * D) * w, h = (.3 + a * .45) * 1.25; for (const k of [1, -1]) sparks.spore?.(x + .5 + c * k, y + .5 + h, z + .5 + s * k);
  },
  pose: (v, { P, pt, age }) => {
    const f = (age + S(v).off) * FLAP, a = cos(f) * 16 * D, t = -(5 + cos(f * 2) * 5) * D; P.left_wing_base.rotation.z = P.left_wing_tip.rotation.z = a; P.right_wing_base.rotation.z = P.right_wing_tip.rotation.z = -a; P.tail_base.rotation.x = P.tail_tip.rotation.x = t;
    v.inner.matrix.makeRotationX(lerp(pt, v.pitchO, v.pitch) * D).multiply(T(0, -1.3125, .1875)).multiply(STAND); v.inner.matrixWorldNeedsUpdate = true;
  },
};
