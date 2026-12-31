// Окно света вокруг камеры: объёмная картинка по точке на клетку, повторяется по кругу — камера идёт, переписываются только новые коробки 16×16×16.
// Свет считает ядро (core/world/light.ts) и присылает: сразу весь, потом что сменилось. Правка блока переписывает несколько коробок, куски не пересобираются.
import * as THREE from 'three';
import { LightCopy, type Sent } from '../core/world/light.ts';
import { FLAG, info } from '../core/world/game.ts';
import { damp } from '../core/world/support.ts';
import { ck, ckXZ } from '../core/world/world.ts';
import { coreHooks, sendLight, world } from '../editor/edit.ts';
import { me } from '../client/item/item.ts';
import { SOLO } from '../client/state.ts';
import { early, lit, litColor } from './lit.ts';
import { cellsOf, profile, SOFT } from './litCols.ts';
import { bench, cam, controls, dist, frameHooks, gfx, hand, renderer, veiled } from './scene.ts';

const B = 16, H = 128, copy = new LightCopy(), buf = new Uint16Array(B * B * B);
let W = 0, tex: THREE.Data3DTexture | null = null, mid: number[] | null = null, got = false, on = false, last = 0;
let kinds = new Uint8Array(0); // состояния по номеру палитры: 1 — глухое, 2 — гасит свет (вода, листва); + 8 — гасит, но не жидкость (litCols.ts); + 4 — затеняет соседние углы (getShadeBrightness 0,2: полный куб — листва, лёд, слизь; стекло и решётки — нет)
const CLEAR = /(^|_)glass$|_grate$|^(barrier|structure_void|light)$/, OPEN = 0xf0ff; // небо 15, блоки 0, открыта, не затеняет
function learn() { const o = kinds.length, n = new Uint8Array(world.pal.length); n.set(kinds); kinds = n; for (let i = o; i < n.length; i++) { const d = damp(world.pal[i]); const s = world.pal[i], full = (info(s)?.flags ?? 0) & FLAG.collisionFull && !CLEAR.test(s.replace(/^minecraft:|\[.*/g, '')); kinds[i] = (d >= 15 ? 1 : d > 0 || /^minecraft:(water|bubble_column|kelp|seagrass|tall_seagrass)\b/.test(s) ? 2 : 0) | (full ? 4 : 0) | (d > 0 && d < 15 && !/^minecraft:(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b|waterlogged=true/.test(s) ? SOFT : 0); } }
const solid = (id: number) => { if (id >= kinds.length) learn(); return (kinds[id] & 3) === 1; }, dims = (id: number) => { if (id >= kinds.length) learn(); return (kinds[id] & 3) === 2; }, shades = (id: number) => { if (id >= kinds.length) learn(); return kinds[id] & 5; };
// Окно ходит по кругу: у коробки 16×16×16 своё место в картинке, и на каждом месте — ровно одна коробка окна. Поэтому «что переписать» — пометки по местам, без ключей-строк
let NW = 0, order: Int16Array = new Int16Array(0), left = 0, todo = new Uint8Array(0); const NH = H / B;
const cell = (x: number, y: number, z: number) => (y & NH - 1) * NW * NW + ((z % NW + NW) % NW) * NW + (x % NW + NW) % NW;
/** места от ближних к дальним: сдвиги от середины окна */
function rank() { const l: number[][] = [], r = NW / 2, h = NH / 2; for (let y = -h; y < h; y++) for (let z = -r; z < r; z++) for (let x = -r; x < r; x++) l.push([x, y, z]); l.sort((a, b) => a[0] ** 2 + a[1] ** 2 + a[2] ** 2 - b[0] ** 2 - b[1] ** 2 - b[2] ** 2); order = Int16Array.from(l.flat()); }
const flag = (i: number) => { if (!todo[i]) { todo[i] = 1; left++; } };

/** порядок в коробке: x, z, y — слоями по высоте, как в картинке (lit.ts, LIGHT). клетки: небо, блоки, открыта, не затеняет — по 4 бита; true — всё открытое небо */
function fill(x: number, y: number, z: number) {
  const c = world.chunks.get(ck(x >> 6, z >> 6)), at = (z & 63) << 6 | (x & 63), none = !c && world.endless; let same = !none; if (kinds.length < world.pal.length) learn(); const K = kinds;
  if (none) { buf.fill(0); return false; } // куска ещё нет — как глухой: в среднее не входит
  for (let h = 0; h < B; h++) { const l = copy.layer(x >> 6, z >> 6, y + h), ids = c?.layers.get(y + h), dark = y + h < world.min;
    if (!l && !ids && !dark) { buf.fill(OPEN, h * B * B, (h + 1) * B * B); continue; }
    for (let j = 0; j < B; j++) for (let i = 0, a = at + j * 64, o = (h * B + j) * B; i < B; i++, a++, o++) { const q = ids ? K[ids[a]] : 0, p = (dark ? 0 : l ? l[a] : 240) << 8 | ((q & 3) === 1 ? 0 : q & 4 ? 240 : 255); buf[o] = p; if (p !== OPEN) same = false; } }
  return same;
}
/** ДВЕ КАРТИНКИ, А НЕ ОДНА. Из картинки света видеокарта ещё рисует прошлый кадр, и запись одной коробки (8 КБ) стоит на Mali 5 мс и больше: похоже, копируется вся, 16 МБ. С анимациями блоков было то же, и отдельный набор помог (Redmi, полёт: 40,7 → 46,3 FPS, 2026-12-28).
 *  Поэтому пишем в ту, из которой сейчас никто не рисует, и меняем их местами: видеокарта дорисовала (метка idle) — копим, записали, поменяли. Второй тогда не хватает этих же коробок (owe) — получит перед следующей сменой. Свет от этого опаздывает на 2–3 кадра; сломал блок рукой — сразу, как раньше (putNow) */
type Box = { x: number, y: number, z: number, open: boolean, data: Uint16Array | null };
type Pic = { t: THREE.Data3DTexture, /** на этом месте чистое небо */ blank: Uint8Array };
let back: Pic | null = null, front: Pic | null = null, idle: WebGLSync | null = null, fresh = new Map<number, Box>(), owe = new Map<number, Box>(); const spare: Uint16Array[] = [];
function take(bx: number, by: number, bz: number): Box { const open = fill(bx * B, by * B, bz * B); let data: Uint16Array | null = null; if (!open) { data = spare.pop() ?? new Uint16Array(buf.length); data.set(buf); } return { x: bx, y: by, z: bz, open, data }; }
function send(to: Pic, i: number, b: Box) {
  if (b.open && to.blank[i]) return; to.blank[i] = b.open ? 1 : 0; // над землёй небо и небо: в картинке уже оно
  const gl = renderer.getContext() as WebGL2RenderingContext, m = (v: number, n: number) => ((v * B) % n + n) % n; renderer.state.bindTexture(gl.TEXTURE_3D, (renderer.properties.get(to.t) as any).__webglTexture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage3D(gl.TEXTURE_3D, 0, m(b.x, W), m(b.z, W), m(b.y, H), B, B, B, gl.RGBA, gl.UNSIGNED_SHORT_4_4_4_4, b.data ?? SKY); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}
const SKY = new Uint16Array(B * B * B).fill(OPEN), drop = (l: Map<number, Box>) => { for (const b of l.values()) if (b.data && spare.length < 256) spare.push(b.data); l.clear(); };
/** в ту картинку, что на экране; вторая получит вместе со всеми */
function putNow(bx: number, by: number, bz: number) { const i = cell(bx, by, bz), b = take(bx, by, bz); fresh.delete(i); send(front!, i, b); owe.set(i, b); }
/** накопленное — в свободную картинку, и поменять их */
function swap() {
  if (!fresh.size || !front || !back) return; const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!lit.litOn.value) { for (const [i, b] of fresh) { send(front, i, b); send(back, i, b); } drop(fresh); return; } // темноты ещё нет, картинку никто не видит: сразу в обе
  if (idle) { if (gl.getSyncParameter(idle, gl.SYNC_STATUS) !== gl.SIGNALED) return; gl.deleteSync(idle); }
  for (const [i, b] of owe) if (!fresh.has(i)) send(back, i, b); for (const [i, b] of fresh) send(back, i, b);
  const f = front; front = back; back = f; tex = front.t; lit.litT.value = tex; drop(owe); const o = owe; owe = fresh; fresh = o; idle = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
}
const forget = () => { front?.t.dispose(); back?.t.dispose(); front = back = tex = null; idle = null; drop(fresh); drop(owe); W = 0; };
const inside = (bx: number, by: number, bz: number, c = mid) => !!c && bx >= c[0] - W / 2 / B && bx < c[0] + W / 2 / B && by >= c[1] - H / 2 / B && by < c[1] + H / 2 / B && bz >= c[2] - W / 2 / B && bz < c[2] + W / 2 / B;
const want = (x: number, y: number, z: number) => { const a = x >> 4, b = y >> 4, c = z >> 4; if (inside(a, b, c)) flag(cell(a, b, c)); };
/** НА КАКОЙ ВЫСОТЕ ОКНО СВЕТА. Точный свет — на 47 блоков вверх и вниз от его середины, дальше — догадка по столбцу: под кронами и на дне оврагов она чёрная. Летишь высоко — вся земля оказывалась ниже окна, и лес был в чёрных пятнах (заметил пользователь 2026-12-29).
 *  Поэтому окно стоит не выше, чем на 24 блока под самым высоким местом рядом: до верхушек его хватает, а над ними открытое небо, там догадка точна. Под землёй — вокруг камеры.
 *  Раньше у земли оно ехало за камерой, а выше — навстречу ей, в полтора раза быстрее: поднялся и опустился на 20 блоков — весь свет окна отправлен заново, и в полёте FPS падал до 30 (заметил пользователь 2026-12-31) */
let roofAt = '', roofT = 0, roof = 0;
function low(eye: THREE.Vector3) {
  const x = Math.round(eye.x / 16), z = Math.round(eye.z / 16), k = x + ',' + z; if (k !== roofAt || last - roofT > 2000) { roofAt = k; roofT = last; roof = -Infinity; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) roof = Math.max(roof, world.top((x + i) * 16, (z + j) * 16)); }
  return roof > -Infinity ? Math.min(eye.y, roof - 24) : eye.y;
}
function window(c: number[], from: number[] | null) { // все коробки окна, которых в прежнем не было
  mid = c; const r = W / 2 / B, h = H / 2 / B; // не вошедшие в новое окно коробки забывать не надо: на их местах теперь новые, и они помечены
  for (let x = c[0] - r; x < c[0] + r; x++) for (let y = c[1] - h; y < c[1] + h; y++) for (let z = c[2] - r; z < c[2] + r; z++) if (!from || !inside(x, y, z, from)) flag(cell(x, y, z));
  lit.litMid.value.set(c[0] * B - .5, c[1] * B - .5, c[2] * B - .5); lit.litHalf.value.set(W / 2 - B - 1, H / 2 - B - 1, W / 2 - B - 1);
}
// ─── СТОЛБЦЫ — свет за окном (lit.ts: litCol). Раньше там было открытое небо, и дно моря дальше 47 блоков вниз светлело пятнами (заметил пользователь 2026-12-25) ───
/** сторона круга в кусках: 8 хватает на 192 блока вокруг. Дальность больше — 16, иначе два видимых куска делят одно место, и дальний темнеет и светлеет от ближнего (заметил пользователь 2026-12-31) */
let CN = 0, CW = 0, cols = new Uint8Array(0), colTex: THREE.DataTexture, colAt = ''; const /** участки 64×64, что изменились с прошлой записи */ colPut = new Set<number>(), colTodo = new Set<number>(), owner = new Map<number, number>();
const slot = (x: number, z: number) => (x & CN - 1) * CN + (z & CN - 1);
function ring(n: number) { if (n === CN) return; CN = n; CW = n * 64; cols = new Uint8Array(CW * CW * 4); colTex?.dispose(); colTex = lit.litCol.value = Object.assign(new THREE.DataTexture(cols, CW, CW, THREE.RGBAIntegerFormat, THREE.UnsignedByteType), { internalFormat: 'RGBA8UI' }) as THREE.DataTexture; colTex.needsUpdate = true; colPut.clear(); owner.clear(); colAt = ''; }
ring(8);
const one = new Uint8Array(4096 * 4), few = new Uint8Array(4096 * 4);
/** столбцы куска who (места в слое) — в out подряд */
function look(k: number, who: ArrayLike<number>, out: Uint8Array) {
  const c = world.chunks.get(k)!, [cx, cz] = ckXZ(k); if (kinds.length < world.pal.length) learn(); let top = world.min - 1; for (const y of c.layers.keys()) if (y > top) top = y;
  profile(top, world.min, y => c.layers.get(y), y => copy.layer(cx, cz, y), copy.has(cx, cz), kinds, out, who);
}
/** готовые столбцы — в картинку */
function lay(k: number, who: ArrayLike<number>, from: Uint8Array) {
  const [cx, cz] = ckXZ(k), p = new Uint32Array(cols.buffer), q = new Uint32Array(from.buffer), at = (cz & CN - 1) * 64 * CW + (cx & CN - 1) * 64; for (let i = 0; i < who.length; i++) p[at + (who[i] >> 6) * CW + (who[i] & 63)] = q[i]; colPut.add(slot(cx, cz));
}
/** весь кусок — по клеткам 16×16: тогда его считают частями, а клетка кончается там, где кончился её свет, а не весь кусок */
const EVERY = Uint16Array.from(cellsOf(65535));
/** какой кусок считается сейчас: по клетке, пока не вышло время кадра; в картинку — весь разом, когда готов. Раньше кусок-два считались за кадр целиком — до 48 мс на телефоне (Redmi, 2026-12-30) */ let job: { k: number, who: Uint16Array, i: number } | null = null;
/** в этих кусках сменился свет: тень под навесами — заново, когда свет уляжется (0,6 с тишины, но не дольше 3 с): новой земле он приходит в несколько приёмов. Кусок → когда, крайний срок, какие клетки 16×16 (маска): считаем только их */ const colLate = new Map<number, [number, number, number]>();
/** кусок ушёл — на его месте открытое небо */
function bare(k: number) { const [cx, cz] = ckXZ(k); owner.set(slot(cx, cz), -1); const at = (cz & CN - 1) * 64 * CW + (cx & CN - 1) * 64; for (let z = 0; z < 64; z++) cols.fill(0, (at + z * CW) * 4, (at + z * CW + 64) * 4); colPut.add(slot(cx, cz)); }
/** поменялись блоки — пересчитать их столбцы, а не 4096 */
const colOne = new Map<number, Set<number>>(), hot = new Map<number, number[]>(), mine = (k: number) => { const [x, z] = ckXZ(k); return world.chunks.has(k) && owner.get(slot(x, z)) === k; };
early.push(() => { if (hot.size && hot.size < 9 && tex && got) for (const [i, [x, y, z]] of hot) if ((todo[i] || fresh.has(i)) && inside(x, y, z)) { if (todo[i]) { todo[i] = 0; left--; } putNow(x, y, z); } hot.clear(); }); // сломал — свет в том же кадре; много сразу — как обычно, понемногу
/** записать участок картинки столбцов; вся (1 МБ) — только в первый раз */
function colSend(s: number) {
  const gl = renderer.getContext() as WebGL2RenderingContext, x = Math.floor(s / CN) * 64, z = s % CN * 64; renderer.state.bindTexture(gl.TEXTURE_2D, (renderer.properties.get(colTex) as any).__webglTexture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, CW); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, z);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, z, 64, 64, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, cols); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
}
function colStep(now: number) { // понемногу за кадр; за экраном загрузки — сколько успеет
  ring((dist() || 256) > 192 ? 16 : 8); const h = CN / 2, cx = Math.floor(cam.position.x / 64), cz = Math.floor(cam.position.z / 64), at = cx + ',' + cz + ',' + world.min; lit.litMin.value = world.min;
  if (at !== colAt) { colAt = at; for (let x = cx - h; x < cx + h; x++) for (let z = cz - h; z < cz + h; z++) { const k = ck(x, z); if (owner.get(slot(x, z)) !== k && world.chunks.has(k)) colTodo.add(k); } }
  for (const [k, s] of colOne) { if (k === job?.k) continue; /* досчитается — тогда и правки */ colOne.delete(k); if (s.size > 64) colTodo.add(k); else if (!colTodo.has(k) && mine(k)) { const who = [...s]; look(k, who, few); lay(k, who, few); } }
  const t0 = performance.now(), stop = t0 + (veiled.on ? 12 : colTodo.size > 8 ? 4 : 1.5); // много сразу — вошёл в мир или перенёсся
  do {
    if (!job) {
      for (const k of colTodo) { colTodo.delete(k); const [x, z] = ckXZ(k); if (x < cx - h || x >= cx + h || z < cz - h || z >= cz + h) continue; if (!world.chunks.has(k)) { bare(k); continue; } const l = colLate.get(k); if (l && (now > l[0] || now > l[1])) colLate.delete(k); job = { k, who: EVERY, i: 0 }; break; }
      if (!job) for (const [k, [t, end, mask]] of colLate) if (now > t || now > end) { colLate.delete(k); if (mine(k)) { job = { k, who: mask === 65535 ? EVERY : Uint16Array.from(cellsOf(mask)), i: 0 }; break; } }
      if (!job) break;
    }
    const { k, who, i } = job; if (!world.chunks.has(k)) { job = null; continue; } // ушёл, пока считали: на его место позовёт reset или at
    look(k, who.subarray(i, i + 256), one.subarray(i * 4)); if ((job.i += 256) >= who.length) { job = null; const [x, z] = ckXZ(k); owner.set(slot(x, z), k); lay(k, who, one); }
  } while (performance.now() < stop);
  if (!colPut.size) return; const P = renderer.properties.get(colTex) as any; if (!P.__webglTexture || P.__version !== colTex.version) { renderer.initTexture(colTex); colPut.clear(); return; } // вся (1 или 4 МБ) — один раз
  let left = 6; for (const s of colPut) { colPut.delete(s); colSend(s); if (!--left) break; }
}
function chunk(k: number) { if (!mid) return; const [x, z] = ckXZ(k), h = H / 2 / B; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let y = mid[1] - h; y < mid[1] + h; y++) want(x * 64 + i * B, y * B, z * 64 + j * B); }

