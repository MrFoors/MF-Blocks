// Свет в шейдере: одно место для всех освещаемых материалов — блоки, ступеньки, мобы, предметы, рука.
// Свет лежит объёмной картинкой (lightGrid.ts): небо, блоки и «открыта ли клетка». Точка читает её один раз — в полублоке перед собой, видеокарта
// усредняет четыре клетки. Глухие в среднее не входят (делим на долю открытых), а доля глухих и прочих полных кубов (листва, лёд) затеняет угол — то же, что плавный свет игры (BlockModelLighter).
// Солнце и тени — только в свете неба и только днём: у факела и ночью их нет.
import * as THREE from 'three';
import { FADE, FAR, NEAR } from './thin.ts';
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
  /** как из места на экране получить луч взгляда: x · [0] + y · [1] + [2] (eyes) */ litRay: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  /** солнце и небо на шести сторонах блока, w — оттенок стороны в свете игры: одно на всю землю, в каждой точке считать незачем (eyes) */ litSide: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
  /** рука: вся берёт свет в одной точке (w = 1) */ litAt: { value: new THREE.Vector4() },
  /** подвижные источники: место и сила 0…1; сколько их */ litSrc: { value: Array.from({ length: SOURCES }, () => new THREE.Vector4()) }, litN: { value: 0 }, /** шар, за которым ни один из них не достаёт: середина и квадрат радиуса */ litBall: { value: new THREE.Vector4() },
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
export const litFor = (r: THREE.WebGLRenderer) => { main = r; const draw = r.render, vp = new THREE.Vector4(); r.render = (s, c) => { eyes(c, r.getCurrentViewport(vp)); sides(s); draw.call(r, s, c); }; };
/** перед каждой отрисовкой: луч взгляда по месту точки на экране. Камера земли — всегда с перспективой */
function eyes(c: THREE.Camera, v: THREE.Vector4) {
  if (!c.parent && c.matrixWorldAutoUpdate) c.updateMatrixWorld(); const p = c.projectionMatrix.elements, m = c.matrixWorld.elements, [X, Y, Z] = lit.litRay.value, a = 2 / (v.z * p[0]), b = 2 / (v.w * p[5]), ox = -(1 + 2 * v.x / v.z) / p[0], oy = -(1 + 2 * v.y / v.w) / p[5];
  X.set(m[0], m[1], m[2]).multiplyScalar(a); Y.set(m[4], m[5], m[6]).multiplyScalar(b); Z.set(m[0] * ox + m[4] * oy - m[8], m[1] * ox + m[5] * oy - m[9], m[2] * ox + m[6] * oy - m[10]);
}
const LV = new THREE.Vector3(), LT = new THREE.Vector3(), TINT = [.6, .6, 1, .5, .8, .8].map(v => v ** 2.2);
/** то же, что считает three.js для Lambert: небо (HemisphereLight) и первое солнце, для нормалей +x −x +y −y +z −z. Лампы лежат прямо в сцене */
function sides(s: THREE.Object3D) {
  const L = lit.litSide.value; L.forEach((v, i) => v.set(0, 0, 0, TINT[i])); let sky = false, day = false;
  for (const l of s.children) { if (!(l as any).isLight || !l.visible) continue; l.updateWorldMatrix(false, false); (l as THREE.DirectionalLight).target?.updateWorldMatrix(false, false); const h = l as THREE.HemisphereLight, d = l as THREE.DirectionalLight, k = (l as THREE.Light).intensity / Math.PI, c = (l as THREE.Light).color;
    if (h.isHemisphereLight) { if (sky) continue; sky = true; LV.setFromMatrixPosition(h.matrixWorld).normalize(); } else if (d.isDirectionalLight) { if (day) continue; day = true; LV.setFromMatrixPosition(d.matrixWorld).sub(LT.setFromMatrixPosition(d.target.matrixWorld)).normalize(); } else if (!(l as any).isAmbientLight) continue;
    for (let i = 0; i < 6; i++) { const n = LV.getComponent(i >> 1) * (i & 1 ? -1 : 1), v = L[i]; if (h.isHemisphereLight) { const t = n * .5 + .5, g = h.groundColor; v.x += (g.r + (c.r - g.r) * t) * k; v.y += (g.g + (c.g - g.g) * t) * k; v.z += (g.b + (c.b - g.b) * t) * k; } else { const t = d.isDirectionalLight ? Math.max(0, n) * k : k; v.x += c.r * t; v.y += c.g * t; v.z += c.b * t; } } }
}
const UNI = `uniform highp vec4 litSrc[${SOURCES}], litBall; uniform int litN; uniform highp sampler3D litT; uniform highp vec3 litInv, litMid, litHalf; uniform sampler2D litMap; uniform highp usampler2D litCol; uniform float litOn, litMin; uniform sampler2D litFade; uniform vec3 litSky; uniform float litEnd, litNew;\n`;
/** свет в точке vLit: lc — цвет таблицы, lk — он же в линейном; src — с подвижными источниками (look.src).
 *  Они первыми: пока считается цикл, в запасе держим мало чисел. Если их много, видеокарта Mali ведёт вдвое меньше точек сразу (больше 32 регистров) — так и было до 2026-12-30 */
