// Свет в шейдере: одно место для всех освещаемых материалов — блоки, ступеньки, мобы, предметы, рука.
// Свет лежит объёмной картинкой (lightGrid.ts): небо, блоки и «открыта ли клетка». Точка читает её один раз — в полублоке перед собой, видеокарта
// усредняет четыре клетки. Глухие в среднее не входят (делим на долю открытых), а доля глухих и прочих полных кубов (листва, лёд) затеняет угол — то же, что плавный свет игры (BlockModelLighter).
// Солнце и тени — только в свете неба и только днём: у факела и ночью их нет.
import * as THREE from 'three';
import { lightmap, type Glow } from '../core/world/lightmap.ts';

const none = new THREE.Data3DTexture(new Uint8Array([255, 0, 255, 255]), 1, 1, 1); none.needsUpdate = true;
/** сколько подвижных источников разом (glow.ts) */ export const SOURCES = 8;
export const lit = {
  none,
  /** картинка света, её размер в клетках, середина окна и сколько от неё верно */
  litT: { value: none as THREE.Data3DTexture }, litSize: { value: new THREE.Vector3(1, 1, 1) }, litMid: { value: new THREE.Vector3() }, litHalf: { value: new THREE.Vector3() },
  /** 0 — как в редакторе, 1 — свет игры */ litOn: { value: 0 },
  /** за окном: столбцы мира 512×512 по кругу — где кончается глухое (r + 256·g от дна) и сколько воды или листвы над ним (b); litMin — дно мира */ litCol: { value: null as unknown as THREE.DataTexture }, litMin: { value: 0 }, litFade: { value: null as unknown as THREE.DataTexture },
  /** купол неба: цвет вверху и где он кончается (sky.ts) — вдали мир тает в то небо, что за ним, а не в белёсую дымку на синем */ litSky: { value: new THREE.Vector3() }, litEnd: { value: 256 },
  /** рука: вся берёт свет в одной точке (w = 1) */ litAt: { value: new THREE.Vector4() },
  /** подвижные источники: место и сила 0…1; сколько их */ litSrc: { value: Array.from({ length: SOURCES }, () => new THREE.Vector4()) }, litN: { value: 0 },
  /** таблица цветов: по горизонтали свет блоков, по вертикали — неба */ litMap: { value: null as unknown as THREE.DataTexture },
};
/** из чего сложен цвет света: меняйте здесь — таблица перекрасится сама */
export const mood: Glow = { sky: [1, 1, 1], k: 1, sun: 1, dim: 10 / 255, dark: 0, boss: 0, bright: .5 };
const map = new Uint8Array(1024), colors = lit.litMap.value = new THREE.DataTexture(map, 16, 16); colors.minFilter = colors.magFilter = THREE.LinearFilter; let was = '';
/** новый кусок бесконечного мира проступает из дымки, а не выскакивает: участки 16×16 — волной от игрока, каждый за 0,75 с мягкой кривой (как мод Chunks Fade In; просил пользователь 2026-12-25): по точке на кусок, 8×8 по кругу */
const fade = new Uint8Array(256).fill(255), fades = lit.litFade.value = new THREE.DataTexture(fade, 8, 8), born = new Map<number, number>(); fades.needsUpdate = true;
export function appear(x: number, z: number) { const i = (z & 7) * 8 + (x & 7); born.set(i, performance.now()); fade[i * 4] = 0; fades.needsUpdate = true; }
function fading() { if (!born.size) return; const now = performance.now(); for (const [i, t] of born) { const k = Math.min(1, (now - t) / 1800); fade[i * 4] = Math.round(k * 255); if (k === 1) born.delete(i); } fades.needsUpdate = true; }
/** что успеть в картинку света до этого же кадра (lightGrid.ts) */ export const early: (() => void)[] = [];
/** перед кадром: свет стал другим — перекрасить таблицу */
export function paintLight() { for (const f of early) f(); fading(); const k = [...mood.sky, mood.k, mood.sun, mood.dim, mood.dark, mood.boss, mood.bright].map(v => Math.round(v * 500)).join(); if (k === was) return; was = k; lightmap(mood, map); colors.needsUpdate = true; }
/** свет таблицей для того, что красит процессор (частицы): небо и блоки 0…15 → множитель цвета в линейном */
export function litColor(sky: number, blk: number, out: number[]) { const o = (Math.round(Math.min(15, sky)) * 16 + Math.round(Math.min(15, blk))) * 4; for (let i = 0; i < 3; i++) { const v = map[o + i] / 255; out[i] = 1 + (v * v * (.8 + .2 * v) - 1) * lit.litOn.value; } return out; }
let main: THREE.WebGLRenderer | null = null;
/** чей движок рисует мир: значкам и кукле в инвентаре свет не нужен */
export const litFor = (r: THREE.WebGLRenderer) => { main = r; };
const UNI = `uniform highp vec4 litSrc[${SOURCES}]; uniform int litN; uniform highp sampler3D litT; uniform highp vec3 litSize, litMid, litHalf; uniform sampler2D litMap; uniform highp sampler2D litCol; uniform float litOn, litMin; uniform sampler2D litFade; uniform vec3 litSky; uniform float litEnd;\n`;
/** свет в точке vLit: lc — цвет таблицы, lk — он же в линейном */
const LIGHT = (corners: boolean) => `
  vec4 lt = texture(litT, (vLit.xyz + .5) / litSize); highp vec3 lo = abs(vLit.xyz - litMid) - litHalf; float lf = max(lo.x, max(lo.y, lo.z));
  if (lf > -12.) { ivec3 lq = ivec3(floor(vLit.xyz + .5)); vec4 lh = floor(texelFetch(litCol, lq.xz & 511, 0) * 255. + .5); float lt0 = lh.r + lh.g * 256. + litMin, ld = max(0., lt0 + lh.b - float(lq.y));
    lt = mix(lt, vec4(clamp(1. - ld / 15., 0., 1.), 0., 1., 1.), smoothstep(-12., 0., lf)); } // (округляем: 111 читается как 111,00001; вода над дном считается и под уступом) дальше окна — по высоте столбца: в глубине воды и под землёй темнеет так же, а не «открытое небо»
  vec2 lv = min(lt.gr / max(lt.b, .07), 1.);
  for (int i = 0; i < litN; i++) { highp vec3 ld = litSrc[i].xyz - vLit.xyz; lv.x = max(lv.x, litSrc[i].w - (length(ld) + 2. * max(0., -dot(ld, vLitN))) / 15.); } // каждый блок пути — на 1 слабее, как свет блоков; за угол свет идёт в обход — втрое слабее
  vec4 lc = texture2D(litMap, lv * .9375 + .03125); vec3 lk = lc.rgb${corners ? ' * (.2 + .8 * lt.a)' : ''}; lk *= lk * (.8 + .2 * lk); // цвет таблицы — для экрана, а считает three.js в линейном`;
