// Свет в шейдере: одно место для всех освещаемых материалов — блоки, ступеньки, мобы, предметы, рука.
// Свет лежит объёмной картинкой (lightGrid.ts): небо, блоки и «открыта ли клетка». Точка читает её один раз — в полублоке перед собой, видеокарта
// усредняет четыре клетки. Глухие в среднее не входят (делим на долю открытых), а доля глухих и прочих полных кубов (листва, лёд) затеняет угол — то же, что плавный свет игры (BlockModelLighter).
// Солнце и тени — только в свете неба и только днём: у факела и ночью их нет.
import * as THREE from 'three';
import { FADE, FAR, NEAR } from './thin.ts';
import { DIM } from '../client/state.ts';
import { lightmap, type Glow } from '../core/world/lightmap.ts';

const none = new THREE.Data3DTexture(new Uint8Array([255, 0, 255, 255]), 1, 1, 1); none.needsUpdate = true;
/** сколько подвижных источников разом (glow.ts) */ export const SOURCES = 8;
export const lit = {
  none,
  /** картинка света, единица на её размер в клетках (в каждой точке делить незачем), середина окна и сколько от неё верно */
  litT: { value: none as THREE.Data3DTexture }, litInv: { value: new THREE.Vector3(1, 1, 1) }, litMid: { value: new THREE.Vector3() }, litHalf: { value: new THREE.Vector3() },
  /** 0 — как в редакторе, 1 — свет игры */ litOn: { value: 0 }, /** 1 — Незер: верх и низ грани светлы одинаково (CardinalLighting.NETHER) */ litHell: { value: 0 },
  /** за окном: столбцы мира 512×512 (дальность больше 12 чанков — 1024×1024) по кругу — где кончается открытое небо, какой свет под навесом и до какой глубины, сколько воды над дном (litCols.ts); litMin — дно мира */ litCol: { value: null as unknown as THREE.DataTexture }, litMin: { value: 0 }, litFade: { value: null as unknown as THREE.DataTexture },
  /** купол неба: цвет вверху и где он кончается (sky.ts) — вдали мир тает в то небо, что за ним, а не в белёсую дымку на синем */ litSky: { value: new THREE.Vector3() }, litEnd: { value: 256 }, /** 1 — какой-то кусок сейчас проступает */ litNew: { value: 0 },
  /** как из места на экране получить луч взгляда: x · [0] + y · [1] + [2] (eyes) */ litRay: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  /** ЗЕМЛЯ (litCheap). litTile — готовый цвет света: восемь плиток 16×16, по одной на сторону блока; litSide — на каждую сторону: от камеры до клетки, куда смотрит грань, в долях картинки света, w — где её плитка; litRel — середина окна света от камеры; litAo — как затеняются углы: a + b·x + c·x² */
  litTile: { value: null as unknown as THREE.DataTexture }, litSide: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, litRel: { value: new THREE.Vector3() }, litAo: { value: new THREE.Vector3(1, 0, 0) }, /** ДЫМКА, как в игре (FogRenderer.setupFog), — большая из двух, обе растут ровно: воздух (x — откуда, y — 1 / длина) и край дальности (z, w). Ставит veil */ litAir: { value: new THREE.Vector4(0, 0, 1e9, 0) }, /** 1 — углы затеняются (мягкое освещение) */ litSoft: { value: 1 },
  /** рука: вся берёт свет в одной точке (w = 1) */ litAt: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** подвижные источники: место и сила 0…1; сколько их */ litSrc: { value: Array.from({ length: SOURCES }, () => new THREE.Vector4()) }, litN: { value: 0 }, /** шар, за которым ни один из них не достаёт: середина и квадрат радиуса */ litBall: { value: new THREE.Vector4() },
  /** таблица цветов: по горизонтали свет блоков, по вертикали — неба */ litMap: { value: null as unknown as THREE.DataTexture },
};
/** из чего сложен цвет света: меняйте здесь — таблица перекрасится сама */
export const mood: Glow = { sky: [1, 1, 1], k: 1, sun: 1, dim: [10, 10, 10].map(v => v / 255), dark: 0, boss: 0, bright: .5 };
const map = new Uint8Array(1024), colors = lit.litMap.value = new THREE.DataTexture(map, 16, 16); colors.minFilter = colors.magFilter = THREE.LinearFilter; let was = '';
/** новый кусок бесконечного мира проступает из дымки, а не выскакивает: участки 16×16 — волной от игрока, каждый за 0,75 с мягкой кривой (как мод Chunks Fade In; просил пользователь 2026-12-25): по точке на кусок, 32×32 по кругу. Было 8×8, и при дальности больше 12 чанков у двух кусков оказывалась одна точка: приходил дальний — мигал давно готовый (заметил пользователь 2026-12-31) */
const RING = 32, fade = new Uint8Array(RING * RING * 4).fill(255), fades = lit.litFade.value = new THREE.DataTexture(fade, RING, RING), born = new Map<number, number>(); fades.needsUpdate = true;
export function appear(x: number, z: number) { const i = (z & RING - 1) * RING + (x & RING - 1); born.set(i, performance.now()); fade[i * 4] = 0; fades.needsUpdate = true; }
/** за сколько проступает */ export const pace = { ms: 1800 };
function fading() { lit.litNew.value = born.size ? 1 : 0; if (!born.size) return; const now = performance.now(); for (const [i, t] of born) { const k = Math.min(1, (now - t) / pace.ms); fade[i * 4] = Math.round(k * 255); if (k === 1) born.delete(i); } fades.needsUpdate = true; }
/** что сделать перед самым кадром, когда камера уже на месте: свет сломанного блока (lightGrid.ts), небо (sky.ts) */ export const early: (() => void)[] = [];
/** перед кадром: свет стал другим — перекрасить таблицу */
export function paintLight() { for (const f of early) f(); fading(); const k = [...mood.sky, mood.k, mood.sun, ...mood.dim, mood.dark, mood.boss, mood.bright].map(v => Math.round(v * 500)).join(); if (k === was) return; was = k; lightmap(mood, map); colors.needsUpdate = true; }
/** свет таблицей для того, что красит процессор (частицы): небо и блоки 0…15 → множитель цвета в линейном */
export function litColor(sky: number, blk: number, out: number[]) { const o = (Math.round(Math.min(15, sky)) * 16 + Math.round(Math.min(15, blk))) * 4; for (let i = 0; i < 3; i++) { const v = map[o + i] / 255; out[i] = 1 + (v * v * (.8 + .2 * v) - 1) * lit.litOn.value; } return out; }
let main: THREE.WebGLRenderer | null = null;
/** чей движок рисует мир: значкам и кукле в инвентаре свет не нужен */
export const litFor = (r: THREE.WebGLRenderer) => { main = r; const draw = r.render, vp = new THREE.Vector4(); r.render = (s, c) => { if (!lit.litAt.value.w) { eyes(c, r.getCurrentViewport(vp)); sides(s); } draw.call(r, s, c); }; }; // рука землёй не рисуется
/** перед каждой отрисовкой: луч взгляда по месту точки на экране. Камера земли — всегда с перспективой */
function eyes(c: THREE.Camera, v: THREE.Vector4) {
  if (!c.parent && c.matrixWorldAutoUpdate) c.updateMatrixWorld(); const p = c.projectionMatrix.elements, m = c.matrixWorld.elements, [X, Y, Z] = lit.litRay.value, a = 2 / (v.z * p[0]), b = 2 / (v.w * p[5]), ox = -(1 + 2 * v.x / v.z) / p[0], oy = -(1 + 2 * v.y / v.w) / p[5];
  V.setFromMatrixPosition(c.matrixWorld); X.set(m[0], m[1], m[2]).multiplyScalar(a); Y.set(m[4], m[5], m[6]).multiplyScalar(b); Z.set(m[0] * ox + m[4] * oy - m[8], m[1] * ox + m[5] * oy - m[9], m[2] * ox + m[6] * oy - m[10]);
}
const V = new THREE.Vector3(), LV = new THREE.Vector3(), LT = new THREE.Vector3(), TINT = [.6, .6, 1, .5, .8, .8].map(v => v ** 2.2), HELL = [.6, .6, .9, .9, .8, .8].map(v => v ** 2.2), SUNNY = Array.from({ length: 6 }, () => [0, 0, 0]);
/** ГОТОВЫЙ ЦВЕТ СВЕТА. Точка земли раньше сама складывала солнце с небом, красила их светом клетки, переводила в линейный цвет и обратно в цвет экрана — 242 действия, и на Redmi этот расчёт держал весь кадр (свет клеток 6 мс из 27, отчёт 2026-12-30, 22:29).
 *  Но всё это зависит лишь от стороны блока и двух чисел света, поэтому считается здесь, один раз на перемену, и лежит таблицей. Игра умножает картинку на свет прямо в цвете экрана, без перевода в линейный, — и здесь так же: цвет экрана = картинка · тон · свет. До 2027-01-01 считали через линейный, и тёмное уходило в чёрное: незерак без света был (23, 2, 1) вместо (29, 9, 8) — заметил пользователь.
 *  Плитки 6 и 7 — верх и низ с изнанки (вода, лёд): солнце с той стороны, откуда смотрят, оттенок — самой грани */
