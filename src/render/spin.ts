// Вихрь вокруг игрока, пока его тянет трезубец (SpinAttackEffectLayer): две коробки, вторая вдвое больше, крутятся навстречу взгляду
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';

export const swirl = new THREE.Group(); swirl.visible = false; let made = false;
/** коробка 16×32×16 с развёрткой игры (картинка 64×64, начало 0,0) */
function shell() {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], side = (p: number[][], u0: number, v0: number, u1: number, v1: number) => { const b = pos.length / 3; [[u1, v0], [u0, v0], [u0, v1], [u1, v1]].forEach(([u, v], i) => { pos.push(...p[i]); uv.push(u / 64, 1 - v / 64); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const a = -8, b = 8, t = -16, d = 16;
  side([[b, t, b], [a, t, b], [a, t, a], [b, t, a]], 16, 0, 32, 16); side([[b, d, a], [a, d, a], [a, d, b], [b, d, b]], 32, 0, 48, 16);
  side([[a, t, a], [a, t, b], [a, d, b], [a, d, a]], 0, 16, 16, 48); side([[b, t, a], [a, t, a], [a, d, a], [b, d, a]], 16, 16, 32, 48);
  side([[b, t, b], [b, t, a], [b, d, a], [b, d, b]], 32, 16, 48, 48); side([[a, t, b], [b, t, b], [b, d, b], [a, d, b]], 48, 16, 64, 48);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** age — тиков с начала (с долями) */
export function spinAt(age: number) {
  swirl.visible = true;
  if (!made) { made = true; mc.texture('entity/trident/trident_riptide').then(map => { const m = new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide }), g = shell(); for (let i = 0; i < 2; i++) { const o = new THREE.Mesh(g, m), k = .75 * (i + 1); o.scale.setScalar(k); o.position.y = (-3.2 + 9.6 * (i + 1)) * k; swirl.add(o); } }).catch(e => { made = false; mc.noteErr(e); }); }
  swirl.children.forEach((o, i) => { o.rotation.y = age * -(50 + i * 5) * Math.PI / 180; });
}