/** дымка в точке vLit: цвет неба за ней и сколько её; новый кусок проступает из неё же */
const HAZE = `
  vec4 haze = vec4(fogColor, smoothstep(fogNear, fogFar, vFogDepth));
  if (litOn > 0. && vLitH < .5) { highp vec3 fd = vLit.xyz - cameraPosition; float fr = 16. / max(fd.y / length(fd.xz), 1e-4); if (fr <= 512.) haze.rgb = mix(litSky, fogColor, min((16. + fr * .969) / litEnd, 1.));
    highp vec2 fp = floor(vLit.xz + .5); float ft = texelFetch(litFade, (ivec2(fp) >> 6) & 7, 0).r;
    if (ft < 1.) { float far = distance(floor(fp / 16.) * 16. + 8., cameraPosition.xz) - distance(floor(fp / 64.) * 64. + 32., cameraPosition.xz); // −34…34: ближний участок — первым
      float fk = clamp((ft * 1.8 - clamp(far / 68. + .5, 0., 1.) * 1.05) / .75, 0., 1.); haze.a = 1. - (1. - haze.a) * fk * fk * fk * (fk * (fk * 6. - 15.) + 10.); } }`;
/** вписать свет в шейдер. Своя onBeforeCompile у материала — вызвать в ней; corners — затенять углы (кубы) */
export function litPatch(s: any, r: unknown, corners = false) {
  if (r !== main) return; const { none: _, ...u } = lit; Object.assign(s.uniforms, u);
  s.vertexShader = 'varying highp vec4 vLit; varying float vLitH; varying vec3 vLitN; uniform vec4 litAt;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
{ vec4 lp = vec4(transformed, 1.); vec3 ln = objectNormal;
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
#endif
  ln = normalize(mat3(modelMatrix) * ln); vLitH = litAt.w; vLitN = ln * (1. - litAt.w); vec3 n2 = ln * ln; vLit = vec4(mix((modelMatrix * lp).xyz + ln * .5, litAt.xyz, litAt.w), pow(n2.x * .6 + n2.y * (3. + ln.y) * .25 + n2.z * .8, 2.2)); }`);
  s.fragmentShader = 'varying highp vec4 vLit; varying float vLitH; varying vec3 vLitN;\n' + UNI + s.fragmentShader.replace('#include <opaque_fragment>', `if (litOn > 0.) {${LIGHT(corners)}
  vec3 le = totalEmissiveRadiance; outgoingLight = mix(outgoingLight, mix(diffuseColor.rgb * vLit.w, outgoingLight - le, lc.a) * lk + le, litOn); }
#include <opaque_fragment>`).replace('#include <fog_fragment>', `
#ifdef USE_FOG
${HAZE}
  gl_FragColor.rgb = mix(gl_FragColor.rgb, haze.rgb, haze.a);
#endif`);
}
/** То же дешевле — для блоков (texarr.ts), после litPatch. Нормаль у грани одна, поэтому солнце и небо считаем в вершинах, а не в каждой точке экрана.
 *  soft — трава и пышная листва: в вершинах и весь свет с дымкой. Листики лежат в несколько слоёв, и на каждый — прозрачный тоже — шёл полный расчёт:
 *  на телефоне пользователя треть кадра при полной чёткости (замер 2026-12-26). С тенями — прежний шейдер: тень своя у каждой точки */
