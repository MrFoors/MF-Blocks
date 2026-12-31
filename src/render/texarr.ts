import * as THREE from 'three';
import { noteErr } from '../core/assets/mc.ts';
import { cutoutMips } from '../core/assets/mips.ts';
import { litCheap, litPatch, look, RAW } from './lit.ts';
import { LUSH, LUSH_BOTH, LUSH_NEAR, thinDeco, thinTwig } from './thin.ts';

// ─── МАССИВ ТЕКСТУР ──────────────────────────────────────────────────────
// Куски мира рисуются не «по материалу на каждую текстуру» (сотни команд видеокарте на кусок), а из массивов текстур:
// все текстуры одного размера — слои одной DataArrayTexture, слой — у каждой вершины. Повтор текстуры на склеенной полосе
// работает сам (у каждого слоя свой wrap), мип-карты — свои у слоя, без кровотечения соседей, как в атласе.
// Тон (трава, листва, вода, флаги) — цветом вершин. Итог: на кусок — по команде на класс прозрачности, а не на текстуру.
type Arr = { size: number, n: number, cap: number, data: Uint8Array, tex: THREE.DataArrayTexture, uni: { value: THREE.DataArrayTexture }, layers: Map<THREE.Texture, number>, leaves: Map<THREE.Texture, number>, /** слои с анимацией */ live: Map<number, THREE.Texture>, /** анимации, чьи кадры лежат в видеокарте все сразу (seat) */ seats: Map<THREE.Texture, Seat>, /** какой слой сейчас показать: место → слой */ now: { value: Float32Array }, /** уменьшенные копии всех слоёв, по уровням (вдвое, вчетверо…) */ mips: Uint8Array[], /** сколько слоёв у набора в видеокарте */ room: number, /** следующий, побольше: заводится по уровню за кадр (flushArr) */ next: { tex: THREE.DataArrayTexture, room: number, m: number, late: Set<number> } | null, todo: number[], anim: Map<number, { data: Uint8Array }[]>, /** картинки с анимацией — отдельным маленьким набором */ an: Arr | null };
type Mip = { data: Uint8Array };
/** место анимации: с какого слоя начинается каждый шаг её расписания и на сколько ступенек он разбит */ type Seat = { n: number, at: number[], k: number[] };
const arrs = new Map<number, Arr>();
const make = (size: number, cap: number, data: Uint8Array) => { const t = new THREE.DataArrayTexture(data as any, size, size, cap); t.anisotropy = 0; return t; }; // без пометки needsUpdate: место в видеокарте заводим сами (born)
/** МЕСТО ПОД НАБОР. На Mali оно стоит времени, и цена растёт как квадрат числа слоёв: texStorage3D 16×16 с копиями — 256 слоёв 60 мс, 512 — 420, 1024 — 2009, 2048 — 8410; texImage3D по уровням — 512 за 214, 1024 за 800 (Redmi, 2026-12-31).
 *  Раньше набор анимаций дорастал до 512 посреди полёта, и видеокарта замирала на 0,5–0,9 с. Поэтому место — сразу с запасом, уменьшенные копии считаем сами (shrink), а расти — заранее и по уровню за кадр */
