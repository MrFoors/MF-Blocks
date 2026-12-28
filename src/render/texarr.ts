import * as THREE from 'three';
import { noteErr } from '../core/assets/mc.ts';
import { litCheap, litPatch } from './lit.ts';
import { LUSH, thinDeco, thinTwig } from './thin.ts';

// ─── МАССИВ ТЕКСТУР ──────────────────────────────────────────────────────
// Куски мира рисуются не «по материалу на каждую текстуру» (сотни команд видеокарте на кусок), а из массивов текстур:
// все текстуры одного размера — слои одной DataArrayTexture, слой — у каждой вершины. Повтор текстуры на склеенной полосе
// работает сам (у каждого слоя свой wrap), мип-карты — свои у слоя, без кровотечения соседей, как в атласе.
// Тон (трава, листва, вода, флаги) — цветом вершин. Итог: на кусок — по команде на класс прозрачности, а не на текстуру.
type Arr = { size: number, n: number, cap: number, data: Uint8Array, tex: THREE.DataArrayTexture, uni: { value: THREE.DataArrayTexture }, layers: Map<THREE.Texture, number>, leaves: Map<THREE.Texture, number>, /** слои с анимацией */ live: Map<number, THREE.Texture>, todo: number[], anim: Map<number, { data: Uint8Array }[]>, /** картинки с анимацией — отдельным маленьким набором */ an: Arr | null };
const arrs = new Map<number, Arr>();
function make(size: number, cap: number, data: Uint8Array) {
  const t = new THREE.DataArrayTexture(data as any, size, size, cap);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = askew.k; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
// слой текстуры (пиксели — строки снизу вверх, как у texture() в mc.ts); новая — копируется в массив своего размера
/** прозрачные точки с цветом (у пака листвы — белые) подмешиваются в мип-карты: вдали по листве шли белёсые полоски. Красим их средним цветом картинки; чёрные, как у игры, не трогаем */
function unbleach(d: Uint8Array) {
  const c = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { n++; for (let k = 0; k < 3; k++) c[k] += d[i + k]; }
  if (n) for (let i = 0; i < d.length; i += 4) if (!d[i + 3] && d[i] + d[i + 1] + d[i + 2]) for (let k = 0; k < 3; k++) d[i + k] = c[k] / n;
}
const fresh = (size: number, cap: number): Arr => { const data = new Uint8Array(size * size * 4 * cap), tex = make(size, cap, data); return { size, n: 0, cap, data, tex, uni: { value: tex }, layers: new Map(), leaves: new Map(), live: new Map(), todo: [], anim: new Map(), an: null }; };
/** АНИМАЦИИ — ОТДЕЛЬНО. Вода, лава и огонь меняют картинку на ходу, а видеокарта в это время ещё рисует прошлый кадр из того же набора: на Mali запись нескольких килобайт в общий набор стоила 10–15 мс — похоже, он копируется целиком (Redmi, 4 картинки, 2026-12-27). Теперь пишем в набор из одних анимаций, он в сотню раз меньше.
 *  Номер слоя с ANIM и дальше — слой в нём */
const ANIM = 3584; const all = () => [...arrs.values()].flatMap(a => [a, a.an!]);
function arrOf(size: number) {
  let a = arrs.get(size); if (!a) { a = fresh(size, Math.max(8, Math.min(1024, (4 << 20) / (size * size * 4) | 0))); a.an = fresh(size, Math.max(4, Math.min(32, (1 << 20) / (size * size * 4) | 0))); arrs.set(size, a); } // с запасом: расширение — полная перезаливка
  return a;
}
/** картинка крупнее в k раз, точка в точку */
function enlarge(d: Uint8Array, w: number, k: number) { const W = w * k, s = new Uint32Array(d.buffer, d.byteOffset, w * w), o = new Uint32Array(W * W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) o[y * W + x] = s[(y / k | 0) * w + (x / k | 0)]; return new Uint8Array(o.buffer); }
const LAYERS = ANIM; // в вершине под номер слоя 12 бит, старшие 512 — анимации
function put(a: Arr, t: THREE.Texture): number { // новый слой с картинкой t
  if (a.an && t.userData.anim && a.an.n < 4096 - ANIM) { const l = ANIM + put(a.an, t); a.live.set(l, t); return l; }
  if (a.n === a.cap) { // места нет — вдвое больше (раз за всю загрузку обычно 3–5 раз)
    const cap = a.cap * 2, data = new Uint8Array(a.size * a.size * 4 * cap); data.set(a.data);
    a.tex.dispose(); a.cap = cap; a.data = data; a.tex = make(a.size, cap, data); a.uni.value = a.tex;
  }
  if (a.n === LAYERS) { noteErr('texture layers'); return 0; } const l = a.n++, px = a.size * a.size * 4, d = a.data.subarray(l * px, (l + 1) * px); const im = (t as any).image; d.set(im.width === a.size ? im.data.subarray(0, px) : enlarge(im.data, im.width, a.size / im.width)); if (t.userData.anim) a.live.set(l, t); if (t.userData.alpha === 1) unbleach(d); a.todo.push(l); // в видеокарту — в flushArr, только новые слои
  return l;
}
/** size — в массив крупнее самой картинки (в целое число раз): вода и стекло должны лежать в одной сетке, иначе их не рассортировать */
export function layerOf(t: THREE.Texture, size = 0): [Arr, number] {
  const w = (t as any).image.width, a = arrOf(size > w && Number.isInteger(Math.log2(size / w)) ? size : w); let l = a.layers.get(t); if (l === undefined) a.layers.set(t, l = put(a, t)); return [a, l];
}
/** листва сплошная: прорези закрашены тёмным оттенком самой листвы — глубина кроны */
export function leafLayer(t: THREE.Texture): [Arr, number] {
  const a = arrOf((t as any).image.width); let l = a.leaves.get(t); if (l !== undefined) return [a, l];
  a.leaves.set(t, l = put(a, t)); const px = a.size * a.size * 4, d = a.data.subarray(l * px, (l + 1) * px), c = [0, 0, 0]; let n = 0;
  for (let i = 0; i < px; i += 4) if (d[i + 3] > 127) { n++; for (let k = 0; k < 3; k++) c[k] += d[i + k]; }
  for (let i = 0; i < px; i += 4) { if (d[i + 3] <= 127) for (let k = 0; k < 3; k++) d[i + k] = n ? c[k] / n * .52 : 0; d[i + 3] = 255; }
  return [a, l];
}

// анимированная текстура сменила кадр (render/anim.ts): её слой со всеми мип-картами — в видеокарту перед кадром
export function animLayer(t: THREE.Texture, levels: { data: Uint8Array }[]) {
  const w = (t as any).image.width; for (const a0 of arrs.values()) { let l = a0.layers.get(t), a = a0; if (l === undefined) continue; if (l >= ANIM) { l -= ANIM; a = a0.an!; } let lv = levels;
    for (let k = 2; w * k <= a.size; k *= 2) lv = [{ data: enlarge(levels[0].data, w, k) }, ...lv];
    const px = a.size * a.size * 4; a.data.set(lv[0].data.subarray(0, px), l * px); a.anim.set(l, lv); }
}
/** анимированные картинки — отправить те же ещё раз: сколько стоит сама отправка (deep.ts); сколько их */
export function animAgain(r: THREE.WebGLRenderer) { let n = 0; for (const a0 of arrs.values()) for (const [t, l0] of a0.layers) if (live.has(t)) { const a = l0 >= ANIM ? a0.an! : a0, l = l0 % ANIM, lv: { data: Uint8Array }[] = [{ data: a.data.subarray(l * a.size * a.size * 4, (l + 1) * a.size * a.size * 4) }]; for (let s = a.size >> 1; s >= 1; s >>= 1) lv.push({ data: half(lv[lv.length - 1].data, s) }); a.anim.set(l, lv); n++; } flushArr(r); return n; }
/** картинка вдвое меньше — как generateMipmap у sRGB: среднее четырёх точек по яркости света, а не по числам */
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), srgb = (v: number) => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
function half(d: Uint8Array, s: number) { const o = new Uint8Array(s * s * 4), w = s * 2; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = (y * 2 * w + x * 2) * 4, j = i + w * 4, k = (y * s + x) * 4; for (let c = 0; c < 3; c++) o[k + c] = srgb((LIN[d[i + c]] + LIN[d[i + 4 + c]] + LIN[d[j + c]] + LIN[d[j + 4 + c]]) / 4); o[k + 3] = Math.round((d[i + 3] + d[i + 7] + d[j + 3] + d[j + 7]) / 4); } return o; }
// перед кадром: новые слои — только их (texSubImage3D), а не весь массив заново (раньше каждый новый блок в кадре
// перезаливал все текстуры и пересчитывал мип-карты — на телефоне это рывок). Массив ещё не в видеокарте — целиком
/** анимированные картинки, что сейчас на экране в кусках мира (cull.ts): остальные не пишем */ export const live = new Set<THREE.Texture>();
/** СГЛАЖИВАНИЕ ПОД УГЛОМ: до стольких чтений картинки на точку экрана — вдали земля чётче. В игре (textureFiltering) по умолчанию выключено; у нас было 8 всем, и на телефоне за это платила каждая точка дальней земли */
export const askew = { k: 8 };
export function flushArr(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext, { k } = askew;
  for (const a of all()) {
    if (a.tex.anisotropy !== k) { a.tex.anisotropy = k; const e = r.extensions.get('EXT_texture_filter_anisotropic'), p = (r.properties.get(a.tex) as any).__webglTexture; if (e && p) { r.state.bindTexture(gl.TEXTURE_2D_ARRAY, p); gl.texParameterf(gl.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(k, r.capabilities.getMaxAnisotropy())); } }
    if (!a.todo.length && !a.anim.size) continue;
    const p: any = r.properties.get(a.tex);
    if (!p.__webglTexture || a.tex.needsUpdate) { a.tex.needsUpdate = true; a.todo.length = 0; a.anim.clear(); continue; } // массив зальётся целиком — с текущими кадрами
    r.state.bindTexture(gl.TEXTURE_2D_ARRAY, p.__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const px = a.size * a.size * 4;
    if (a.todo.length) {
      // уменьшенные копии — только новым слоям и сами: generateMipmap пересчитывает весь массив, это до 1024 слоёв по 5 уровней ради одной картинки, и в пути по новой земле так было на каждый новый блок (10–16 мс кадра на компьютере, 2026-12-27)
      for (const l of a.todo) { let d = a.data.subarray(l * px, (l + 1) * px); for (let m = 0, s = a.size; s >= 1; m++, s >>= 1) { if (m) d = half(d, s); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, m, 0, 0, l, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); } }
      a.todo.length = 0;
    }
    // кадры анимации: слой и его мип-карты — только этот слой, без пересчёта всего массива
    for (const [l, lv] of a.anim) for (let m = 0, s = a.size; m < lv.length && s >= 1; m++, s >>= 1)
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, m, 0, 0, l, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, lv[m].data.subarray(0, s * s * 4));
    a.anim.clear();
  }
}
// материалы: на массив × класс (непрозрачный / вырезанный / полупрозрачный × одна или две стороны) — как material() в mc.ts
const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); WHITE.needsUpdate = true; // карта-заглушка: чтобы шейдер считал uv
const patch = (a: Arr) => (s: any) => {
  s.uniforms.mapArr = a.uni; s.uniforms.animArr = a.an!.uni;
  s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nattribute vec4 vp, vc, vn; attribute vec2 vt; varying float vLayer;')
    .replace('#include <uv_vertex>', 'vMapUv = vt / 2048.; float tile = floor(vp.w / 4096.); vLayer = vp.w - tile * 4096.;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vn.xyz / 127.;')
    .replace('#include <color_vertex>', 'vec3 cs = vc.rgb / 255.; vColor = cs * (cs * (cs * .305306 + .682171) + .012523);')
    .replace('#include <begin_vertex>', 'vec3 transformed = vp.xyz / 2048. - 8. + vec3(mod(vc.w, 4.) * 16., vn.w * 8., mod(floor(vc.w / 4.), 4.) * 16.) + vec3(mod(tile, 4.), 0., floor(tile / 4.)) * 64.;'); // вершина куска сжата — см. chunks.ts, G
  s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', 'uniform highp sampler2DArray mapArr, animArr; varying float vLayer;')
    .replace('#include <map_fragment>', `vec4 tc = vLayer > ${ANIM}. - .5 ? texture(animArr, vec3(vMapUv, vLayer - ${ANIM}.)) : texture(mapArr, vec3(vMapUv, vLayer));
#ifdef USE_ALPHATEST
  vec2 tp = vMapUv * vec2(textureSize(mapArr, 0).xy); // вдали мип-карты усредняют прозрачность — листва тает и мерцает; поднимаем её по уровню мипа
  tc.a *= 1. + .25 * max(0., .5 * log2(max(dot(dFdx(tp), dFdx(tp)), dot(dFdy(tp), dFdy(tp)))));
#endif
  diffuseColor *= tc;`);
};
/** Своя пышная листва: вдали и ребром к глазу (иначе листья вытягиваются в полоски) листики пропадают целыми точками картинки. Насколько — считаем в вершинах; свет — по грани блока, её номер в старших битах vc.w */
function thinLush(s: any) {
  s.vertexShader = 'varying float vThin;\n' + s.vertexShader.replace('vec3 objectNormal = vn.xyz / 127.;', 'float fd = floor(vc.w / 16.); vec3 objectNormal = vec3(fd < 2. ? 1. : 0., fd > 1. && fd < 4. ? 1. : 0., fd > 3. ? 1. : 0.) * (1. - 2. * mod(fd, 2.));')
    .replace('#include <project_vertex>', `{ vec3 to = cameraPosition - (modelMatrix * vec4(transformed, 1.)).xyz; float td = length(to); vThin = clamp((${LUSH}. - td) / 8., 0., 1.) * smoothstep(.15, .45, abs(dot(normalize(vn.xyz), to)) / td); }\n#include <project_vertex>`);
  s.fragmentShader = 'varying float vThin;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', `if (vThin < 1. && fract(52.9829189 * fract(dot(floor(fract(vMapUv) * vec2(textureSize(mapArr, 0).xy)), vec2(.06711056, .00583715)))) >= vThin) discard;
#include <alphatest_fragment>`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;'); // свет с обеих сторон одинаковый
}
/** лёд и цветное стекло видны только с лица (как в игре): изнанка уходит за экран целой гранью. Знак один у всех четырёх вершин — грань плоская */
const ONE = `#include <project_vertex>
if (mod(floor(vc.w / 16.), 2.) > .5 && dot(objectNormal, cameraPosition - (modelMatrix * vec4(transformed, 1.)).xyz) < 0.) gl_Position = vec4(2., 2., 2., 1.);`;
const mats = new Map<string, THREE.Material>();
export function arrMat(a: Arr, src: THREE.MeshLambertMaterial, kind: '' | 'twig' | 'lush' | 'deco' = '') { // twig — веточки, lush — своя пышная (lush.ts), deco — трава, цветы, факелы
  const alpha = src.transparent ? 2 : src.alphaTest > 0 ? 1 : 0, two = src.transparent || src.side === THREE.DoubleSide /* вода и лёд — одной сеткой: порядок полупрозрачного верен только внутри сетки, а между двумя его решала середина, и вода ложилась поверх льда (заметил пользователь 2026-12-26) */, k = a.size + '|' + alpha + '|' + two + '|' + kind;
  let m = mats.get(k) as THREE.MeshLambertMaterial;
  if (!m) {
    m = new THREE.MeshLambertMaterial({ map: WHITE, vertexColors: true, side: two ? THREE.DoubleSide : src.side, transparent: src.transparent, depthWrite: src.depthWrite, alphaTest: src.alphaTest,
      polygonOffset: src.polygonOffset, polygonOffsetFactor: src.polygonOffsetFactor, polygonOffsetUnits: src.polygonOffsetUnits });
    m.forceSinglePass = !!src.transparent; // полупрозрачное двустороннее — одним проходом: грани в общем порядке по удалённости (chunks.ts, sortTranslucent), как в игре
    m.onBeforeCompile = (s, r) => { patch(a)(s); if (src.transparent) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', ONE); if (kind === 'twig') thinTwig(s); if (kind === 'lush') thinLush(s); if (kind === 'deco') thinDeco(s); litPatch(s, r, kind !== 'deco'); if (!src.transparent) litCheap(s, r, kind === 'deco' || kind === 'lush', kind !== 'deco', two && kind !== 'lush'); }; m.customProgramCacheKey = () => 'texarr' + kind + alpha;
    m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: WHITE, alphaTest: src.alphaTest || 0 }); // тень вырезанных (листва) — по их пикселям
    m.userData.depth.onBeforeCompile = patch(a); m.userData.depth.customProgramCacheKey = () => 'texarr-depth';
    mats.set(k, m); m.userData.live = a.live; m.userData.twig = kind === 'lush' ? () => m : () => arrMat(a, src, 'twig');
  }
  return m;
}
