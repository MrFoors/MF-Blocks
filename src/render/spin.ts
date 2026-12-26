// Вихрь вокруг игрока, пока его тянет трезубец (SpinAttackEffectLayer): две коробки, вторая вдвое больше, крутятся навстречу взгляду
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';

export const swirl = new THREE.Group(); swirl.visible = false; let made = false;
/** коробка w×h×d вокруг нуля с развёрткой игры (картинка tw×th, начало 0,0; y растёт вниз по картинке) */
export function cuboid(w: number, h: number, d: number, tw: number, th: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], side = (p: number[][], u0: number, v0: number, u1: number, v1: number) => { const b = pos.length / 3; [[u1, v0], [u0, v0], [u0, v1], [u1, v1]].forEach(([u, v], i) => { pos.push(...p[i]); uv.push(u / tw, 1 - v / th); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const x = w / 2, y = h / 2, z = d / 2;
  if (d) { side([[x, -y, z], [-x, -y, z], [-x, -y, -z], [x, -y, -z]], d, 0, d + w, d); side([[x, y, -z], [-x, y, -z], [-x, y, z], [x, y, z]], d + w, 0, d + 2 * w, d);
    side([[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]], 0, d, d, d + h); side([[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], d + w, d, 2 * d + w, d + h); side([[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], 2 * d + w, d, 2 * d + 2 * w, d + h); }
  side([[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], d, d, d + w, d + h);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** age — тиков с начала (с долями) */
export function spinAt(age: number) {
  swirl.visible = true;
  if (!made) { made = true; mc.texture('entity/trident/trident_riptide').then(map => { const m = new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide }), g = cuboid(16, 32, 16, 64, 64); for (let i = 0; i < 2; i++) { const o = new THREE.Mesh(g, m), k = .75 * (i + 1); o.scale.setScalar(k); o.position.y = (-3.2 + 9.6 * (i + 1)) * k; swirl.add(o); } }).catch(e => { made = false; mc.noteErr(e); }); }
  swirl.children.forEach((o, i) => { o.rotation.y = age * -(50 + i * 5) * Math.PI / 180; });
}