function born(r: THREE.WebGLRenderer, t: THREE.DataArrayTexture) {
  const gl = r.getContext() as WebGL2RenderingContext, T = gl.TEXTURE_2D_ARRAY, p = r.properties.get(t) as any; p.__webglTexture = gl.createTexture(); r.state.bindTexture(T, p.__webglTexture);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR]]) gl.texParameteri(T, k, v); // без пометки sRGB: земля берёт картинку в цвете экрана (lit.ts, lay)
}
const plain = (gl: WebGL2RenderingContext) => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); };
/** уровень m целиком: 0 — сами картинки */
function level(gl: WebGL2RenderingContext, a: Arr, m: number, room: number) { const s = a.size >> m; gl.texImage3D(gl.TEXTURE_2D_ARRAY, m, gl.RGBA8, s, s, room, 0, gl.RGBA, gl.UNSIGNED_BYTE, (m ? a.mips[m - 1] : a.data).subarray(0, room * s * s * 4)); }
// слой текстуры (пиксели — строки снизу вверх, как у texture() в mc.ts); новая — копируется в массив своего размера
/** прозрачные точки с цветом (у пака листвы — белые) подмешиваются в мип-карты: вдали по листве шли белёсые полоски. Красим их средним цветом картинки; чёрные, как у игры, не трогаем */
function unbleach(d: Uint8Array) {
  const c = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { n++; for (let k = 0; k < 3; k++) c[k] += d[i + k]; }
  if (n) for (let i = 0; i < d.length; i += 4) if (!d[i + 3] && d[i] + d[i + 1] + d[i + 2]) for (let k = 0; k < 3; k++) d[i + k] = c[k] / n;
}
/** место под уменьшенные копии cap слоёв; was — прежние остаются */
const smaller = (size: number, cap: number, was: Uint8Array[] = []) => { const o: Uint8Array[] = []; for (let s = size >> 1; s >= 1; s >>= 1) { const d = new Uint8Array(s * s * 4 * cap); if (was[o.length]) d.set(was[o.length]); o.push(d); } return o; };
/** копии слоя l: готовые (lv, с самой картинкой первой), а каких нет — каждая вдвое меньше прежней */
function shrink(a: Arr, l: number, lv: { data: Uint8Array }[] = []) { let d = a.data.subarray(l * a.size * a.size * 4, (l + 1) * a.size * a.size * 4); for (let m = 1, s = a.size >> 1; s >= 1; m++, s >>= 1) { d = lv[m] ? lv[m].data.subarray(0, s * s * 4) : half(d, s); a.mips[m - 1].set(d, l * s * s * 4); } }
const fresh = (size: number, cap: number): Arr => { const data = new Uint8Array(size * size * 4 * cap), tex = make(size, cap, data); return { size, n: 0, cap, data, tex, uni: { value: tex }, layers: new Map(), leaves: new Map(), live: new Map(), seats: new Map(), now: { value: new Float32Array(SEATS) }, mips: smaller(size, cap), room: 0, next: null, todo: [], anim: new Map(), an: null }; };
/** АНИМАЦИИ — ОТДЕЛЬНО. Вода, лава и огонь меняют картинку на ходу, а видеокарта в это время ещё рисует прошлый кадр из того же набора: на Mali запись нескольких килобайт в общий набор стоила 10–15 мс — похоже, он копируется целиком (Redmi, 4 картинки, 2026-12-27). Теперь пишем в набор из одних анимаций, он в сотню раз меньше.
 *  Номер слоя с ANIM и дальше — слой в нём */
const ANIM = 3584, /** мест под анимации в одном массиве: их номера слоёв — в uniform вершинного шейдера */ SEATS = 128; const all = () => [...arrs.values()].flatMap(a => [a, a.an!]);
function arrOf(size: number) {
  /** запас — и картинкам, и кадрам анимаций: в пути через пять биомов набралось 298 и 315 штук 16×16; крупнее — меньше, но не меньше восьми */ const cap = Math.max(8, Math.min(512, (1 << 19) / (size * size * 4) | 0));
  let a = arrs.get(size); if (!a) { a = fresh(size, cap); a.an = fresh(size, cap); arrs.set(size, a); } return a;
}
/** картинка крупнее в k раз, точка в точку */
function enlarge(d: Uint8Array, w: number, k: number) { const W = w * k, s = new Uint32Array(d.buffer, d.byteOffset, w * w), o = new Uint32Array(W * W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) o[y * W + x] = s[(y / k | 0) * w + (x / k | 0)]; return new Uint8Array(o.buffer); }
const LAYERS = ANIM; // в вершине под номер слоя 12 бит, старшие 512 — анимации
function widen(a: Arr, need = a.n + 1) { // места на странице нет — вдвое больше; в видеокарте — flushArr
  if (need <= a.cap) return; const cap = Math.max(need, a.cap * 2), data = new Uint8Array(a.size * a.size * 4 * cap); data.set(a.data); a.cap = cap; a.data = data; a.mips = smaller(a.size, cap, a.mips);
}
/** ВСЕ КАДРЫ — В ВИДЕОКАРТЕ. Раньше каждый новый кадр воды и огня записывался поверх прежнего, а видеокарта в это время ещё рисовала прошлый кадр из того же набора: на Mali это 8–13 мс (замеры 2026-12-29, стоя 49 → 56 FPS с замершими картинками).
 *  Теперь меняется только номер слоя. Плавные (interpolate) — ступеньками между соседними кадрами: по тикам, но не больше восьми. Очень большие картинки из ресурспаков — по-старому, записью (at пустой) */
