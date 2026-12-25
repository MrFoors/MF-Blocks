// Луч кристалла Края (EnderDragonRenderer.submitCrystalBeams): восьмигранная труба, от чёрной узкой у дракона до широкой у кристалла; рисунок бежит
import * as THREE from 'three';
import * as mc from '../../core/assets/mc.ts';

const N = 8, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], Z = new THREE.Vector3(0, 0, 1);
for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, x = Math.sin(a) * .75, y = Math.cos(a) * .75; pos.push(x * .2, y * .2, 0, x, y, 1); uv.push(i / N, 0, i / N, -1); col.push(0, 0, 0, 1, 1, 1); if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2); }
const tube = new THREE.BufferGeometry(); tube.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tube.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tube.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); tube.setIndex(idx);
export type Beam = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
export function beam(): Beam {
  const m = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaTest: .1 })); m.visible = false; m.frustumCulled = false;
  (mc.texture('entity/end_crystal/end_crystal_beam') as Promise<THREE.Texture>).then(t => { t = t.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; m.material.map = t; m.material.needsUpdate = true; }).catch(mc.noteErr); return m;
}
const q = new THREE.Quaternion();
/** from — узкий конец, to — широкий: от места моба (координаты сцены); holder — его поворот, луч от него не зависит */
export function aim(m: Beam, from: THREE.Vector3, to: THREE.Vector3, age: number, holder: THREE.Object3D) {
  const d = to.clone().sub(from), l = d.length(); m.visible = l > 0 && !!m.material.map; if (!m.visible) return; q.copy(holder.quaternion).invert();
  m.position.copy(from).applyQuaternion(q); m.quaternion.setFromUnitVectors(Z, d.divideScalar(l)).premultiply(q); m.scale.set(1, 1, l); m.material.map!.repeat.y = l / 32; m.material.map!.offset.y = age * .01 % 1;
}
/** высота кристалла: покачивается (EndCrystalRenderer.getY) */
export const bob = (t: number) => { const h = Math.sin(t * .2) / 2 + .5; return (h * h + h) * .4 - 1.4; };
