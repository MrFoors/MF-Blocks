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
  /** картинка света, единица на её размер в клетках (в каждой точке делить незачем), середина окна и сколько от неё верно */
  litT: { value: none as THREE.Data3DTexture }, litInv: { value: new THREE.Vector3(1, 1, 1) }, litMid: { value: new THREE.Vector3() }, litHalf: { value: new THREE.Vector3() },
  /** 0 — как в редакторе, 1 — свет игры */ litOn: { value: 0 },
  /** за окном: столбцы мира 512×512 по кругу — где кончается открытое небо, какой свет под навесом и до какой глубины, сколько воды над дном (litCols.ts); litMin — дно мира */ litCol: { value: null as unknown as THREE.DataTexture }, litMin: { value: 0 }, litFade: { value: null as unknown as THREE.DataTexture },
  /** купол неба: цвет вверху и где он кончается (sky.ts) — вдали мир тает в то небо, что за ним, а не в белёсую дымку на синем */ litSky: { value: new THREE.Vector3() }, litEnd: { value: 256 }, /** 1 — какой-то кусок сейчас проступает */ litNew: { value: 0 },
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
function fading() { lit.litNew.value = born.size ? 1 : 0; if (!born.size) return; const now = performance.now(); for (const [i, t] of born) { const k = Math.min(1, (now - t) / 1800); fade[i * 4] = Math.round(k * 255); if (k === 1) born.delete(i); } fades.needsUpdate = true; }
/** что успеть в картинку света до этого же кадра (lightGrid.ts) */ export const early: (() => void)[] = [];
/** перед кадром: свет стал другим — перекрасить таблицу */
export function paintLight() { for (const f of early) f(); fading(); const k = [...mood.sky, mood.k, mood.sun, mood.dim, mood.dark, mood.boss, mood.bright].map(v => Math.round(v * 500)).join(); if (k === was) return; was = k; lightmap(mood, map); colors.needsUpdate = true; }
/** свет таблицей для того, что красит процессор (частицы): небо и блоки 0…15 → множитель цвета в линейном */
export function litColor(sky: number, blk: number, out: number[]) { const o = (Math.round(Math.min(15, sky)) * 16 + Math.round(Math.min(15, blk))) * 4; for (let i = 0; i < 3; i++) { const v = map[o + i] / 255; out[i] = 1 + (v * v * (.8 + .2 * v) - 1) * lit.litOn.value; } return out; }
let main: THREE.WebGLRenderer | null = null;
/** чей движок рисует мир: значкам и кукле в инвентаре свет не нужен */
export const litFor = (r: THREE.WebGLRenderer) => { main = r; };
const UNI = `uniform highp vec4 litSrc[${SOURCES}]; uniform int litN; uniform highp sampler3D litT; uniform highp vec3 litInv, litMid, litHalf; uniform sampler2D litMap; uniform highp sampler2D litCol; uniform float litOn, litMin; uniform sampler2D litFade; uniform vec3 litSky; uniform float litEnd, litNew;\n`;
/** свет в точке vLit: lc — цвет таблицы, lk — он же в линейном; src — с подвижными источниками (look.src).
 *  Они первыми: пока считается цикл, в запасе держим мало чисел. Если их много, видеокарта Mali ведёт вдвое меньше точек сразу (больше 32 регистров) — так и было до 2026-12-30 */
const LIGHT = (corners: boolean, src = true, /** look.off */ off = '') => `
  highp vec3 lp = vLit.xyz;${src ? ` mediump float lsrc = 0.; for (int i = 0; i < litN; i++) { highp vec3 ld = litSrc[i].xyz - lp; lsrc = max(lsrc, litSrc[i].w - (length(ld) + 2. * max(0., -dot(ld, vLitN))) / 15.); } // каждый блок пути — на 1 слабее, как свет блоков; за угол свет идёт в обход — втрое слабее` : ''}
  mediump vec4 lt = ${off.includes('g') ? 'vec4(.05, .95, 1., 1.)' : 'texture(litT, (lp + .5) * litInv)'}; highp vec3 lo = abs(lp - litMid) - litHalf; float lf = max(lo.x, max(lo.y, lo.z));
