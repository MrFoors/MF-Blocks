// Подушка (CushionRenderer): картинка — по цвету
import * as THREE from 'three';
import { T, type MobLook } from '../view.ts';

const FLAT = new THREE.Matrix4().makeRotationX(Math.PI).multiply(T(0, -.25, 0)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16));
export const cushion: MobLook = { layers: v => [{ m: 'cushion', t: `cushion/${v.coat}_cushion` }], pose: v => { v.inner.matrix.copy(FLAT); v.inner.matrixWorldNeedsUpdate = true; } };
