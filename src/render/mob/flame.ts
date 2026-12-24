// Огонь на горящем мобе (FlameFeatureRenderer): плоскости друг над другом лицом к камере, кадры fire_0 и fire_1 по очереди
import * as THREE from 'three';
import * as mc from '../../core/assets/mc.ts';
import { bodyOf } from '../../core/entity/kinds.ts';
import { wake } from '../scene.ts';
import type { View } from './view.ts';

let fires: Promise<THREE.MeshBasicMaterial[]> | null = null, mats: THREE.MeshBasicMaterial[] = [];
async function frames(n: string) {
  const b = await createImageBitmap(await (await mc.cfetch(mc.texUrl('block/' + n))).blob()), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d')!; x.drawImage(b, 0, 0);
  const t = new THREE.DataTexture(new Uint8Array(x.getImageData(0, 0, b.width, b.height).data), b.width, b.height); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.wrapT = THREE.RepeatWrapping; t.repeat.y = b.width / b.height; t.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: t, alphaTest: .1, side: THREE.DoubleSide });
}
/** следующий кадр огня */
export function flicker(now: number) { for (const m of mats) m.map!.offset.y = Math.floor(now / 50) % Math.round(1 / m.map!.repeat.y) * m.map!.repeat.y; }
export function burn(v: View, on: boolean) { if (!on) { if (v.flame) { v.obj.remove(v.flame); v.flame = null; } } else if (!v.flame) { const m = bodyOf(v.type, v.baby); v.obj.add(v.flame = flame(m.w, m.h)); } }
/** огонь на сущности такой ширины и высоты: поворачивать к камере — тому, кто позвал */
export function flame(wide: number, tall: number) {
  const g = new THREE.Group();
  (fires ??= Promise.all(['fire_0', 'fire_1'].map(frames)).then(m => mats = m)).then(mats => {
    const s = wide * 1.4; let h = tall / s, r = .5, y = 0, z = .3 - Math.trunc(h) * .02; g.scale.setScalar(s);
    for (let i = 0; h > 0; i++, h -= .45, y += .45, r *= .9, z -= .03) {
      const [a, b] = (i >> 1) % 2 === 0 ? [1, 0] : [0, 1], q = new THREE.BufferGeometry(); // вершины как в игре: (−r, низ), (r, низ), (r, верх), (−r, верх)
      q.setAttribute('position', new THREE.Float32BufferAttribute([-r, y, z, r, y, z, r, y + 1.4, z, -r, y + 1.4, z], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([a, .99, b, .99, b, .01, a, .01], 2)); q.setIndex([0, 1, 2, 0, 2, 3]); g.add(new THREE.Mesh(q, mats[i % 2]));
    }
    wake();
  }).catch(mc.noteErr); return g;
}