const LIGHT = (corners: boolean, src = true, /** look.off */ off = '') => `
  highp vec3 lp = vLit.xyz;${src ? ` mediump float lsrc = 0.; highp vec3 lb = lp - litBall.xyz; if (dot(lb, lb) < litBall.w) for (int i = 0; i < litN; i++) { highp vec3 ld = litSrc[i].xyz - lp; lsrc = max(lsrc, litSrc[i].w - (length(ld) + 2. * max(0., -dot(ld, vLitN))) / 15.); } // каждый блок пути — на 1 слабее, как свет блоков; за угол свет идёт в обход — втрое слабее` : ''}
  highp vec3 lo = abs(lp - litMid) - litHalf; float lf = max(lo.x, max(lo.y, lo.z)); mediump vec4 lt;
  if (lf < 0.) lt = ${off.includes('g') ? 'vec4(0., 1., 1., 1.)' : 'textureLod(litT, ((lp + .5) * litInv).xzy, 0.)'}; // слои картинки лежат по высоте: земля под ногами — в одном слое, соседние точки экрана читают соседние точки памяти
  if (lf > -12.) { ivec3 lq = ivec3(floor(lp + .5)); uvec4 lh = texelFetch(litCol, lq.xz & 511, 0); int l0 = int(lh.r | (lh.g & 3u) << 8) + int(litMin), ld = lq.y >= l0 ? 15 - max(0, l0 + int(lh.b) - lq.y) : int(lh.g >> 2) - max(0, l0 - int(lh.a) - lq.y); mediump vec4 lw = vec4(float(clamp(ld, 0, 15)) / 15., 0., 1., 1.);
    lt = lf < 0. ? mix(lt, lw, smoothstep(-12., 0., lf)) : lw; } // (вода над дном считается и под уступом) дальше окна — по столбцу (litCols.ts): открытое небо, тень под навесом, ниже — темнее; в глубине воды и под землёй темнеет так же, а не «открытое небо»
  mediump vec2 lv = min(lt.gr / max(lt.b, .07), 1.);${src ? ' lv.x = max(lv.x, lsrc);' : ''}
  mediump vec4 lc = ${off.includes('t') ? 'vec4(lv.y)' : 'texture2D(litMap, lv * .9375 + .03125)'}; mediump vec3 lk = lc.rgb${corners ? ' * (.2 + .8 * lt.a)' : ''}; lk *= lk * (.8 + .2 * lk); // цвет таблицы — для экрана, а считает three.js в линейном`;