const TILE = 128, tile = new Uint8Array(TILE * 16 * 4), tiles = lit.litTile.value = new THREE.DataTexture(tile, TILE, 16); tiles.minFilter = tiles.magFilter = THREE.LinearFilter; let laid = '';
const AO = [.2, .8, 0], G = 2.2; // углы — как в игре; G — степень, в которой сложены солнце и тон грани
function lay() {
  lit.litHell.value = DIM === 'the_nether' ? 1 : 0; const on = lit.litOn.value, ao = lit.litSoft.value, side = DIM === 'the_nether' ? HELL : TINT, key = was + '|' + side[2] + '|' + on + '|' + ao + '|' + SUNNY.map(v => v.map(x => Math.round(x * 500))).join(); if (key === laid) return; laid = key; let top = 1; const L = new Float32Array(TILE * 16 * 3);
  for (let q = 0; q < 8; q++) { const sun = SUNNY[q === 6 ? 3 : q === 7 ? 2 : q], w = side[q === 6 ? 2 : q === 7 ? 3 : q]; for (let i = 0; i < 256; i++) for (let k = 0; k < 3; k++) { const c = map[i * 4 + k] / 255, day = map[i * 4 + 3] / 255, lum = sun[k] + ((w + (sun[k] - w) * day) * c ** G - sun[k]) * on; top = Math.max(top, L[((i >> 4) * TILE + q * 16 + (i & 15)) * 3 + k] = lum ** (1 / G)); } }
  for (let i = 0; i < TILE * 16; i++) { for (let k = 0; k < 3; k++) tile[i * 4 + k] = Math.round(L[i * 3 + k] / top * 255); tile[i * 4 + 3] = 255; } tiles.needsUpdate = true;
  lit.litAo.value.set((1 - on * ao + on * ao * AO[0]) * top, on * ao * AO[1] * top, on * ao * AO[2] * top);
}
/** то же, что считает three.js для Lambert: небо (HemisphereLight) и первое солнце, для нормалей +x −x +y −y +z −z. Лампы лежат прямо в сцене */
function sides(s: THREE.Object3D) {
  const o = lit.litInv.value, m = lit.litMid.value; lit.litSide.value.forEach((v, i) => { const d = i & 1 ? 0 : 1; v.set((V.x + (i >> 1 === 0 ? d : .5)) * o.x, (V.y + (i >> 1 === 1 ? d : .5)) * o.y, (V.z + (i >> 1 === 2 ? d : .5)) * o.z, (i * 16 + .5) / TILE); }); lit.litRel.value.set(m.x - V.x, m.y - V.y, m.z - V.z);
  for (const v of SUNNY) v[0] = v[1] = v[2] = 0; let sky = false, day = false;
  for (const l of s.children) { if (!(l as any).isLight || !l.visible) continue; l.updateWorldMatrix(false, false); (l as THREE.DirectionalLight).target?.updateWorldMatrix(false, false); const h = l as THREE.HemisphereLight, d = l as THREE.DirectionalLight, k = (l as THREE.Light).intensity / Math.PI, c = (l as THREE.Light).color;
    if (h.isHemisphereLight) { if (sky) continue; sky = true; LV.setFromMatrixPosition(h.matrixWorld).normalize(); } else if (d.isDirectionalLight) { if (day) continue; day = true; LV.setFromMatrixPosition(d.matrixWorld).sub(LT.setFromMatrixPosition(d.target.matrixWorld)).normalize(); } else if (!(l as any).isAmbientLight) continue;
    for (let i = 0; i < 6; i++) { const n = LV.getComponent(i >> 1) * (i & 1 ? -1 : 1), v = SUNNY[i]; if (h.isHemisphereLight) { const t = n * .5 + .5, g = h.groundColor; v[0] += (g.r + (c.r - g.r) * t) * k; v[1] += (g.g + (c.g - g.g) * t) * k; v[2] += (g.b + (c.b - g.b) * t) * k; } else { const t = d.isDirectionalLight ? Math.max(0, n) * k : k; v[0] += c.r * t; v[1] += c.g * t; v[2] += c.b * t; } } }
  lay();
}
const UNI = `uniform highp vec4 litSrc[${SOURCES}], litBall; uniform int litN; uniform mediump sampler3D litT; uniform highp vec3 litInv, litMid, litHalf; uniform sampler2D litMap; uniform highp usampler2D litCol; uniform float litOn, litMin; uniform sampler2D litFade; uniform vec3 litSky; uniform highp vec4 litAir; uniform float litEnd, litNew, litSoft;\n`;
/** свет неба по столбцу в клетке lq: lw */
const COLUMN = (at: string) => `ivec3 lq = ${at}; uvec4 lh = texelFetch(litCol, lq.xz & (textureSize(litCol, 0).x - 1), 0); int l0 = int(lh.r | (lh.g & 3u) << 8) + int(litMin), ld = lq.y >= l0 ? 15 - max(0, l0 + int(lh.b) - lq.y) : int(lh.g >> 2) - max(0, l0 - int(lh.a) - lq.y); mediump vec4 lw = vec4(float(clamp(ld, 0, 15)) / 15., 0., 1., 1.);`;
/** свет в точке vLit: lc — цвет таблицы, lk — он же в линейном; src — с подвижными источниками (look.src).
 *  Они первыми: пока считается цикл, в запасе держим мало чисел. Если их много, видеокарта Mali ведёт вдвое меньше точек сразу (больше 32 регистров) — так и было до 2026-12-30 */
