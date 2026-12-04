import * as THREE from 'three';

// ─── МАССИВ ТЕКСТУР ──────────────────────────────────────────────────────
// Куски мира рисуются не «по материалу на каждую текстуру» (сотни команд видеокарте на кусок), а из массивов текстур:
// все текстуры одного размера — слои одной DataArrayTexture, слой — у каждой вершины. Повтор текстуры на склеенной полосе
// работает сам (у каждого слоя свой wrap), мип-карты — свои у слоя, без кровотечения соседей, как в атласе.
// Тон (трава, листва, вода, флаги) — цветом вершин. Итог: на кусок — по команде на класс прозрачности, а не на текстуру.
type Arr = { size: number, n: number, cap: number, data: Uint8Array, tex: THREE.DataArrayTexture, uni: { value: THREE.DataArrayTexture }, layers: Map<THREE.Texture, number> };
const arrs = new Map<number, Arr>();
function make(size: number, cap: number, data: Uint8Array) {
  const t = new THREE.DataArrayTexture(data as any, size, size, cap);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
// слой текстуры (пиксели — строки снизу вверх, как у texture() в mc.ts); новая — копируется в массив своего размера
export function layerOf(t: THREE.Texture): [Arr, number] {
  const img = (t as any).image as { data: Uint8Array, width: number, height: number }, size = img.width;
  let a = arrs.get(size);
  if (!a) { const cap = 64, data = new Uint8Array(size * size * 4 * cap); a = { size, n: 0, cap, data, tex: make(size, cap, data), uni: null, layers: new Map() }; a.uni = { value: a.tex }; arrs.set(size, a); }
  let l = a.layers.get(t); if (l !== undefined) return [a, l];
  if (a.n === a.cap) { // места нет — вдвое больше (раз за всю загрузку обычно 3–5 раз)
    const cap = a.cap * 2, data = new Uint8Array(size * size * 4 * cap); data.set(a.data);
    a.tex.dispose(); a.cap = cap; a.data = data; a.tex = make(size, cap, data); a.uni.value = a.tex;
  }
  l = a.n++; a.layers.set(t, l);
  const px = size * size * 4; a.data.set(img.data.subarray(0, px), l * px); a.tex.needsUpdate = true; // выгрузка — одна за кадр, сколько бы ни добавилось
  return [a, l];
}

// материалы: на массив × класс (непрозрачный / вырезанный / полупрозрачный × одна или две стороны) — как material() в mc.ts
const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); WHITE.needsUpdate = true; // карта-заглушка: чтобы шейдер считал uv
const patch = (uni: { value: THREE.DataArrayTexture }) => (s: any) => {
  s.uniforms.mapArr = uni;
  s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nattribute float layer; varying float vLayer;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLayer = layer;');
  s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', 'uniform highp sampler2DArray mapArr; varying float vLayer;')
    .replace('#include <map_fragment>', 'diffuseColor *= texture(mapArr, vec3(vMapUv, vLayer));');
};
const mats = new Map<string, THREE.Material>();
export function arrMat(a: Arr, src: THREE.MeshLambertMaterial) {
  const alpha = src.transparent ? 2 : src.alphaTest > 0 ? 1 : 0, two = src.side === THREE.DoubleSide, k = a.size + '|' + alpha + '|' + two;
  let m = mats.get(k) as THREE.MeshLambertMaterial;
  if (!m) {
    m = new THREE.MeshLambertMaterial({ map: WHITE, vertexColors: true, side: src.side, transparent: src.transparent, depthWrite: src.depthWrite, alphaTest: src.alphaTest,
      polygonOffset: src.polygonOffset, polygonOffsetFactor: src.polygonOffsetFactor, polygonOffsetUnits: src.polygonOffsetUnits });
    m.onBeforeCompile = patch(a.uni); m.customProgramCacheKey = () => 'texarr';
    m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: WHITE, alphaTest: src.alphaTest || 0 }); // тень вырезанных (листва) — по их пикселям
    m.userData.depth.onBeforeCompile = patch(a.uni); m.userData.depth.customProgramCacheKey = () => 'texarr-depth';
    mats.set(k, m);
  }
  return m;
}