export function litCheap(s: any, r: unknown, soft: boolean, corners: boolean, flip: boolean) {
  if (r !== main) return; const at = s.fragmentShader.indexOf('void main()'), old = s.fragmentShader.slice(at) as string, V = soft ? 'varying vec3 vLam; varying vec4 vHaze;\n' : 'varying vec3 vLam;\n';
  s.vertexShader = s.vertexShader.replace('void main()', `#ifndef USE_SHADOWMAP
#include <lights_pars_begin>
${V}${soft ? UNI + '#ifdef USE_FOG\nuniform vec3 fogColor; uniform float fogNear, fogFar;\n#endif\n' : ''}#endif
void main()`).replace('#include <fog_vertex>', `#include <fog_vertex>
#ifndef USE_SHADOWMAP
{ vec3 en = normalize(transformedNormal), lam = ambientLightColor; ${flip ? 'if (dot(en, mvPosition.xyz) > 0.) en = -en;' : ''}
#if NUM_HEMI_LIGHTS > 0
  lam += getHemisphereLightIrradiance(hemisphereLights[0], en);
#endif
#if NUM_DIR_LIGHTS > 0
  lam += max(dot(en, directionalLights[0].direction), 0.) * directionalLights[0].color;
#endif
  vLam = lam * RECIPROCAL_PI; ${soft ? `if (litOn > 0.) {${LIGHT(corners)}
  vLam = mix(vLam, mix(vec3(vLit.w), vLam, lc.a) * lk, litOn); }
  vLam *= vColor; vHaze = vec4(0.);
#ifdef USE_FOG
${HAZE}
  vHaze = haze;
#endif` : ''}
}
#endif`);
  const head = old.slice(0, old.indexOf('#include <alphahash_fragment>')).replace('#include <color_fragment>', ''), tail = old.slice(old.indexOf('#include <tonemapping_fragment>'));
  s.fragmentShader = s.fragmentShader.slice(0, at) + '#ifndef USE_SHADOWMAP\n' + V + head + (soft ? 'vec3 outgoingLight = diffuseColor.rgb * vLam;' : `vec3 outgoingLight = diffuseColor.rgb * vColor * vLam; if (litOn > 0.) {${LIGHT(corners)}
  outgoingLight = mix(outgoingLight, diffuseColor.rgb * vColor * mix(vec3(vLit.w), vLam, lc.a) * lk, litOn); }`) + '\n#include <opaque_fragment>\n' + (soft ? tail.replace(HAZE, '').replace(/haze/g, 'vHaze') : tail) + '\n#else\n' + old + '\n#endif';
}
// обычные материалы берут свет сами; у кого своя onBeforeCompile (массив текстур, таблички, переливание, тающий дракон) — зовут litPatch
THREE.MeshLambertMaterial.prototype.onBeforeCompile = function (s: any, r: any) { litPatch(s, r); };
THREE.MeshLambertMaterial.prototype.customProgramCacheKey = () => 'lit';