world.lit = { mark(x, y, z, a, b) { if (!on) return; if (solid(a) !== solid(b)) { if (!solid(b)) copy.open(x, y, z); want(x, y, z); if (NW) hot.set(cell(x >> 4, y >> 4, z >> 4), [x >> 4, y >> 4, z >> 4]); } else if (shades(a) !== shades(b)) want(x, y, z); if (solid(a) !== solid(b) || dims(a) !== dims(b)) { const k = ck(x >> 6, z >> 6); let s = colOne.get(k); if (!s) colOne.set(k, s = new Set()); s.add((z & 63) << 6 | (x & 63)); } }, reset(k) { if (job && (k === undefined || k === job.k)) job = null; if (on) if (k !== undefined) colTodo.add(k); else { owner.clear(); colAt = ''; cols.fill(0); for (let i = 0; i < CN * CN; i++) colPut.add(i); } if (!on || !mid) return; if (k !== undefined) chunk(k); else window(mid, null); } };
coreHooks.light = (e: Sent) => {
  if (!on) return; copy.apply(e); got = true; const now = performance.now(); if (e.all) { owner.clear(); colAt = ''; } else for (const [cx, cz, , q] of e.list) { if (q === -2) continue; const k = ck(cx, cz), bit = q < 0 ? 65535 : 1 << q, l = colLate.get(k); if (l) { l[0] = now + 600; l[2] |= bit; } else colLate.set(k, [now + 600, now + 3000, bit]); }
  if (e.all) { if (mid) window(mid, null); return; }
  for (const [cx, cz, y, q] of e.list) if (q >= 0) want(cx * 64 + (q & 3) * B, y, cz * 64 + (q >> 2) * B); else if (q === -2) chunk(ck(cx, cz)); else for (let i = 0; i < 16; i++) want(cx * 64 + (i & 3) * B, y, cz * 64 + (i >> 2) * B);
};
// видеокарта забыла картинки (телефон был в фоне) — окно заново, свет у нас остался
renderer.domElement.addEventListener('webglcontextrestored', forget);
const OUT = [1, 1, 1];
/** какого цвета свет в точке сцены (частицы); own — сколько светит сама, 0…15: прибавить к свету блоков. Динамические источники — тоже */
export function shineAt(x: number, y: number, z: number, own = 0) {
  if (!lit.litOn.value) { OUT[0] = OUT[1] = OUT[2] = 1; return OUT; } if (own >= 15) return litColor(15, 15, OUT);
  const v = copy.at(Math.round(x), Math.round(y), Math.round(z)); let b = (v & 15) + own;
  for (let i = 0; i < lit.litN.value; i++) { const s = lit.litSrc.value[i]; b = Math.max(b, s.w * 15 - Math.hypot(s.x - x, s.y - y, s.z - z)); } return litColor(v >> 4, b, OUT);
}
/** свет в клетке: небо и блоки, 0…15; свет в мире выключен — под открытым небом */
export const lightNear = (x: number, y: number, z: number) => { const v = lit.litOn.value ? copy.at(x, y, z) : 0xf0; return [v >> 4, v & 15]; };
/** для замера: включить свет и без прогулки; сколько коробок ждёт, сколько времени ушло */
export const grid = { force: false, ms: 0, boxes: 0, left: () => got ? left + fresh.size : -1, mb: () => W * W * H * 4 / 1048576, /** отправить те же n ближних коробок ещё раз — сколько стоит сама отправка (deep.ts) */ again(n: number) { if (!tex || !mid) return; for (let i = 0; i < n * 3; i += 3) { const x = mid[0] + order[i], y = mid[1] + order[i + 1], z = mid[2] + order[i + 2]; front!.blank[cell(x, y, z)] = 0; putNow(x, y, z); } }, /** переписать всё в r клетках от точки */ near(p: number[], r: number) { for (let x = p[0] - r >> 4; x <= p[0] + r >> 4; x++) for (let y = p[1] - r >> 4; y <= p[1] + r >> 4; y++) for (let z = p[2] - r >> 4; z <= p[2] + r >> 4; z++) want(x * B, y * B, z * B); } };
frameHooks.push(Object.assign(now => {
  const need = gfx.light !== false && (!!me.w || !!SOLO) || grid.force, dt = Math.min(100, now - last); last = now;
  if (need !== on) { on = need; got = false; mid = null; todo.fill(0); left = 0; sendLight(on); owner.clear(); colAt = ''; if (!on) { lit.litOn.value = 0; copy.apply({ all: true, min: 0, list: [], bytes: new Uint8Array(0) }); forget(); lit.litT.value = lit.none; } }
  if (!on || !got || bench.dim || renderer.getContext().isContextLost()) return on;
  colStep(now); const w = Math.max(128, Math.min(256, Math.ceil((2 * (dist() || 256) + 32) / 32) * 32)); // за окном — открытое небо
  if (w !== W) { forget(); W = w; NW = W / B; todo = new Uint8Array(NW * NW * NH); left = 0; hot.clear(); rank(); const data = new Uint16Array(W * W * H).fill(OPEN);
    [front, back] = [0, 1].map(() => { const t = new THREE.Data3DTexture(data as any, W, W, H); t.type = THREE.UnsignedShort4444Type; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 2; t.needsUpdate = true; renderer.initTexture(t); (t.image as any).data = null; return { t, blank: new Uint8Array(NW * NW * NH).fill(1) }; });
    tex = front.t; lit.litT.value = tex; lit.litInv.value.set(1 / W, 1 / H, 1 / W); mid = null; }
  const eye = grid.force ? controls.target : cam.position, c = [eye.x, grid.force ? eye.y : low(eye), eye.z].map(/* в замере камера летает вокруг — окно стоит на месте */ (v, i) => { const q = (v + .5) / B; return mid && Math.abs(q - mid[i]) < .75 ? mid[i] : Math.round(q); /* четверть коробки запаса: вертишься на стыке — окно не ездит туда-сюда */ }); if (!mid || c.some((v, i) => v !== mid![i])) window(c, mid);
  // вдали новое подождёт: в полёте окно едет всё время, и 4 мс каждый кадр — это рывки
  if (left) { const t0 = performance.now(), on1 = lit.litOn.value > 0; for (let i = 0; i < order.length && left; i += 3) { const x = c[0] + order[i], y = c[1] + order[i + 1], z = c[2] + order[i + 2], k = cell(x, y, z); if (!todo[k]) continue; todo[k] = 0; left--; const was = fresh.get(k); if (was?.data) spare.push(was.data); fresh.set(k, take(x, y, z)); grid.boxes++; if (performance.now() - t0 > (!on1 ? 12 : i < 1000 ? 4 : 2)) break; } grid.ms += performance.now() - t0; }
  swap();
  if (lit.litOn.value < 1 && (lit.litOn.value || left < W * W * H / B ** 3 / 2)) lit.litOn.value = Math.min(1, lit.litOn.value + dt / 250); // темнота — не рывком
  if (hand.on) lit.litAt.value.set(cam.position.x, cam.position.y, cam.position.z, 0);
  return !!left || fresh.size > 0 || lit.litOn.value < 1 || bench.on;
}, { tag: 'свет' }));
