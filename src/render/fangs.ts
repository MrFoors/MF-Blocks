// Клыки вызывателя (EvokerFangsModel): выскакивают из земли, смыкаются и уходят назад — секунда
import * as THREE from 'three';
import { geo, load } from './mob/skins.ts';
import { STAND, sparks } from './mob/view.ts';

/** play — кадр: тиков с появления */
export async function fangsObj(yaw: number) {
  const [{ json, skin }] = await load([{ m: 'evoker_fangs', t: 'illager/evoker_fangs' }]), P: Record<string, THREE.Group> = {};
  const walk = (p: any): THREE.Group => { const g = P[p.name ?? 'root'] = new THREE.Group(); g.position.set(p.x || 0, p.y || 0, p.z || 0); g.rotation.set(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX'); if (p.polys) g.add(new THREE.Mesh(geo(p.polys), skin[0])); for (const c of p.children ?? []) g.add(walk(c)); return g; };
  const m = new THREE.Group(), o = new THREE.Group(), y0 = (o.add(walk(json)), P.base.position.y); let bit = false; o.matrixAutoUpdate = false; o.matrix.copy(STAND); m.add(o); m.rotation.y = (90 - yaw) * Math.PI / 180;
  const play = (t: number) => {
    const p = t >= 20 ? 1 : t / 20, k = 1 - Math.min(p * 2, 1) ** 3, s = p > .9 ? Math.max((1 - p) / .1, 1e-4) : 1;
    P.upper_jaw.rotation.z = Math.PI - k * .35 * Math.PI; P.lower_jaw.rotation.z = Math.PI + k * .35 * Math.PI; P.base.position.y = y0 - (p + Math.sin(p * 2.7)) * 7.2; P.root.position.y = 24 - 20 * s; P.root.scale.setScalar(s);
    if (t >= 8 && !bit) { bit = true; const q = m.getWorldPosition(new THREE.Vector3()); sparks.bite?.(q.x + .5, q.y + .5, q.z + .5); }
  }; play(0); m.userData.play = play; return m;
}