function seat(a: Arr, t: THREE.Texture) {
  const an = a.an!, m = t.userData.anim, seq = m.seq as { i: number, t: number }[], s: Seat = { n: a.seats.size, at: [], k: [] }, w = (t as any).image.width; a.seats.set(t, s);
  const steps = (q: number) => m.interp ? Math.max(1, Math.min(8, seq[q].t)) : 1, name = (q: number) => m.interp ? seq[q].i + '>' + seq[(q + 1) % seq.length].i + '/' + steps(q) : seq[q].i + '', have = new Map<string, number>(); let need = 0; seq.forEach((_, q) => { if (!have.has(name(q))) { have.set(name(q), -1); need += steps(q); } });
  const add = (lv: Mip[]) => { widen(an); const l = an.n++, big = grown(an, w, lv); an.data.set(big[0].data.subarray(0, an.size * an.size * 4), l * an.size * an.size * 4); an.anim.set(l, big); return l; };
  if (need * a.size * a.size * 4 > 4 << 20 || an.n + need > 2048) { a.now.value[s.n] = add(m.frames.get(seq[m.at].i)); return; }
  seq.forEach((_, q) => { const k = steps(q), key = name(q); let l = have.get(key)!; if (l < 0) { const x: Mip[] = m.frames.get(seq[q].i), y: Mip[] = m.frames.get(seq[(q + 1) % seq.length].i); for (let i = 0; i < k; i++) { const v = add(i ? blend(t, x, y, i / k) : x); if (!i) have.set(key, l = v); } } s.at.push(l); s.k.push(k); });
  turn(t);
}
/** смесь двух кадров, со своими мип-картами */
export function blend(t: THREE.Texture, x: Mip[], y: Mip[], p: number): Mip[] { const s = x[0].data, d = y[0].data, b = new Uint8Array(s.length), { width, height } = (t as any).image; for (let i = 0; i < s.length; i++) b[i] = s[i] + (d[i] - s[i]) * p; return cutoutMips(b, width, height, t.userData.alpha === 1); }
/** показать нынешний кадр сменой номера. false — где-то её кадры лежат не все, нужно записать (animLayer) */
export function turn(t: THREE.Texture): boolean {
  const m = t.userData.anim; let all = true; for (const a of arrs.values()) { if (!a.layers.has(t)) continue; const s = a.seats.get(t); if (s?.at.length) a.now.value[s.n] = s.at[m.at] + Math.floor(m.sub * s.k[m.at] / m.seq[m.at].t); else all = false; } return all;
}
/** мип-карты для массива крупнее картинки */ const grown = (a: Arr, w: number, lv: Mip[]) => { const base = lv[0].data; for (let k = 2; w * k <= a.size; k *= 2) lv = [{ data: enlarge(base, w, k) }, ...lv]; return lv; };
function put(a: Arr, t: THREE.Texture): number { // новый слой с картинкой t
  if (a.an && t.userData.anim && a.seats.size < SEATS) { const l = ANIM + a.seats.size; seat(a, t); a.live.set(l, t); return l; }
  widen(a); if (a.n === LAYERS) { noteErr('texture layers'); return 0; } const l = a.n++, px = a.size * a.size * 4, d = a.data.subarray(l * px, (l + 1) * px); const im = (t as any).image; d.set(im.width === a.size ? im.data.subarray(0, px) : enlarge(im.data, im.width, a.size / im.width)); if (t.userData.anim) a.live.set(l, t); if (t.userData.alpha === 1) unbleach(d); a.todo.push(l); // в видеокарту — в flushArr, только новые слои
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
export function animLayer(t: THREE.Texture, levels: Mip[]) {
  const w = (t as any).image.width; for (const a0 of arrs.values()) { let l = a0.layers.get(t), a = a0; if (l === undefined) continue; const s = a0.seats.get(t); if (s) { if (s.at.length) continue; l = a0.now.value[s.n]; a = a0.an!; }
    const lv = grown(a, w, levels), px = a.size * a.size * 4; a.data.set(lv[0].data.subarray(0, px), l * px); a.anim.set(l, lv); }
}
/** анимированные картинки — отправить те же ещё раз: сколько стоит сама отправка (deep.ts); сколько их */
export function animAgain(r: THREE.WebGLRenderer) { let n = 0; for (const a0 of arrs.values()) for (const [t, l0] of a0.layers) if (live.has(t) && !a0.seats.get(t)?.at.length) { const s = a0.seats.get(t), a = s ? a0.an! : a0, l = s ? a0.now.value[s.n] : l0, lv: { data: Uint8Array }[] = [{ data: a.data.subarray(l * a.size * a.size * 4, (l + 1) * a.size * a.size * 4) }]; for (let s = a.size >> 1; s >= 1; s >>= 1) lv.push({ data: half(lv[lv.length - 1].data, s) }); a.anim.set(l, lv); n++; } flushArr(r); return n; }
/** картинка вдвое меньше — как generateMipmap у sRGB: среднее четырёх точек по яркости света, а не по числам */
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), srgb = (v: number) => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
function half(d: Uint8Array, s: number) { const o = new Uint8Array(s * s * 4), w = s * 2; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = (y * 2 * w + x * 2) * 4, j = i + w * 4, k = (y * s + x) * 4; for (let c = 0; c < 3; c++) o[k + c] = srgb((LIN[d[i + c]] + LIN[d[i + 4 + c]] + LIN[d[j + c]] + LIN[d[j + 4 + c]]) / 4); o[k + 3] = Math.round((d[i + 3] + d[i + 7] + d[j + 3] + d[j + 7]) / 4); } return o; }
// перед кадром: новые слои — только их (texSubImage3D), а не весь массив заново (раньше каждый новый блок в кадре
// перезаливал все текстуры и пересчитывал мип-карты — на телефоне это рывок). Массив ещё не в видеокарте — целиком
/** анимированные картинки, что сейчас на экране в кусках мира (cull.ts): остальные не пишем */ export const live = new Set<THREE.Texture>();
/** СГЛАЖИВАНИЕ ПОД УГЛОМ: до стольких чтений картинки на точку экрана — вдали земля чётче. В игре (textureFiltering) по умолчанию выключено; у нас было 8 всем, и на телефоне за это платила каждая точка дальней земли */
export const askew = { k: 8, /** сколько уменьшенных копий картинки брать вдали (mipmapLevels) */ mips: 4 };
const levels = new WeakMap<object, number>();
export function flushArr(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext, { k, mips } = askew;
  for (const a of all()) {
    if (!a.n) continue; const now = () => (r.properties.get(a.tex) as any).__webglTexture, px = (l: number, m: number) => l * (a.size >> m) ** 2 * 4, top = Math.log2(a.size);
    for (const l of a.todo) shrink(a, l); for (const [l, lv] of a.anim) shrink(a, l, lv); if (a.next) for (const l of [...a.todo, ...a.anim.keys()]) a.next.late.add(l);
    /** слой l со всеми копиями */ const send = (l: number) => { for (let m = 0; m <= top; m++) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, m, 0, 0, l, a.size >> m, a.size >> m, 1, gl.RGBA, gl.UNSIGNED_BYTE, (m ? a.mips[m - 1] : a.data).subarray(px(l, m), px(l + 1, m))); };
    if (!now()) { a.next = null; a.room = a.cap; a.tex = make(a.size, a.room, a.data); a.uni.value = a.tex; born(r, a.tex); plain(gl); for (let m = 0; m <= top; m++) level(gl, a, m, a.room); a.todo.length = 0; a.anim.clear(); }
    if (!a.next && a.n > a.room - Math.min(32, a.room >> 2)) { const room = Math.min(Math.max(LAYERS, a.n), Math.max(a.n, a.room) + Math.max(4, a.room >> 1)); if (room > a.room) { widen(a, room); a.next = { tex: make(a.size, room, a.data), room, m: 0, late: new Set() }; born(r, a.next.tex); } }
    for (const x = a.next; x && a.next;) { // место кончается: новый набор — по уровню за кадр, прежний пока работает; кончилось совсем — сразу
      r.state.bindTexture(gl.TEXTURE_2D_ARRAY, (r.properties.get(x.tex) as any).__webglTexture); plain(gl); level(gl, a, x.m++, x.room);
      if (x.m > top) { for (const l of x.late) send(l); gl.deleteTexture(now()); r.properties.remove(a.tex); a.tex = x.tex; a.uni.value = x.tex; a.room = x.room; a.next = null; a.todo.length = 0; a.anim.clear(); } else if (a.n <= a.room) break;
    }
    const p = now(); r.state.bindTexture(gl.TEXTURE_2D_ARRAY, p);
    if ((levels.get(p) ?? 1000) !== (mips < 4 ? mips : 1000)) { levels.set(p, mips < 4 ? mips : 1000); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, mips < 4 ? mips : 1000); }
    if (a.tex.anisotropy !== k) { a.tex.anisotropy = k; const e = r.extensions.get('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(k, r.capabilities.getMaxAnisotropy())); }
    if (!a.todo.length && !a.anim.size) continue; plain(gl); for (const l of [...a.todo, ...a.anim.keys()]) send(l); // новые слои и сменившиеся кадры — только они, а не весь массив
    a.todo.length = 0; a.anim.clear();
  }
}
/** сколько картинок в наборах и на сколько места: «16: 812 из 1024 + 130 из 512» */ export const arrStat = () => [...arrs.values()].filter(a => a.n || a.an!.n).map(a => `${a.size}: ${a.n} из ${a.room} + ${a.an!.n} из ${a.an!.room}`).join(', ');
// материалы: на массив × класс (непрозрачный / вырезанный / полупрозрачный × одна или две стороны) — как material() в mc.ts
const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); WHITE.needsUpdate = true; // карта-заглушка: чтобы шейдер считал uv
const PLACE = 'vp.xyz / 2048. - 8. + vec3(mod(vc.w, 4.) * 16., vn.w * 8., mod(floor(vc.w / 4.), 4.) * 16.) + vec3(mod(tile, 4.), 0., floor(tile / 4.)) * 64.';
const patch = (a: Arr) => (s: any) => {
  s.uniforms.mapArr = a.uni; s.uniforms.animArr = a.an!.uni; s.uniforms.animNow = a.now;
  s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', `#include <uv_pars_vertex>\nattribute vec4 vp, vc, vn; attribute vec2 vt; uniform vec4 animNow[${SEATS / 4}]; flat varying float vLayer;`)
    .replace('#include <uv_vertex>', 'vMapUv = vt / 2048.; float tile = floor(vp.w / 4096.); vLayer = vp.w - tile * 4096.; if (vLayer > ' + (ANIM - .5) + ') { int q = int(vLayer + .5) - ' + ANIM + '; vLayer = 4096. + animNow[q >> 2][q & 3]; }')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vn.xyz / 127.;')
    .replace('#include <color_vertex>', 'vec3 cs = vc.rgb / 255.; vColor = cs * (cs * (cs * .305306 + .682171) + .012523);')
    .replace('#include <begin_vertex>', `vec3 transformed = ${PLACE};`); // вершина куска сжата — см. chunks.ts, G
  s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', 'uniform mediump sampler2DArray mapArr, animArr; flat varying float vLayer;')
    .replace('#include <map_fragment>', `vec4 tc = vLayer > 4095.5 ? texture(animArr, vec3(vMapUv, vLayer - 4096.)) : texture(mapArr, vec3(vMapUv, vLayer));
#ifdef USE_ALPHATEST
  vec2 tp = vMapUv * vec2(textureSize(mapArr, 0).xy); // вдали мип-карты усредняют прозрачность — листва тает и мерцает; поднимаем её по уровню мипа
  tc.a *= 1. + .25 * max(0., .5 * log2(max(dot(dFdx(tp), dFdx(tp)), dot(dFdy(tp), dFdy(tp)))));
#endif
  ${RAW}
  diffuseColor *= tc;`);
};
/** бок дёрна: земля и трава одной картинкой, цвет биома — только траве; где красить — прозрачность (mc.ts, overlaid). У остальных сплошных картинок она полная — красится всё, как раньше */
function bothTints(s: any) {
  s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(1.), vColor, diffuseColor.a);');
}
/** ДВЕ ГРАНИ СПИНА К СПИНЕ — одной (chunks.ts, stampOf): у травы, папоротника, лианы в игре у каждой плоскости по грани с обеих сторон, и видеокарта считала вершины обеих, а рисовала одну. Смотрим сзади — нормаль и картинка поворачиваются
 *  к глазу, точь-в-точь как у второй грани; 16 в координате картинки — «сзади зеркально». Знак один у всех четырёх вершин: грань плоская */