const LIGHT = (corners: boolean, src = true) => `
  highp vec3 lp = vLit.xyz;${src ? ` mediump float lsrc = 0.; highp vec3 lb = lp - litBall.xyz; if (dot(lb, lb) < litBall.w) for (int i = 0; i < litN; i++) { highp vec3 ld = litSrc[i].xyz - lp; lsrc = max(lsrc, litSrc[i].w - (length(ld) + 2. * max(0., -dot(ld, vLitN))) / 15.); } // каждый блок пути — на 1 слабее, как свет блоков; за угол свет идёт в обход — втрое слабее` : ''}
  highp vec3 lo = abs(lp - litMid) - litHalf; float lf = max(lo.x, max(lo.y, lo.z)); mediump vec4 lt;
  if (lf < 0.) lt = textureLod(litT, ((lp + .5) * litInv).xzy, 0.); // слои картинки лежат по высоте: земля под ногами — в одном слое, соседние точки экрана читают соседние точки памяти
  if (lf > -12.) { ${COLUMN('ivec3(floor(lp + .5))')}
    lt = lf < 0. ? mix(lt, lw, smoothstep(-12., 0., lf)) : lw; } // (вода над дном считается и под уступом) дальше окна — по столбцу (litCols.ts): открытое небо, тень под навесом, ниже — темнее; в глубине воды и под землёй темнеет так же, а не «открытое небо»
  mediump vec2 lv = min(lt.gr / max(lt.b, .07), 1.);${src ? ' lv.x = max(lv.x, lsrc);' : ''}
  mediump vec4 lc = texture2D(litMap, lv * .9375 + .03125); mediump vec3 lk = lc.rgb${corners ? ' * mix(1., .2 + .8 * lt.a, litSoft)' : ''}; lk *= lk * (.8 + .2 * lk); // цвет таблицы — для экрана, а считает three.js в линейном`;
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('smoothstep( fogNear, fogFar, vFogDepth )', 'clamp((vFogDepth - fogNear) / (fogFar - fogNear), 0., 1.)'); // дымка игры растёт ровно
/** сколько дымки в точке d от камеры: до воздуха — по прямой, до края дальности — цилиндром (fog_cylindrical_distance) */
const THICK = (d: string) => `max(clamp((length(${d}) - litAir.x) * litAir.y, 0., 1.), clamp((max(length((${d}).xz), abs((${d}).y)) - litAir.z) * litAir.w, 0., 1.))`;
/** край дальности: чётко почти до конца, туман — в последней десятой части, от 4 до 64 блоков */
export const edgeOf = (far: number): [number, number] => [far - Math.max(4, Math.min(64, far / 10)), far];
/** дымка в точке vLit: цвет неба за ней и сколько её; новый кусок проступает из неё же */
const HAZE = (at = 'floor(vLit.xz + .5)', thick = THICK('vLit.xyz - cameraPosition'), from = 'vLit.xyz - cameraPosition', when = 'litOn > 0. && vLitH < .5') => `
  vec4 haze = vec4(fogColor, ${thick});
  if (${when}) { highp vec3 fd = ${from}; if (fd.y > 0.) { float fh = length(fd.xz); if (fd.y * 32. > fh) haze.rgb = mix(litSky, fogColor, min((16. + 15.504 * fh / fd.y) / litEnd, 1.)); } /* ниже горизонта — просто дымка */
    if (litNew > 0.) { highp vec2 fp = ${at}; float ft = texelFetch(litFade, (ivec2(fp) >> 6) & ${RING - 1}, 0).r;
    if (ft < 1.) { float far = distance(floor(fp / 16.) * 16. + 8., cameraPosition.xz) - distance(floor(fp / 64.) * 64. + 32., cameraPosition.xz); // −34…34: ближний участок — первым
      float fk = clamp((ft * 1.8 - clamp(far / 68. + .5, 0., 1.) * 1.05) / .75, 0., 1.); haze.a = 1. - (1. - haze.a) * fk * fk * fk * (fk * (fk * 6. - 15.) + 10.); } } }`;