${off.includes('c') ? '' : `  if (lf > -12.) { ivec3 lq = ivec3(floor(lp + .5)); highp vec4 lh = floor(texelFetch(litCol, lq.xz & 511, 0) * 255. + .5); highp float ls = floor(lh.g / 4.), lt0 = lh.r + (lh.g - ls * 4.) * 256. + litMin, ly = float(lq.y), ld = ly >= lt0 ? 15. - max(0., lt0 + lh.b - ly) : ls - max(0., lt0 - lh.a - ly);
    lt = mix(lt, vec4(clamp(ld / 15., 0., 1.), 0., 1., 1.), smoothstep(-12., 0., lf)); } // (округляем: 111 читается как 111,00001; вода над дном считается и под уступом) дальше окна — по столбцу (litCols.ts): открытое небо, тень под навесом, ниже — темнее; в глубине воды и под землёй темнеет так же, а не «открытое небо»
`}  mediump vec2 lv = min(lt.gr / max(lt.b, .07), 1.);${src ? ' lv.x = max(lv.x, lsrc);' : ''}
  mediump vec4 lc = ${off.includes('m') ? 'vec4(lv.y, lv.y, lv.y, 1.)' : 'texture2D(litMap, lv * .9375 + .03125)'}; mediump vec3 lk = lc.rgb${corners ? ' * (.2 + .8 * lt.a)' : ''}; lk *= lk * (.8 + .2 * lk); // цвет таблицы — для экрана, а считает three.js в линейном`;
/** дымка в точке vLit: цвет неба за ней и сколько её; новый кусок проступает из неё же */
const HAZE = (at = 'floor(vLit.xz + .5)', thick = 'smoothstep(fogNear, fogFar, vFogDepth)') => `
  vec4 haze = vec4(fogColor, ${thick});
  if (litOn > 0. && vLitH < .5) { highp vec3 fd = vLit.xyz - cameraPosition; float fr = 16. / max(fd.y / length(fd.xz), 1e-4); if (fr <= 512.) haze.rgb = mix(litSky, fogColor, min((16. + fr * .969) / litEnd, 1.));
    highp vec2 fp = ${at}; float ft = litNew > 0. ? texelFetch(litFade, (ivec2(fp) >> 6) & 7, 0).r : 1.;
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
${HAZE()}
  gl_FragColor.rgb = mix(gl_FragColor.rgb, haze.rgb, haze.a);
#endif`);
}
/** То же дешевле — для блоков (texarr.ts), после litPatch. Нормаль у грани одна, поэтому солнце и небо считаем в вершинах, а не в каждой точке экрана.
 *  soft — трава и пышная листва: в вершинах и весь свет с дымкой. Листики лежат в несколько слоёв, и на каждый — прозрачный тоже — шёл полный расчёт:
 *  на телефоне пользователя треть кадра при полной чёткости (замер 2026-12-26). С тенями — прежний шейдер: тень своя у каждой точки */
