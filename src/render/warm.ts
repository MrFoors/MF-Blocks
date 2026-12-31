// Программы видеокарты для мобов и вещей — на экране загрузки. Раньше их собирала первая встреча: увидел слизня, паука, предмет с переливанием — и кадр стоял 165–211 мс (Redmi, 2026-12-31).
// Программа зависит только от вида материала, а не от картинки: хватает по одному образцу каждого. Появился новый вид — допиши сюда (кто собрал позже, видно по renderer.info.programs)
import * as THREE from 'three';
import { foiled } from './ents.ts';

let kept: THREE.Mesh[] | null = null;
/** образцы — в сцену на время сборки (chunks.ts, warmUp); сами остаются: с последним материалом three.js выбросил бы и программу */
export function samples(): THREE.Mesh[] {
  if (kept) return kept; const map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true; const plain = map.clone(); plain.colorSpace = THREE.NoColorSpace; plain.needsUpdate = true; const geo = new THREE.PlaneGeometry(0, 0), tinted = geo.clone(), L = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial({ map, ...o }), B = (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ map, ...o }), both = THREE.DoubleSide;
  const l: THREE.Material[] = [L({}), L({ alphaTest: .5 }), L({ alphaTest: .1, side: both }), L({ alphaTest: .5, side: both }), /* слизень, призраки */ L({ alphaTest: .1, side: both, transparent: true }), /* светящийся спрут */ L({ alphaTest: .1, side: both, emissiveMap: map }), /* тихоня */ L({ alphaTest: .1, side: both, emissiveMap: map, transparent: true }),
    /* пятна теней: картинка — без sRGB */ B({ map: plain, transparent: true, vertexColors: true }), /* огонь на мобе */ B({ alphaTest: .1, side: both }), /* глаза паука и эндермена */ B({ transparent: true, blending: THREE.AdditiveBlending }), /* шарик опыта */ B({ transparent: true, alphaTest: .1 }), foiled(map)];
  tinted.setAttribute('color', new THREE.BufferAttribute(new Float32Array(16), 4)); // цвет вершин с прозрачностью — другая программа
  return kept = l.map(m => Object.assign(new THREE.Mesh(m.vertexColors ? tinted : geo, m), { frustumCulled: false }));
}
