// Трава, цветы и веточки листвы вдали не выключаются разом, а растворяются: у каждого растения своё расстояние (от NEAR до FAR — по месту в мире),
// последние FADE блоков до него оно тает точками. В игре растения видны до края мира, у Sodium — тоже: своё, ради телефона.
// Кого уже не видно, тех видеокарте не отправляем: в клетке растения лежат от самых стойких, берём начало (cull.ts, thin)
import * as THREE from 'three';
import { litPatch } from './lit.ts';

export const NEAR = 48, FAR = 112, FADE = 8, TWIG = 32;
/** 0…1: насколько растение стойкое. По столбцу: у высокой травы обе половины исчезают вместе. То же считает шейдер */
export function hardy(x: number, z: number) { let u = Math.imul(x, 73856093) ^ Math.imul(z, 83492791); u ^= u >>> 13; u = Math.imul(u, 1274126177); return ((u ^ u >>> 16) & 0xffff) / 65536; }
/** что прореживать понемногу: растения. Факелы, рельсы, провод, таблички — все вместе, у самого FAR: по ним видно постройку и механизм */
export const WEED = /(^|:|_)(grass|fern|tulip|daisy|dandelion|poppy|orchid|allium|bluet|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|peony|pitcher_plant|eyeblossom|bush|pink_petals|wildflowers|leaf_litter|sprouts|roots|seagrass|kelp|kelp_plant|mushroom|fungus)$/;
/** 0 — растворять, 1 — видно всё (настройка «Трава и цветы: показывать», снимок постройки) */
export const thinAll = { value: 0 };
const NOISE = `
if (vThin < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= vThin) discard;
#include <alphatest_fragment>`;
const patch = (s: any, at: string) => { s.uniforms.thinAll = thinAll;
  s.vertexShader = 'uniform float thinAll; varying float vThin;\n' + s.vertexShader.replace('#include <project_vertex>', at + '\n#include <project_vertex>'); // не begin_vertex: у кусков его уже заменила распаковка (texarr.ts)
  s.fragmentShader = 'varying float vThin;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', NOISE); };
const mats = [new WeakMap<THREE.Material, THREE.Material>(), new WeakMap<THREE.Material, THREE.Material>()];
/** тот же материал, но растворяется вдали: для копий модели (трава, цветы, факелы) */
export function thinMat(m: THREE.Material, weed: boolean) {
  const own = mats[weed ? 1 : 0]; let q = own.get(m); if (q) return q; own.set(m, q = m.clone()); q.userData = m.userData;
  q.onBeforeCompile = (s: any, r: any) => { patch(s, `#ifdef USE_INSTANCING
{ highp vec3 tp = instanceMatrix[3].xyz; uvec2 tc = uvec2(ivec2(floor(tp.xz + .5))); uint tu = tc.x * 73856093u ^ tc.y * 83492791u; tu ^= tu >> 13; tu *= 1274126177u; tu = (tu ^ tu >> 16) & 65535u;
  vThin = max(thinAll, clamp((mix(${weed ? NEAR : FAR}., ${FAR}., float(tu) / 65536.) - distance(tp, cameraPosition)) / ${FADE}., 0., 1.)); if (vThin <= 0.) transformed = vec3(0.); }
#else
  vThin = 1.;
#endif`); litPatch(s, r); }; q.customProgramCacheKey = () => weed ? 'thin' : 'thin-firm'; return q;
}
/** листва вдали: прорези от LEAF − 16 до LEAF блоков закрываются точками, дальше — сплошная картинка: без вырезов видеокарта не считает то, что за ней (в игре так — «быстрая» графика) */
export const LEAF = 48;
/** 0 — прорези везде (снимок постройки) */ export const leafShut = { value: 1 };
export function thinLeaf(s: any) { s.uniforms.leafShut = leafShut;
  s.vertexShader = 'uniform float leafShut; varying float vShut;\n' + s.vertexShader.replace('#include <project_vertex>', `vShut = leafShut * clamp((distance((modelMatrix * vec4(transformed, 1.)).xyz, cameraPosition) - ${LEAF - 16}.) / 16., 0., 1.);\n#include <project_vertex>`);
  s.fragmentShader = 'varying float vShut;\n' + s.fragmentShader.replace('vec4 tc = texture(mapArr, vec3(vMapUv, vLayer));', `vec4 tc; vec2 gx = dFdx(vMapUv), gy = dFdy(vMapUv);
  if (vShut > 0. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) < vShut) tc = textureGrad(mapArr, vec3(vMapUv, vLayer + 1.), gx, gy);
  else tc = textureGrad(mapArr, vec3(vMapUv, vLayer), gx, gy);`); }
/** сплошная листва: соседний слой, где прорези закрашены (texarr.ts, leafLayer). alphaTest у материала остаётся — по нему вырезает тень, — а здесь его нет */
export function solidLeaf(s: any) { s.fragmentShader = s.fragmentShader.replace('vec3(vMapUv, vLayer)', 'vec3(vMapUv, vLayer + 1.)').replace('#include <alphatest_fragment>', ''); }
/** веточки листвы (массив текстур): тают все вместе, полосой перед TWIG */
export const thinTwig = (s: any) => patch(s, `vThin = clamp((${TWIG}. - distance((modelMatrix * vec4(transformed, 1.)).xyz, cameraPosition)) / 12., 0., 1.);`);
