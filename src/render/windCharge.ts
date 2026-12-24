// Заряд ветра (WindChargeModel): ядро и вихрь вокруг крутятся в разные стороны, картинка бежит
import * as THREE from 'three';
import { blow, geo, load } from './mob/skins.ts';

export async function windObj() {
  const [{ json, skin }] = await load([{ m: 'wind_charge', t: 'projectiles/wind_charge', wind: true }]), m = new THREE.Group(), o = new THREE.Group(), born = performance.now(); m.add(o); o.scale.set(-1 / 16, -1 / 16, 1 / 16);
  const parts = json.children[0].children.map((c: any) => { const g = new THREE.Group(); g.add(new THREE.Mesh(geo(c.polys), skin[0])); o.add(g); return [c.name === 'wind' ? 1 : -1, g] as [number, THREE.Group]; });
  m.userData.play = () => { blow(); for (const [k, g] of parts) g.rotation.y = k * (performance.now() - born) / 50 * 16 * Math.PI / 180; };
  return m;
}