/** дымка в точке vLit: цвет неба за ней и сколько её; новый кусок проступает из неё же */
const HAZE = (at = 'floor(vLit.xz + .5)', thick = 'smoothstep(fogNear, fogFar, vFogDepth)') => `
  vec4 haze = vec4(fogColor, ${thick});
  if (litOn > 0. && vLitH < .5) { highp vec3 fd = vLit.xyz - cameraPosition; float fh = length(fd.xz); if (fd.y * 32. > fh) haze.rgb = mix(litSky, fogColor, min((16. + 15.504 * fh / fd.y) / litEnd, 1.)); /* ниже горизонта — просто дымка */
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
/** То же дешевле — для блоков (texarr.ts), после litPatch.
 *  ЗЕМЛЯ: вершина передаёт только картинку, тон и нормаль, а солнце, небо и дымку считает точка. Раньше было наоборот — «у грани всё одно, посчитаем в вершинах», — но граней на экране сотни тысяч, и на Mali дорого именно то, что вершины считают и передают:
 *  Redmi, стоя: точка без света и дымки — 56 FPS, она же, но вершины считают всё, — 39,5, как и весь расчёт; сам расчёт точки почти ничего не стоит (отчёт 2026-12-30, 17:27).
 *  soft — трава и пышная листва: свет — в вершинах, дымка — в точке. Листики лежат в несколько слоёв, и на каждый — прозрачный тоже — шёл полный расчёт: треть кадра (замер 2026-12-26). С тенями — прежний шейдер: тень своя у каждой точки */
export function litCheap(s: any, r: unknown, soft: boolean, corners: boolean, flip: boolean, /** полупрозрачное: вода, лёд, стекло */ clear = false) {
  if (r !== main) return; const has = (k: string) => look.off.includes(k), dry = !soft && !clear, src = look.src || has('l'), at = s.fragmentShader.indexOf('void main()'), old = s.fragmentShader.slice(at) as string;
  /** трава, цветы, факелы — тают вдали (thin.ts, thinDeco) */ const weed = soft && !corners, far = has('n');
  const V = `flat varying highp uint vTag;${far ? ' varying highp vec3 vAt;' : ''}${soft ? ' varying mediump vec3 vLam;' : ''}\n`, W0 = `
{ vec4 lp = vec4(transformed, 1.); vec3 ln = objectNormal;
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
#endif
  ${weed ? 'uint tag = uint(vc.w) >> 4 << 13;' : `ln = normalize(mat3(modelMatrix) * ln); vec3 la = abs(ln); uvec3 b = uvec3(ln * 15. + 15.5); uint tag = (la.x > .999 ? ln.x > 0. ? 0u : 1u : la.y > .999 ? ln.y > 0. ? 2u : 3u : la.z > .999 ? ln.z > 0. ? 4u : 5u : 6u | b.x << 3 | b.y << 8 | b.z << 13) << 13;`} vTag = uint(vLayer + .5) | tag; // сторона блока 0…5; косая грань — 6 и её нормаль, по 5 бит на ось
 ${far ? ' vAt = (modelMatrix * lp).xyz;' : ''} }`;
  /** ТОЧКА САМА УЗНАЁТ, ГДЕ ОНА: место на экране даёт луч взгляда, глубина (gl_FragCoord.w) — сколько по нему пройти. Каждое число, которое вершины передают точкам, на Mali дорого, хотя сам расчёт дёшев (Redmi, отчёты 2026-12-30, 17:27 и 19:16) */
  const POS = `${far ? 'highp vec3 vDir = vAt - cameraPosition; ' : 'highp vec3 vDir = (litRay[0] * gl_FragCoord.x + litRay[1] * gl_FragCoord.y + litRay[2]) / gl_FragCoord.w, vAt = cameraPosition + vDir; '}float vLayer = float(vTag & 8191u);${weed ? ` float vThin = max(thinAll, clamp((${NEAR}. + ${FAR - NEAR}. * float((vTag >> 13) + 1u) / 16. - length(vDir)) / ${FADE}., 0., 1.));` : ''}\n`;
  // Точка экрана: картинка, свет, перевод в цвет экрана, дымка. mediump — числа вдвое короче: видеокарта телефона считает их парами
  const head = old.slice(0, old.indexOf('#include <alphahash_fragment>')).replace('#include <color_fragment>', '').replace(/vec4 (tc|diffuseColor) =/g, 'mediump vec4 $1 =').replace('{', '{\n' + POS);
  /** солнце и небо по нормали en (к камере), в линейном */ const LAM = `
