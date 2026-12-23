// Муумка: на спине два гриба, на голове один (MushroomCowMushroomLayer)
import * as THREE from 'three';
import * as mc from '../../../core/assets/mc.ts';
import { wake } from '../../scene.ts';
import { T, attach, type MobLook, type View } from '../view.ts';
import { quadruped } from '../pose.ts';

const RY = (a: number) => new THREE.Matrix4().makeRotationY(a * Math.PI / 180);
/** гриб: две плоскости накрест (модель cross) */
let cross: THREE.BufferGeometry | null = null;
export function crossed() {
  if (cross) return cross; cross = new THREE.BufferGeometry(); const p: number[] = [], u: number[] = [], n: number[] = [];
  for (const [a, b, c, d] of [[.05, .05, .95, .95], [.05, .95, .95, .05]]) { p.push(a, 0, b, c, 0, d, c, 1, d, a, 1, b); u.push(0, 0, 1, 0, 1, 1, 0, 1); for (let i = 0; i < 4; i++) n.push(0, 1, 0); }
  cross.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); cross.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); cross.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); cross.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); return cross;
}
function mushrooms(v: View) {
  if (v.baby) return; const at = v.parts;
  (mc.texture(`block/${v.coat || 'red'}_mushroom`) as Promise<THREE.Texture>).then(map => {
    if (v.parts !== at) return; const mat = new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide }), end = [new THREE.Matrix4().makeScale(-1, -1, 1), T(-.5, -.5, -.5)];
    const put = (to: THREE.Object3D, ...m: THREE.Matrix4[]) => attach(to, new THREE.Mesh(crossed(), mat), ...m, ...end);
    put(v.inner, T(.2, -.35, .5), RY(-48)); put(v.inner, T(.2, -.35, .5), RY(42), T(.1, 0, -.6), RY(-48)); put(at.head, T(0, -.7, -.2), RY(-78)); wake();
  }).catch(mc.noteErr);
}
export const mooshroom: MobLook = { layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'mooshroom' + b, t: `cow/mooshroom_${v.coat || 'red'}${b}` }]; }, built: mushrooms, pose: quadruped };