/** вписать свет в шейдер. Своя onBeforeCompile у материала — вызвать в ней; corners — затенять углы (кубы) */
export function litPatch(s: any, r: unknown, corners = false) {
  if (r !== main) return; const { none: _, ...u } = lit; Object.assign(s.uniforms, u);
  s.vertexShader = 'varying highp vec4 vLit; varying float vLitH; varying vec3 vLitN; uniform vec4 litAt; uniform float litHell;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
{ vec4 lp = vec4(transformed, 1.); vec3 ln = objectNormal;
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
#endif
  ln = normalize(mat3(modelMatrix) * ln); vLitH = litAt.w; vLitN = ln * (1. - litAt.w); vec3 n2 = ln * ln; vLit = vec4(mix((modelMatrix * lp).xyz + ln * .5, litAt.xyz, litAt.w), pow(n2.x * .6 + n2.y * mix((3. + ln.y) * .25, .9, litHell) + n2.z * .8, 2.2)); }`);
  s.fragmentShader = 'varying highp vec4 vLit; varying float vLitH; varying vec3 vLitN; uniform float litHell;\n' + UNI + s.fragmentShader.replace('#include <opaque_fragment>', `if (litOn > 0.) {${LIGHT(corners)}
  vec3 le = totalEmissiveRadiance; mediump vec3 seen = toCurve(mix(diffuseColor.rgb * vLit.w, outgoingLight - le, lc.a)) * lc.rgb${corners ? ' * mix(1., .2 + .8 * lt.a, litSoft)' : ''}; // свет — умножением в цвете экрана, как в игре и у земли (lay)
  outgoingLight = mix(outgoingLight, mix(pow((seen + .055) / 1.055, vec3(2.4)), seen / 12.92, vec3(lessThan(seen, vec3(.04045)))) + le, litOn); }
#include <opaque_fragment>`).replace('#include <fog_fragment>', `
#ifdef USE_FOG
${HAZE()}
  gl_FragColor.rgb = mix(gl_FragColor.rgb, haze.rgb, haze.a);
#endif`);
}
/** То же дешевле — для блоков (texarr.ts), после litPatch.
 *  ЗЕМЛЯ: вершина передаёт только картинку, тон и сторону, а свет и дымку считает точка. Раньше было наоборот — «у грани всё одно, посчитаем в вершинах», — но граней на экране сотни тысяч, и на Mali дорого именно то, что вершины считают и передают:
 *  Redmi, стоя: точка без света и дымки — 56 FPS, она же, но вершины считают всё, — 39,5, как и весь расчёт; сам расчёт точки почти ничего не стоит (отчёт 2026-12-30, 17:27).
 *  soft — трава и пышная листва: свет — в вершинах, дымка — в точке. Листики лежат в несколько слоёв, и на каждый — прозрачный тоже — шёл полный расчёт: треть кадра (замер 2026-12-26). С тенями — прежний шейдер: тень своя у каждой точки */