function bothSides(s: any) {
  s.vertexShader = s.vertexShader.replace('vec3 objectNormal = vn.xyz / 127.;', `vec3 objectNormal = vn.xyz / 127.; bool behind = dot(objectNormal, cameraPosition - (modelMatrix * vec4(${PLACE}, 1.)).xyz) < 0.; if (behind) objectNormal = -objectNormal; if (vMapUv.x > 8.) { vMapUv.x -= 16.; if (behind) vMapUv.x = 1. - vMapUv.x; }`);
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;'); // уже повёрнута
}
/** Своя пышная листва: вдали и ребром к глазу (иначе листья вытягиваются в полоски) листики пропадают целыми точками картинки. Насколько — считаем в вершинах; свет — по грани блока, её номер в старших битах vc.w, самый старший — «вторая плоскость блока»: она тает раньше */
function thinLush(s: any) {
  s.vertexShader = 'varying float vThin;\n' + s.vertexShader.replace('vec3 objectNormal = vn.xyz / 127.;', `float fd = mod(floor(vc.w / 16.), 8.), lushTo = vc.w > 127.5 ? ${LUSH_BOTH}. : ${LUSH}.; vec3 objectNormal = vec3(fd < 2. ? 1. : 0., fd > 1. && fd < 4. ? 1. : 0., fd > 3. ? 1. : 0.) * (1. - 2. * mod(fd, 2.));`)
    .replace('#include <project_vertex>', `{ vec3 to = cameraPosition - (modelMatrix * vec4(transformed, 1.)).xyz; float td = length(to); vThin = clamp((lushTo - td) / (lushTo * .36), 0., 1.) * smoothstep(.04, .16, abs(dot(normalize(vn.xyz), to)) / td); }\n#include <project_vertex>
// плоскость у самых глаз закрывала бы полэкрана, а растаявшая вдали — ничего не даёт: обе целиком за экран, до точек. Чья она, все четыре вершины узнают одинаково: середина плоскости — середина блока (lushShape.ts)
{ vec2 lc = vt / 1024. - 1.; vec3 lb = floor((modelMatrix * vec4(transformed, 1.)).xyz - vec3(vn.z * lc.x, lc.y * 127., -vn.x * lc.x) / 127. + .5) - cameraPosition; float ld = dot(lb, lb); if (ld < ${(LUSH_NEAR ** 2).toFixed(4)} || ld > (lushTo + 1.5) * (lushTo + 1.5)) gl_Position = vec4(2., 2., 2., 1.); }`);
  s.fragmentShader = 'varying float vThin;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', `if (vThin < 1. && fract(52.9829189 * fract(dot(floor(fract(vMapUv) * vec2(textureSize(mapArr, 0).xy)), vec2(.06711056, .00583715)))) >= vThin) discard;
#include <alphatest_fragment>`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;'); // свет с обеих сторон одинаковый
}
/** лёд и цветное стекло видны только с лица (как в игре): изнанка уходит за экран целой гранью. Знак один у всех четырёх вершин — грань плоская */
const ONE = `#include <project_vertex>
if (mod(floor(vc.w / 16.), 2.) > .5 && dot(objectNormal, cameraPosition - (modelMatrix * vec4(transformed, 1.)).xyz) < 0.) gl_Position = vec4(2., 2., 2., 1.);`;
const mats = new Map<string, THREE.Material>();
/** рядом засветилось или погасло последнее подвижное (glow.ts): другой шейдер. Оба собраны заранее (chunks.ts, warm), здесь только смена */ export function shining(on: boolean) { if (on === look.src) return; look.src = on; for (const m of mats.values()) m.needsUpdate = true; }
/** шейдеры земли — заново, как велит look (deep.ts) */ export function relook(off = '') { look.off = off; for (const m of mats.values()) m.needsUpdate = true; }
export function arrMat(a: Arr, src: THREE.MeshLambertMaterial, kind: '' | 'twig' | 'lush' | 'deco' = '') { // twig — веточки, lush — своя пышная (lush.ts), deco — трава, цветы, факелы
  const alpha = src.transparent ? 2 : src.alphaTest > 0 ? 1 : 0, two = src.transparent || src.side === THREE.DoubleSide /* вода и лёд — одной сеткой: порядок полупрозрачного верен только внутри сетки, а между двумя его решала середина, и вода ложилась поверх льда (заметил пользователь 2026-12-26) */, k = a.size + '|' + alpha + '|' + two + '|' + kind;
  let m = mats.get(k) as THREE.MeshLambertMaterial;
  if (!m) {
    m = new THREE.MeshLambertMaterial({ map: WHITE, vertexColors: true, side: two ? THREE.DoubleSide : src.side, transparent: src.transparent, depthWrite: src.depthWrite, alphaTest: src.alphaTest,
      polygonOffset: src.polygonOffset, polygonOffsetFactor: src.polygonOffsetFactor, polygonOffsetUnits: src.polygonOffsetUnits });
    m.forceSinglePass = !!src.transparent; // полупрозрачное двустороннее — одним проходом: грани в общем порядке по удалённости (chunks.ts, sortTranslucent), как в игре
    m.onBeforeCompile = (s, r) => { patch(a)(s); if (src.transparent) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', ONE); if (kind === 'twig') thinTwig(s); if (kind === 'lush') thinLush(s); if (kind === 'deco') { thinDeco(s); if (two) bothSides(s); } if (kind === 'deco' && look.off.includes('d')) s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '').replace(/if \(vThin < 1\.[^;]*discard;/, ''); litPatch(s, r, kind !== 'deco'); litCheap(s, r, kind === 'deco' || kind === 'lush', kind !== 'deco', two && kind !== 'lush', src.transparent, !alpha); if (!alpha) bothTints(s); }; m.customProgramCacheKey = () => 'texarr' + kind + alpha + look.off + (look.src ? 's' : '');
    m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: WHITE, alphaTest: src.alphaTest || 0 }); // тень вырезанных (листва) — по их пикселям
    m.userData.depth.onBeforeCompile = patch(a); m.userData.depth.customProgramCacheKey = () => 'texarr-depth';
    mats.set(k, m); m.userData.live = a.live; m.userData.twig = kind === 'lush' ? () => m : () => arrMat(a, src, 'twig');
  }
  return m;
}