export function litCheap(s: any, r: unknown, soft: boolean, corners: boolean, flip: boolean, /** полупрозрачное: вода, лёд, стекло */ clear = false) {
  if (r !== main) return; const has = (k: string) => look.off.includes(k), dry = !soft && !clear, bare = dry && /[pvo]/.test(look.off), off = dry ? look.off : '', src = look.src || has('l'), at = s.fragmentShader.indexOf('void main()'), old = s.fragmentShader.slice(at) as string, V = `${soft ? '' : 'flat '}varying mediump vec3 vLam; varying mediump vec4 vHaze;\n`; // у земли свет один на всю грань — между вершинами его считать незачем (flat)
  s.vertexShader = s.vertexShader.replace('void main()', `#ifndef USE_SHADOWMAP
#include <lights_pars_begin>
${V}${UNI}#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogNear, fogFar;
#endif
#endif
void main()`).replace('#include <fog_vertex>', `#include <fog_vertex>
#ifndef USE_SHADOWMAP
{ vec3 en = normalize(transformedNormal), lam = ambientLightColor; ${flip ? 'if (dot(en, mvPosition.xyz) > 0.) en = -en;' : ''}
#if NUM_HEMI_LIGHTS > 0
  lam += getHemisphereLightIrradiance(hemisphereLights[0], en);
#endif
#if NUM_DIR_LIGHTS > 0
  lam += max(dot(en, directionalLights[0].direction), 0.) * directionalLights[0].color;
#endif
  vLam = lam * RECIPROCAL_PI; ${soft && !has('w') ? `if (litOn > 0.) {${LIGHT(corners, src)}
  vLam = mix(vLam, mix(vec3(vLit.w), vLam, lc.a) * lk, litOn); }
  vLam *= vColor;` : ''} vHaze = vec4(0.);
#ifdef USE_FOG
${soft && has('w') ? 'vec4 haze = vec4(0.);' : soft ? HAZE() : HAZE(CELL, '0.')}
  vHaze = haze;
#endif
}
#endif`);
  // Точка экрана: картинка, свет, перевод в цвет экрана, дымка из вершин. mediump — числа вдвое короче: видеокарта телефона считает их парами
  const head = old.slice(0, old.indexOf('#include <alphahash_fragment>')).replace('#include <color_fragment>', '').replace(/vec4 (tc|diffuseColor) =/g, 'mediump vec4 $1 =');
  s.fragmentShader = s.fragmentShader.slice(0, at).replace('#include <color_pars_fragment>', 'varying mediump vec3 vColor;') + '#ifndef USE_SHADOWMAP\n' + V + SCREEN + (soft ? '' : HAZY) + (dry && has('o') ? head.replace(/mediump vec4 tc = [^;]*;/, 'mediump vec4 tc = vec4(1.);') : head) + (soft ? 'mediump vec3 outc = diffuseColor.rgb * vLam;' : `mediump vec3 lum = vLam; if (litOn > 0.) {${LIGHT(corners, src, off)}
  lum = mix(vLam, mix(vec3(vLit.w), vLam, lc.a) * lk, litOn); }
  mediump vec3 base = diffuseColor.rgb * vColor, outc = base * lum;`) + (bare ? `\n  gl_FragColor = vec4(${has('o') ? 'vColor' : has('v') ? 'base + (vLam + vHaze.rgb * vHaze.a + vLitN) * .002 + vLit.xyz * 1e-7 + vLit.w * .001 + vFogDepth * 1e-5' : 'base'}, 1.);` : '\n  gl_FragColor = vec4(mix(' + (dry && has('s') ? 'outc' : 'toScreen(outc)') + ', vHaze.rgb, ' + (soft || dry && has('h') ? 'vHaze.a' : 'hazy()') + `), ${clear ? 'diffuseColor.a' : '1.'});`) + '\n}\n#else\n' + old + '\n#endif';
  for (const k of ['vertexShader', 'fragmentShader']) s[k] = s[k].replace('varying vec3 vLitN;', 'flat varying mediump vec3 vLitN;');
}
/** в каком участке 16×16 грань — по номеру клетки в вершине (texarr.ts, patch), серединой: на краю клетки округление уводило бы к соседнему */
const CELL = '(modelMatrix * vec4(vec3(mod(vc.w, 4.), 0., mod(floor(vc.w / 4.), 4.)) * 16. + vec3(mod(tile, 4.), 0., floor(tile / 4.)) * 64. + 8., 1.)).xz';
/** густота дымки — в самой точке: на большой плоской грани вдали между вершинами она меняется не по прямой. В вершинах — остальное: цвет неба за ней и проступающий кусок */
const HAZY = `mediump float hazy() {
#ifdef USE_FOG
  return 1. - (1. - vHaze.a) * (1. - smoothstep(fogNear, fogFar, vFogDepth));
#else
  return 0.;
#endif
}\n`;
/** ЛИНЕЙНЫЙ ЦВЕТ → sRGB. Корень на канал и многочлен от него; в темноте — прямая, как в самом sRGB. От точного отличается меньше чем на 0,2 ступени из 255 — прежние три корня давали 0,4, а корни у видеокарты телефона самые дорогие действия:
 *  кадр Redmi держит расчёт точек — вчетверо меньше чёткость, и земля почти ничего не стоит (отчёт 2026-12-30). Им же красит three.js: небо, облака, мобы (там были степени) */
const CURVE = (c: string, f: string) => `mediump vec3 ${f}(mediump vec3 ${c}) { mediump vec3 s = sqrt(clamp(${c}, 0., 1.)); return mix(((((-.2996948 * s + .8205972) * s - .9281143) * s + 1.443111) * s - .0366019), ${c} * 12.92, vec3(lessThan(${c}, vec3(.0035)))); }\n`;
/** как собирать шейдер земли. src — светит ли рядом что-нибудь подвижное (факел в руке, горящий моб): цикл по источникам — 40 % действий точки, и шейдер без него собирается отдельно (texarr.ts, shining).
 *  off — для проверки скорости (deep.ts), что убрать из расчёта точки земли: c — догадку о свете дальше окна, g — объёмную картинку света, m — таблицу цветов, h — густоту дымки, s — перевод цвета; p — всё, кроме картинки, v — то же, но вершины считают всё, o — и картинку.
 *  l — цикл по источникам всегда. У растений: w — без света и дымки, d — без вырезов */ export const look = { off: '', src: false };
const SCREEN = CURVE('c', 'toScreen');
{ const c = THREE.ShaderChunk as any, was = c.colorspace_pars_fragment as string, now = was.replace(/vec4 sRGBTransferOETF\( in vec4 value \) \{[^}]*\}/, CURVE('c', 'toCurve') + 'vec4 sRGBTransferOETF( in vec4 value ) { return vec4( toCurve( value.rgb ), value.a ); }'); if (now === was) console.warn('sRGB: в three.js другая функция'); c.colorspace_pars_fragment = now; }
// обычные материалы берут свет сами; у кого своя onBeforeCompile (массив текстур, таблички, переливание, тающий дракон) — зовут litPatch
THREE.MeshLambertMaterial.prototype.onBeforeCompile = function (s: any, r: any) { litPatch(s, r); };
THREE.MeshLambertMaterial.prototype.customProgramCacheKey = () => 'lit';