#if NUM_HEMI_LIGHTS > 0
  lam += getHemisphereLightIrradiance(hemisphereLights[0], en);
#endif
#if NUM_DIR_LIGHTS > 0
  lam += max(dot(en, directionalLights[0].direction), 0.) * directionalLights[0].color;
#endif`;
  if (soft) s.vertexShader = s.vertexShader.replace('void main()', `#ifndef USE_SHADOWMAP
#include <lights_pars_begin>
${V}${UNI}#endif
void main()`).replace('#include <fog_vertex>', `#include <fog_vertex>
#ifndef USE_SHADOWMAP
${has('w') ? 'vLam = vColor;' : `{ vec3 en = normalize(transformedNormal), lam = ambientLightColor; ${flip ? 'if (dot(en, mvPosition.xyz) > 0.) en = -en;' : ''}${LAM}
  vLam = lam * RECIPROCAL_PI; if (litOn > 0.) {${LIGHT(corners, src)}
  vLam = mix(vLam, mix(vec3(vLit.w), vLam, lc.a) * lk, litOn); }
  vLam *= vColor; }`}${W0}
#endif`);
  else s.vertexShader = s.vertexShader.replace('void main()', `#ifndef USE_SHADOWMAP\n${V}#endif\nvoid main()`).replace('#include <fog_vertex>', `#include <fog_vertex>
#ifndef USE_SHADOWMAP${W0}
#endif`);
  // Порядок важен: сначала дымка (от неё остаётся один цвет), потом солнце, потом свет клетки — чтобы разом держать как можно меньше чисел (LIGHT)
  const FOG = (at: string) => `mediump vec4 vHaze = vec4(0.);
#if defined(USE_FOG) && ${dry && has('h') || soft && has('w') ? 0 : 1}
  { mediump float thick = smoothstep(fogNear, fogFar, length(vDir)); if (thick > 0. || litNew > 0.) { ${HAZE(at, 'thick')}
  vHaze = haze; } } // вблизи дымки нет
#endif`;
  const BODY = soft ? `highp vec3 vLit = vAt; float vLitH = litAt.w; ${FOG('floor(vLit.xz + .5)')}
  mediump vec3 outc = diffuseColor.rgb * vLam;` : `uint side = vTag >> 13 & 7u; bool plain = side < 6u; highp vec3 vLitN = plain ? vec3(side < 2u, side > 1u && side < 4u, side > 3u) * ((side & 1u) > 0u ? -1. : 1.) : normalize(vec3(uvec3(vTag >> 16, vTag >> 21, vTag >> 26) & 31u) - 15.); float vLitH = litAt.w; highp vec4 vLit = vec4(mix(vAt + vLitN * .5, litAt.xyz, vLitH), 0.); ${FOG('floor(vLit.xz - vLitN.xz + .5)' /* клетка самой грани, а не та, куда она смотрит */)}
  mediump vec3 lum; if (plain) { lum = litSide[${flip ? 'dot(vLitN, vDir) > 0. ? side ^ 1u : side' : 'side'}].rgb; vLit.w = litSide[side].w; }
  else { highp vec3 lam = ambientLightColor, en = mat3(viewMatrix) * vLitN; ${flip ? 'if (dot(vLitN, vDir) > 0.) en = -en;' : ''}${LAM}
  lum = lam * RECIPROCAL_PI; mediump vec3 n2 = vLitN * vLitN; vLit.w = pow(n2.x * .6 + n2.y * (3. + vLitN.y) * .25 + n2.z * .8, 2.2); } vLitN *= 1. - vLitH;
  if (litOn > 0.${dry && has('m') ? ' && false' : ''}) {${LIGHT(corners, src, dry ? look.off : '')}
  lum = mix(lum, mix(vec3(vLit.w), lum, lc.a) * lk, litOn); }
  mediump vec3 base = diffuseColor.rgb * vColor, outc = base * lum;`;
  const pic = dry && has('o') ? 'vColor' : dry && has('p') ? 'diffuseColor.rgb * vColor' : '';
  s.fragmentShader = s.fragmentShader.slice(0, at).replace('#include <color_pars_fragment>', 'varying mediump vec3 vColor;') + '#ifndef USE_SHADOWMAP\n' + V + 'uniform vec4 litAt; uniform highp vec3 litRay[3]; uniform mediump vec4 litSide[6]; uniform float thinAll;\n' + SCREEN + (dry && has('o') ? head.replace(/mediump vec4 tc = [^;]*;/, 'mediump vec4 tc = vec4(1.);') : head) + (pic ? `gl_FragColor = vec4(${pic}, 1.);` : BODY + `\n  gl_FragColor = vec4(mix(toScreen(outc), vHaze.rgb, vHaze.a), ${clear ? 'diffuseColor.a' : '1.'});`) + '\n}\n#else\n' + old + '\n#endif';
  for (const k of ['vertexShader', 'fragmentShader']) s[k] = s[k].replace('varying vec3 vLitN;', 'flat varying mediump vec3 vLitN;');
}
/** ЛИНЕЙНЫЙ ЦВЕТ → sRGB. Корень на канал и многочлен от него; в темноте — прямая, как в самом sRGB. От точного отличается меньше чем на 0,2 ступени из 255 — прежние три корня давали 0,4, а корни у видеокарты телефона самые дорогие действия:
 *  кадр Redmi держит расчёт точек — вчетверо меньше чёткость, и земля почти ничего не стоит (отчёт 2026-12-30). Им же красит three.js: небо, облака, мобы (там были степени) */
