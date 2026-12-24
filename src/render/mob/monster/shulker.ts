// Шалкер (ShulkerModel): крышка поднимается и поворачивается, внутри голова; прицеплен к любой грани
import * as THREE from 'three';
import { STAND, T, lerp, state, type MobLook, type View } from '../view.ts';

const S = state(() => ({ peek: 0, was: 0 })), { PI, sin } = Math, H = PI / 2;
/** Direction.getRotation противоположной грани: вниз, вверх, север, юг, запад, восток */
const TURN = [[0, 0, 0], [PI, 0, 0], [H, 0, 0], [H, 0, PI], [H, 0, -H], [H, 0, H]].map(([x, y, z]) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'XYZ')));
const part = (v: View, i: number) => +(v.coat.split(':')[i] ?? 0);
const stick = (v: View) => { v.inner.matrix.makeRotationY(PI).multiply(T(0, .5, 0)).multiply(TURN[part(v, 1)]).multiply(T(0, -.5, 0)).multiply(STAND); v.inner.matrixWorldNeedsUpdate = true; };
/** насколько открыт сейчас */
export const lid = (v: View) => ({ face: part(v, 1), peek: S(v).peek });
export const shulker: MobLook = {
  layers: v => { const c = v.coat.split(':')[0]; return [{ m: 'shulker', t: 'shulker/shulker' + (c ? '_' + c : '') }]; }, built: stick, changed: stick, moves: v => { const s = S(v); return s.peek !== s.was || s.peek > .5; },
  tick: v => { const s = S(v), to = part(v, 2) / 100; s.was = s.peek; s.peek = s.peek > to ? Math.max(to, s.peek - .05) : Math.min(to, s.peek + .05); },
  pose: (v, { P, pt, age }) => {
    const s = S(v), k = lerp(pt, s.was, s.peek), a = (.5 + k) * PI, q = sin(a) - 1; P.lid.position.set(0, 16 + sin(a) * 8 + (a > PI ? sin(age * .1) * .7 : 0), 0); P.lid.rotation.y = k > .3 ? q ** 4 * PI * .125 : 0; P.head.rotation.y -= PI;
  },
};