export function litCheap(s: any, r: unknown, soft: boolean, corners: boolean, flip: boolean, /** полупрозрачное: вода, лёд, стекло */ clear: boolean, /** тон — только там, где картинка непрозрачна (texarr.ts, bothTints) */ both: boolean) {
  if (r !== main) return; const has = (k: string) => look.off.includes(k), dry = !soft && !clear, src = look.src || has('l'), at = s.fragmentShader.indexOf('void main()'), old = s.fragmentShader.slice(at) as string;
  /** трава, цветы, факелы — тают вдали (thin.ts, thinDeco) */ const weed = soft && !corners;
  const V = `flat varying highp uint vTag;${soft ? ' varying mediump vec3 vLam;' : ''}\n`, W0 = `
{ vec4 lp = vec4(transformed, 1.); vec3 ln = objectNormal;
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
#endif
  ${weed ? 'uint tag = uint(vc.w) >> 4 << 13;' : `ln = normalize(mat3(modelMatrix) * ln); vec3 la = abs(ln); uvec3 b = uvec3(ln * 15. + 15.5); uint tag = (la.x > .999 ? ln.x > 0. ? 0u : 1u : la.y > .999 ? ln.y > 0. ? 2u : 3u : la.z > .999 ? ln.z > 0. ? 4u : 5u : 6u | b.x << 3 | b.y << 8 | b.z << 13) << 13;`} vTag = uint(vLayer + .5) | tag; // сторона блока 0…5; косая грань — 6 и её нормаль, по 5 бит на ось
  ${soft ? '' : `vColor = vc.rgb / 255.${both ? ' - 1.' : ''};`} }`; // тон — в цвете экрана, как и свет (lay)
  /** ТОЧКА САМА УЗНАЁТ, ГДЕ ОНА: место на экране даёт луч взгляда, глубина (gl_FragCoord.w) — сколько по нему пройти. Каждое число, которое вершины передают точкам, на Mali дорого, хотя сам расчёт дёшев (Redmi, отчёты 2026-12-30, 17:27 и 19:16) */
  const POS = `highp vec3 vDir = (litRay[0] * gl_FragCoord.x + litRay[1] * gl_FragCoord.y + litRay[2]) / gl_FragCoord.w; float vLayer = float(vTag & 8191u);${weed ? ` float vThin = max(thinAll, clamp((${NEAR}. + ${FAR - NEAR}. * float((vTag >> 13) + 1u) / 16. - length(vDir)) / ${FADE}., 0., 1.));` : ''}\n`;
  // Точка экрана: картинка, свет, дымка. mediump — числа вдвое короче: видеокарта телефона считает их парами. Картинка — как есть, в цвете экрана (texarr.ts, RAW)
  const head = old.slice(0, old.indexOf('#include <alphahash_fragment>')).replace('#include <color_fragment>', '').replace(RAW, '').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4(1.);').replace(/vec4 (tc|diffuseColor) =/g, 'mediump vec4 $1 =').replace('{', '{\n' + POS);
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
  vLam = pow(vLam * vColor, vec3(1. / 2.2)); }`}${W0}
#endif`);
  else s.vertexShader = s.vertexShader.replace('void main()', `#ifndef USE_SHADOWMAP\n${V}#endif\nvoid main()`).replace('#include <fog_vertex>', `#include <fog_vertex>
#ifndef USE_SHADOWMAP${W0}
#endif`);
  // Порядок важен: сначала дымка (от неё остаётся один цвет), потом свет — чтобы разом держать как можно меньше чисел (LIGHT)
  const FOG = `mediump vec4 vHaze = vec4(0.);
#if defined(USE_FOG) && ${dry && has('h') || soft && has('w') ? 0 : 1}
  { mediump float thick = ${THICK('vDir')}; if (thick > 0. || litNew > 0.) { ${HAZE(soft ? 'floor(vDir.xz + cameraPosition.xz + .5)' : 'floor((toCell / litInv + vDir).xz - (side < 6u ? vec2(float(side == 0u) - float(side == 1u), float(side == 4u) - float(side == 5u)) : vLitN.xz))' /* клетка самой грани, а не та, куда она смотрит */, 'thick', 'vDir', 'litOn > 0.')}
  vHaze = haze; } } // ближе начала дымки её нет
#endif`;
  const BODY = soft ? `${FOG}
  mediump vec3 glow = vLam;` : `uint side = vTag >> 13 & 7u; highp vec3 toCell, vLitN = vec3(0.); float tileAt = 0.;
  if (side < 6u) { toCell = litSide[side].xyz; tileAt = litSide[side].w; ${src ? 'vLitN = vec3(side < 2u, side > 1u && side < 4u, side > 3u) * ((side & 1u) > 0u ? -1. : 1.);' : ''} }
  else { vLitN = normalize(vec3(uvec3(vTag >> 16, vTag >> 21, vTag >> 26) & 31u) - 15.); toCell = (cameraPosition + vLitN * .5 + .5) * litInv; } // косая: рельсы на подъёме, рычаг, склон воды
  ${flip ? 'if (side < 6u && (side < 2u ? vDir.x : side < 4u ? vDir.y : vDir.z) * ((side & 1u) > 0u ? -1. : 1.) > 0.) tileAt = float(side == 2u ? 6u : side == 3u ? 7u : side ^ 1u) * .125 + .00390625; // смотрим с изнанки' : ''}
  ${FOG}
  mediump vec2 lv = vec2(0., 1.); mediump float shade = 1.;
  ${dry && has('m') ? '' : `if (litOn > 0.) { highp vec3 lc = vDir * litInv + toCell, lo = abs(vDir - litRel) - litHalf; float lf = max(lo.x, max(lo.y, lo.z)); mediump vec4 lt;
  if (lf < -12.5) lt = textureLod(litT, lc.xzy, 0.); // слои картинки лежат по высоте: земля под ногами — в одном слое, соседние точки экрана читают соседние точки памяти
  else { highp vec3 lp = lc / litInv; ${COLUMN('ivec3(floor(lp))')} lo = abs(lp - litMid - .5) - litHalf; lf = max(lo.x, max(lo.y, lo.z)); lt = lw; if (lf < 0.) lt = mix(textureLod(litT, lc.xzy, 0.), lw, smoothstep(-12., 0., lf)); } // у края окна и за ним — по столбцу, как в LIGHT
  lv = min(lt.gr / max(lt.b, .07), 1.); shade = lt.a;
  ${src ? `highp vec3 ls = lc / litInv - .5, lb = ls - litBall.xyz; if (dot(lb, lb) < litBall.w) for (int i = 0; i < litN; i++) { highp vec3 ld = litSrc[i].xyz - ls; lv.x = max(lv.x, litSrc[i].w - (length(ld) + 2. * max(0., -dot(ld, vLitN))) / 15.); }` : ''} }`}
  mediump vec3 glow; if (side < 6u) glow = texture(litTile, vec2(lv.x * .1171875 + tileAt, lv.y * .9375 + .03125)).rgb * (litAo.x + ${corners ? 'shade * (litAo.y + shade * litAo.z)' : 'litAo.y + litAo.z'});
  else { highp vec3 lam = ambientLightColor, en = mat3(viewMatrix) * vLitN; ${flip ? 'if (dot(vLitN, vDir) > 0.) en = -en;' : ''}${LAM}
    lam *= RECIPROCAL_PI; mediump vec3 n2 = vLitN * vLitN; mediump vec4 lc = texture(litMap, lv * .9375 + .03125); mediump vec3 lk = lc.rgb${corners ? ' * mix(1., .2 + .8 * shade, litSoft)' : ''}; lk *= lk * (.8 + .2 * lk);
    glow = pow(mix(lam, mix(vec3(pow(n2.x * .6 + n2.y * mix((3. + vLitN.y) * .25, .9, litHell) + n2.z * .8, 2.2)), lam, lc.a) * lk, litOn), vec3(1. / 2.2)); }
  glow *= ${both ? '1. + diffuseColor.a * vColor' : 'vColor'};`;
  const pic = dry && has('o') ? 'vec3(1.)' : dry && has('p') ? 'diffuseColor.rgb' : '';
  s.fragmentShader = s.fragmentShader.slice(0, at).replace('#include <color_pars_fragment>', 'varying mediump vec3 vColor;') + '#ifndef USE_SHADOWMAP\n' + V + 'uniform highp vec3 litRay[3], litRel; uniform highp vec4 litSide[6]; uniform mediump vec3 litAo; uniform sampler2D litTile; uniform float thinAll;\n' + (dry && has('o') ? head.replace(/mediump vec4 tc = [^;]*;/, 'mediump vec4 tc = vec4(1.);') : head) + (pic ? `gl_FragColor = vec4(${pic}, 1.);` : BODY + `\n  gl_FragColor = vec4(mix(diffuseColor.rgb * glow, vHaze.rgb, vHaze.a), ${clear ? 'diffuseColor.a' : '1.'});`) + '\n}\n#else\n' + old + '\n#endif';
  for (const k of ['vertexShader', 'fragmentShader']) s[k] = s[k].replace('varying vec3 vLitN;', 'flat varying mediump vec3 vLitN;');
}
/** Картинки блоков лежат в цвете экрана, без пометки sRGB: земле перевод не нужен (lay), остальным — вот он, точный */
export const RAW = 'tc.rgb = mix(pow((tc.rgb + .055) / 1.055, vec3(2.4)), tc.rgb / 12.92, vec3(lessThan(tc.rgb, vec3(.04045))));';
/** ЛИНЕЙНЫЙ ЦВЕТ → sRGB. Корень на канал и многочлен от него; в темноте — прямая, как в самом sRGB. От точного отличается меньше чем на 0,2 ступени из 255 — прежние три корня давали 0,4, а корни у видеокарты телефона самые дорогие действия:
 *  кадр Redmi держит расчёт точек — вчетверо меньше чёткость, и земля почти ничего не стоит (отчёт 2026-12-30). Им же красит three.js: небо, облака, мобы (там были степени) */