const CURVE = (c: string, f: string) => `mediump vec3 ${f}(mediump vec3 ${c}) { mediump vec3 s = sqrt(clamp(${c}, 0., 1.)); return mix(((((-.2996948 * s + .8205972) * s - .9281143) * s + 1.443111) * s - .0366019), ${c} * 12.92, vec3(lessThan(${c}, vec3(.0035)))); }\n`;
/** как собирать шейдер земли. src — светит ли рядом что-нибудь подвижное (факел в руке, горящий моб): цикл по источникам — 40 % действий точки, и шейдер без него собирается отдельно (texarr.ts, shining).
 *  off — для проверки скорости (deep.ts): p — точка земли без света, дымки и перевода цвета, o — ещё и без картинки, h — без дымки, m — без света клеток, g — без чтения объёмной картинки света, t — без таблицы его цветов, n — место точки передают вершины, l — цикл по источникам всегда. У растений: w — без света и дымки, d — без вырезов */ export const look = { off: '', src: false };
const SCREEN = CURVE('c', 'toScreen');
{ const c = THREE.ShaderChunk as any, was = c.colorspace_pars_fragment as string, now = was.replace(/vec4 sRGBTransferOETF\( in vec4 value \) \{[^}]*\}/, CURVE('c', 'toCurve') + 'vec4 sRGBTransferOETF( in vec4 value ) { return vec4( toCurve( value.rgb ), value.a ); }'); if (now === was) console.warn('sRGB: в three.js другая функция'); c.colorspace_pars_fragment = now; }
// обычные материалы берут свет сами; у кого своя onBeforeCompile (массив текстур, таблички, переливание, тающий дракон) — зовут litPatch
THREE.MeshLambertMaterial.prototype.onBeforeCompile = function (s: any, r: any) { litPatch(s, r); };
THREE.MeshLambertMaterial.prototype.customProgramCacheKey = () => 'lit';
