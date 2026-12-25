// Череп иссушителя в полёте (WitherSkullRenderer): смотрит, куда летит, светится, за ним дым; синий — «неуязвимая» картинка
import * as THREE from 'three';
import { geo, load } from './mob/skins.ts';

export async function skullObj(blue: boolean) {
  const [{ json, skin }] = await load([{ m: 'wither_skull', t: blue ? 'wither/wither_invulnerable' : 'wither/wither' }]), m = new THREE.Group(), o = new THREE.Mesh(geo(json.children[0].polys), new THREE.MeshBasicMaterial({ map: (skin[0] as THREE.MeshLambertMaterial).map, alphaTest: .1, side: THREE.DoubleSide }));
  o.scale.set(-1 / 16, -1 / 16, 1 / 16); o.rotation.y = Math.PI / 2; m.add(o); return m; // стрела смотрит вдоль x, череп — вдоль z
}