const CURVE = (c: string, f: string) => `mediump vec3 ${f}(mediump vec3 ${c}) { mediump vec3 s = sqrt(clamp(${c}, 0., 1.)); return mix(((((-.2996948 * s + .8205972) * s - .9281143) * s + 1.443111) * s - .0366019), ${c} * 12.92, vec3(lessThan(${c}, vec3(.0035)))); }\n`;
/** как собирать шейдер земли. src — светит ли рядом что-нибудь подвижное (факел в руке, горящий моб): цикл по источникам — 40 % действий точки, и шейдер без него собирается отдельно (texarr.ts, shining).
 *  off — для проверки скорости (deep.ts): p — точка земли без света, дымки и перевода цвета, o — ещё и без картинки, h — без дымки, m — без света клеток, l — цикл по источникам всегда. У растений: w — без света и дымки, d — без вырезов */ export const look = { off: '', src: false };
{ const c = THREE.ShaderChunk as any, was = c.colorspace_pars_fragment as string, now = was.replace(/vec4 sRGBTransferOETF\( in vec4 value \) \{[^}]*\}/, CURVE('c', 'toCurve') + 'vec4 sRGBTransferOETF( in vec4 value ) { return vec4( toCurve( value.rgb ), value.a ); }'); if (now === was) console.warn('sRGB: в three.js другая функция'); c.colorspace_pars_fragment = now; }
// обычные материалы берут свет сами; у кого своя onBeforeCompile (массив текстур, таблички, переливание, тающий дракон) — зовут litPatch
THREE.MeshLambertMaterial.prototype.onBeforeCompile = function (s: any, r: any) { litPatch(s, r); };
THREE.MeshLambertMaterial.prototype.customProgramCacheKey = () => 'lit';
