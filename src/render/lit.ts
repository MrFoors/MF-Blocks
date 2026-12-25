// Свет в шейдере (lightmap.fsh, LightmapRenderStateExtractor): одно место для всех освещаемых материалов — блоки, ступеньки, мобы, предметы, рука.
// Свет лежит объёмной картинкой (lightGrid.ts): небо, блоки и «открыта ли клетка». Точка читает её один раз — в полублоке перед собой, видеокарта
// усредняет четыре клетки. Глухие в среднее не входят (делим на долю открытых), а доля глухих затеняет угол — то же, что плавный свет игры.
// Солнце и тени — только в свете неба и только днём: у факела и ночью их нет.
import * as THREE from 'three';

const none = new THREE.Data3DTexture(new Uint8Array([255, 0, 255, 0]), 1, 1, 1); none.needsUpdate = true;
export const lit = {
  none,
  /** картинка света, её размер в клетках, середина окна и сколько от неё верно */
  litT: { value: none as THREE.Data3DTexture }, litSize: { value: new THREE.Vector3(1, 1, 1) }, litMid: { value: new THREE.Vector3() }, litHalf: { value: new THREE.Vector3() },
  /** 0 — как в редакторе, 1 — свет игры */ litOn: { value: 0 },
  /** рука: вся берёт свет в одной точке (w = 1) */ litAt: { value: new THREE.Vector4() },
  /** небо: цвет и сила */ litSky: { value: new THREE.Vector4(1, 1, 1, 1) }, /** сила солнца и теней, 0…1 */ litSun: { value: 1 },
  /** свет, который есть всегда; ночное зрение — сюда же */ litDim: { value: new THREE.Vector3(10 / 255, 10 / 255, 10 / 255) },
  /** «Тьма», тень босса, ползунок яркости */ litFx: { value: new THREE.Vector3(0, 0, .5) },
};
let main: THREE.WebGLRenderer | null = null;
/** чей движок рисует мир: значкам и кукле в инвентаре свет не нужен */
export const litFor = (r: THREE.WebGLRenderer) => { main = r; };
/** вписать свет в шейдер. Своя onBeforeCompile у материала — вызвать в ней; corners — затенять углы (кубы) */
export function litPatch(s: any, r: unknown, corners = false) {
  if (r !== main) return; const { none: _, ...u } = lit; Object.assign(s.uniforms, u);
  s.vertexShader = 'varying highp vec4 vLit; uniform vec4 litAt;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
{ vec4 lp = vec4(transformed, 1.); vec3 ln = objectNormal;
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
#endif
  ln = normalize(mat3(modelMatrix) * ln); vec3 n2 = ln * ln; vLit = vec4(mix((modelMatrix * lp).xyz + ln * .5, litAt.xyz, litAt.w), pow(n2.x * .6 + n2.y * (3. + ln.y) * .25 + n2.z * .8, 2.2)); }`);
  s.fragmentShader = 'varying highp vec4 vLit; uniform highp sampler3D litT; uniform highp vec3 litSize, litMid, litHalf; uniform vec4 litSky, litAt; uniform vec3 litDim, litFx; uniform float litOn, litSun;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `if (litOn > 0.) {
  vec4 lt = texture(litT, (vLit.xyz + .5) / litSize); highp vec3 lo = abs(vLit.xyz - litMid) - litHalf; if (max(lo.x, max(lo.y, lo.z)) > 0.) lt = vec4(1., 0., 1., 0.); // дальше окна — открытое небо
  vec2 lv = min(lt.rg / max(lt.b, .07), 1.); lv = lv / (4. - 3. * lv) * vec2(litSky.w, 1.4); float lm = min(lt.g / max(lt.b, .07), 1.) * 2. - 1.;
  vec3 ls = litSky.rgb * lv.x, lb = mix(vec3(1., .847, .549), vec3(1.), .9 * lm * lm) * lv.y, lc = litDim + ls + lb; float lk = litSun * ls.g / max(lc.g, 1e-3);
  lc = clamp(mix(lc, lc * vec3(.7, .6, .6), litFx.y) - litFx.x, 0., 1.); float lx = max(lc.r, max(lc.g, lc.b)), li = 1. - lx; li *= li; lc *= mix(1., (1. - li * li) / max(lx, 1e-3), litFx.z);
  ${corners ? 'lc *= .2 + .8 * lt.b;' : ''}
  vec3 le = totalEmissiveRadiance; outgoingLight = mix(outgoingLight, mix(diffuseColor.rgb * vLit.w, outgoingLight - le, lk) * lc * lc * (.8 + .2 * lc) + le, litOn); }
#include <opaque_fragment>`);
}
// обычные материалы берут свет сами; у кого своя onBeforeCompile (массив текстур, таблички, переливание, тающий дракон) — зовут litPatch
THREE.MeshLambertMaterial.prototype.onBeforeCompile = function (s: any, r: any) { litPatch(s, r); };
THREE.MeshLambertMaterial.prototype.customProgramCacheKey = () => 'lit';
