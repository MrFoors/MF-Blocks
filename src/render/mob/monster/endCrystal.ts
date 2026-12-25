// Кристалл Края (EndCrystalModel, EndCrystalRenderer): две стеклянные рамки и куб крутятся и покачиваются; у кристаллов возрождения — луч
import * as THREE from 'three';
import { T, state, type MobLook, type View } from '../view.ts';
import { aim, beam, bob, type Beam } from '../beam.ts';

const AX = new THREE.Vector3(1, 0, 1).normalize(), TILT = new THREE.Quaternion().setFromAxisAngle(AX, Math.PI / 3), UP = new THREE.Vector3(0, 1, 0), spin = new THREE.Quaternion();
const BASE = new THREE.Matrix4().makeScale(2, 2, 2).multiply(T(0, -.5, 0)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16)), S = state(() => ({ ray: null as Beam | null }));
const target = (v: View) => { const [at] = v.coat.split(':'); return at ? at.split(',').map(Number) : null; };
export const end_crystal: MobLook = {
  layers: () => [{ m: 'end_crystal', t: 'end_crystal/end_crystal', bright: true }], moves: () => true,
  frame: (v, pt) => {
    v.obj.rotation.set(0, 0, 0); const t = target(v), s = S(v); if (!t) { if (s.ray) s.ray.visible = false; return; } if (!s.ray) v.obj.add(s.ray = beam()); const age = v.age + pt;
    aim(s.ray, new THREE.Vector3(t[0], t[1], t[2]).sub(v.obj.position).add(new THREE.Vector3(0, 2, 0)), new THREE.Vector3(0, 2 + bob(age), 0), age, v.obj); // центр клетки в сцене — её целые координаты
  },
  pose: (v, { P, age }) => {
    if (!P.outer_glass) return; P.base.visible = v.coat.split(':')[1] !== '0'; spin.setFromAxisAngle(UP, age * 3 * Math.PI / 180);
    P.outer_glass.position.y += bob(age) * 8; P.outer_glass.quaternion.copy(spin).multiply(TILT); P.inner_glass.quaternion.copy(TILT).multiply(spin); P.cube.quaternion.copy(TILT).multiply(spin);
    v.inner.matrix.copy(BASE); v.inner.matrixWorldNeedsUpdate = true;
  },
};
