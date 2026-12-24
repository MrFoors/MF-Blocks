// Пуля шалкера (ShulkerBulletRenderer): кувыркается, вокруг — полупрозрачная оболочка в полтора раза больше, за ней искры
import * as THREE from 'three';
import { geo, load } from './mob/skins.ts';
import { sparks } from './mob/view.ts';

export async function bulletObj() {
  const [{ json, skin }] = await load([{ m: 'shulker_bullet', t: 'shulker/spark' }]), g = geo(json.children[0].polys), map = (skin[0] as THREE.MeshLambertMaterial).map, m = new THREE.Group(), o = new THREE.Group(); m.add(o); o.position.y = .15; o.scale.set(-.5, -.5, .5); o.rotation.order = 'YXZ';
  const add = (op: number, k: number) => { const q = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, alphaTest: op < 1 ? 0 : .1, transparent: op < 1, opacity: op, depthWrite: op === 1, side: THREE.DoubleSide })); q.scale.setScalar(k / 16); o.add(q); }; add(1, 1); add(.15, 1.5);
  const born = performance.now(); let n = -1;
  m.userData.play = () => { const t = (performance.now() - born) / 50, D = Math.PI / 180; o.rotation.set(Math.cos(t * .1) * 180 * D, Math.sin(t * .1) * 180 * D, Math.sin(t * .15) * 360 * D); if (Math.floor(t) > n) { n = Math.floor(t); const q = m.getWorldPosition(new THREE.Vector3()); sparks.rod?.(q.x + .5, q.y + .65, q.z + .5); } };
  return m;
}
