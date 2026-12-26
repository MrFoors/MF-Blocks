// Рисуем только видимое. Кусок — одна сетка на материал, клетки 16×16×8 лежат в ней подряд; видимые ставим в начало и рисуем только их:
// лишних вызовов отрисовки нет, а пещеры под землёй (или земля над пещерой) не рисуются. Что видно — core/world/sight.ts.
// Грани, повёрнутые от камеры, тоже не рисуем: в клетке они разложены по сторонам, а с какой стороны камера — ясно по номерам клеток.
// Куски вне экрана отбрасываем по коробке видимых клеток: общая сфера куска высотой 384 блока попадает в кадр почти всегда.
// Карта тени рисует всё: спрятанный от глаз блок тень бросает (onBeforeShadow)
import * as THREE from 'three';
import { SLAB, ckXZ } from '../core/world/world.ts';
import { OPEN, Sight } from '../core/world/sight.ts';
import { world } from '../editor/edit.ts';
import * as mc from '../core/assets/mc.ts';
import { chunkMeshes, slabCache, wakeCells } from './chunks.ts';
import { live } from './texarr.ts';
import { FAR, LUSH, NEAR, TWIG, thinAll } from './thin.ts';
import { cam, crowd, dist, gfx, renderer, sun } from './scene.ts';

/** из чего сложена сетка: s — номер клетки в куске, d — в какую сторону смотрят грани (1 << 0…5, как DIRV; 64 — в любую), q — с какой грани (копии модели) начинается; on — какие стороны каких клеток рисуются (нет — все) */
type Part = { s: Uint16Array, d: Uint8Array, q: Uint32Array, n: number, on: Uint8Array | null, /** веточки листвы: 1 — уже растаяли; растения: насколько стойкие (h) ещё видны в клетке, 17 — никакие */ cut?: Uint8Array | null, /** растения: стойкость (thin.ts) */ h: Uint8Array, /** анимированные картинки по клеткам */ a?: Map<number, Set<THREE.Texture>>, /** с какого места в списке номеров вершин начинается (order) */ at: Uint32Array, /** полосы номеров вершин, что в кадре: сколько полос (−1 — рисовать всё), их длины и места в байтах (inFrame) */ mn: number, mc?: Int32Array, mb?: Int32Array };
export function partOf(l: [cell: number, n: number, dir?: number, h?: number][]): Part { const s = Uint16Array.from(l, e => e[0]), d = Uint8Array.from(l, e => 1 << (e[2] ?? 6)), q = new Uint32Array(l.length + 1); l.forEach((e, i) => { q[i + 1] = q[i] + e[1]; }); return { s, d, q, n: q[l.length], on: null, at: new Uint32Array(l.length), mn: -1, h: Uint8Array.from(l, e => e[3] ?? 0) }; }

const OUT = 0xffffffff; // клетки в списке номеров вершин нет: не видна, а теней нет
/** новая сетка: что из неё видно, скажет ближайший cull — тогда и разложим, один раз, а не сначала всю */
export function raw(m: THREE.Mesh) { m.userData.raw = true; if ((m as any).isInstancedMesh) (m as THREE.InstancedMesh).count = 0; else m.geometry.drawRange.count = 0; }
/** видимые клетки — в начало сетки; остальные — следом, только если есть тени. Прозрачное переставляет сортировка (chunks.ts, sortMesh) */
export function order(m: THREE.Mesh, on: Uint8Array | null = null) {
  const p = m.userData.part as Part; p.on = on; p.mn = -1; m.userData.raw = false; m.userData.anims = null; if (p.a) { const s = m.userData.anims = new Set<THREE.Texture>(); for (const [c, l] of p.a) if (!on || on[c]) for (const t of l) s.add(t); } if (m.userData.tc) { m.userData.sorted = false; return; }
  if ((m as any).isInstancedMesh) return orderInst(m as THREE.InstancedMesh, p, on);
  const ix = m.geometry.index!, a = ix.array as Uint16Array | Uint32Array, cut = m.userData.twig || m.userData.deco ? p.cut : null; let k = 0, seen = 0;
  for (const want of sunOn() ? [1, 0] : [1]) { for (let j = 0; j < p.s.length; j++) { if (!p.d[j]) continue; /* погашена (fade) */ if ((on && !(on[p.s[j]] & p.d[j]) || cut && cut[p.s[j]] > p.h[j] ? 0 : 1) !== want) { if (want) p.at[j] = OUT; continue; } p.at[j] = k;
      for (let v = p.q[j] * 4, e = p.q[j + 1] * 4; v < e; v += 4, k += 6) { a[k] = v; a[k + 1] = v + 3; a[k + 2] = v + 2; a[k + 3] = v; a[k + 4] = v + 2; a[k + 5] = v + 1; } }
    if (want) seen = k; }
  ix.clearUpdateRanges(); ix.addUpdateRange(0, k); ix.needsUpdate = true; m.userData.full = true; m.onAfterRender = sent; m.geometry.drawRange.count = seen; m.onBeforeShadow = () => { m.geometry.drawRange.count = k; }; m.onAfterShadow = () => { m.geometry.drawRange.count = seen; };
}
function sent(this: any) { this.userData.full = false; } // номера вершин уже в видеокарте
/** клетки (номера в куске) перестроены отдельно — погасить их здесь. Переписываем только их номера вершин, а не всю сетку; false — гасить больше нечего, сетка пуста */
export function fade(m: THREE.Mesh, gone: Set<number>): boolean {
  const p = m.userData.part as Part; let hit = false, left = false; for (let j = 0; j < p.s.length; j++) if (p.d[j]) if (gone.has(p.s[j])) hit = true; else left = true;
  if (!hit || !left) return left; const on = p.on; if (m.userData.raw) { for (let j = 0; j < p.s.length; j++) if (gone.has(p.s[j])) p.d[j] = 0; return true; }
  if ((m as any).isInstancedMesh || m.userData.tc) { for (let j = 0; j < p.s.length; j++) if (gone.has(p.s[j])) p.d[j] = 0; order(m, on); return true; }
  const ix = m.geometry.index!, a = ix.array; let touched = false; for (let j = 0; j < p.s.length; j++) if (p.d[j] && gone.has(p.s[j])) { p.d[j] = 0; if (p.at[j] === OUT) continue; const n = (p.q[j + 1] - p.q[j]) * 6; a.fill(0, p.at[j], p.at[j] + n); if (!m.userData.full) ix.addUpdateRange(p.at[j], n); touched = true; }
  if (touched) ix.needsUpdate = true; return true;
}
/** копии модели: место — три последних числа матрицы, остальное у всех одно */
function orderInst(m: THREE.InstancedMesh, p: Part, on: Uint8Array | null) {
  const ps = m.userData.ps as number[], M = m.instanceMatrix.array, ic = m.instanceColor?.array, col = ic && (m.userData.col ||= ic.slice()); let k = 0, seen = 0;
  for (const want of on && sunOn() ? [1, 0] : [1]) { for (let j = 0; j < p.s.length; j++) { if (!p.d[j]) continue; if (on && (on[p.s[j]] ? 1 : 0) !== want) continue;
      for (let i = p.q[j] * 3, e = p.q[j + 1] * 3; i < e; i += 3, k++) { const o = k * 16 + 12, q = k * 3; M[o] = ps[i]; M[o + 1] = ps[i + 1]; M[o + 2] = ps[i + 2]; if (col) { ic[q] = col[i]; ic[q + 1] = col[i + 1]; ic[q + 2] = col[i + 2]; } } }
    if (want) seen = k; }
  m.count = seen; m.instanceMatrix.needsUpdate = true; if (ic) m.instanceColor!.needsUpdate = true;
  m.onBeforeShadow = () => { m.count = k; }; m.onAfterShadow = () => { m.count = seen; };
}

type View = { x: number, z: number, cells: number[], /** сетки ещё не разложены */ raw: boolean, on: Uint8Array | null, box: THREE.Box3, cut: Uint8Array | null, /** клетки, где веточки листвы уже растаяли */ bald: Uint8Array | null };
const views = new Map<number, View>(), fresh = new Set<number>(), later = new Map<number, Uint8Array>(), must = new Map<number, { on: Uint8Array, box: THREE.Box3 }>(), sight = new Sight();
let a: number[] | null = null, b: number[] = [], key = '', hurry = false, lastLook = 0; // a, b — границы сетки клеток
/** кусок собран: что видно — смотрим сразу, до этого его сетки не разложены (raw) */
export function built1(k: number, x: number, z: number, cells: number[]) { views.set(k, { x, z, cells, raw: true, on: null, box: boxOf(x, z, cells, null), cut: null, bald: null }); thinKey = ''; fresh.add(k); later.delete(k); must.delete(k); hurry = true; }
/** правка нескольких клеток: новые сетки — с тем же видимым, что у куска; открылся проход — посмотреть сразу */
export function patched1(k: number, list: THREE.Mesh[]) { const v = views.get(k); if (!v) return; for (const m of list) { if (m.userData.deco) m.userData.part.cut = v.cut; else if (m.userData.twig) m.userData.part.cut = v.bald; order(m, v.on); } fresh.add(k); hurry = true; }
export function gone1(k: number) { views.delete(k); fresh.add(k); later.delete(k); must.delete(k); }
function boxOf(x: number, z: number, cells: number[], on: Uint8Array | null) { // с запасом: модели бывают больше блока
  const o = new THREE.Box3(); cells.forEach((c, i) => { if (on && !on[i]) return; const q = c & 15, X = x * 64 + (q & 3) * 16, Y = Math.floor(c / 16) * SLAB, Z = z * 64 + (q >> 2) * 16; o.min.min(V.set(X - 2, Y - 2, Z - 2)); o.max.max(V.set(X + 17, Y + SLAB + 1, Z + 17)); }); return o;
}
const V = new THREE.Vector3();

/** карта клеток: новые и ушедшие куски; вышли за границы — вся заново. false — мир слишком велик */
function fill() {
  const put = (k: number, clear: boolean) => { const [x, z] = ckXZ(k), cache = slabCache.get(k); if (clear) for (let y = a![1]; y <= b[1]; y++) for (let q = 0; q < 16; q++) sight.set(x * 4 + (q & 3), y, z * 4 + (q >> 2), OPEN);
    for (const c of views.get(k)?.cells ?? []) sight.set(x * 4 + (c & 3), Math.floor(c / 16), z * 4 + (c >> 2 & 3), cache?.get(c)?.see ?? OPEN); };
  const fits = (k: number) => { const [x, z] = ckXZ(k), v = views.get(k); return x * 4 > a![0] && x * 4 + 3 < b[0] && z * 4 > a![2] && z * 4 + 3 < b[2] && (!v || !v.cells.length || Math.floor(v.cells[0] / 16) > a![1] && Math.floor(v.cells[v.cells.length - 1] / 16) < b[1]); };
  if (a && [...fresh].every(k => !views.has(k) || fits(k))) { for (const k of fresh) if (fits(k)) put(k, true); fresh.clear(); return true; }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const v of views.values()) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); if (v.cells.length) { y0 = Math.min(y0, Math.floor(v.cells[0] / 16)); y1 = Math.max(y1, Math.floor(v.cells[v.cells.length - 1] / 16)); } }
  if (x0 > x1 || y0 > y1) { a = null; return false; } a = [x0 * 4 - 5, y0 - 1, z0 * 4 - 5]; b = [x1 * 4 + 8, y1 + 2, z1 * 4 + 8]; if (!sight.size(a, b)) { a = null; return false; }
  for (const k of views.keys()) put(k, false); fresh.clear(); return true;
}
function apply(k: number, on: Uint8Array | null) { const v = views.get(k); if (!v) return; v.on = on; v.raw = false; v.box = boxOf(v.x, v.z, v.cells, on); for (const m of chunkMeshes.get(k) ?? []) order(m, on); cullStats.moved++; }
// ─── РАСТЕНИЯ ВДАЛИ (thin.ts) ───
let thinKey = ''; const thins = new Map<number, [Uint8Array, Uint8Array]>();
/** сколько растений нужно в клетках: по расстоянию от клетки камеры с запасом 8 блоков — пока камера в ней, растаявшее не понадобится */
function thin(cx: number, cy: number, cz: number, all: boolean, t0: number) {
  const k = all ? 'all' : `${cx},${cy},${cz}`, gap = (d: number, s: number, m: number) => Math.max(0, (Math.abs(d) - 1) * s - m);
  if (k !== thinKey) { thinKey = k; thins.clear();
    for (const [c, v] of views) { if (!chunkMeshes.get(c)?.some(m => m.userData.deco || m.userData.twig)) continue; let diff = !v.cut; const bald = new Uint8Array(v.cells.length), cut = Uint8Array.from(v.cells, (q, i) => { const r = Math.hypot(gap(v.x * 4 + (q & 3) - cx, 16, 8), gap(Math.floor(q / 16) - cy, SLAB, 0), gap(v.z * 4 + (q >> 2 & 3) - cz, 16, 8)), d = all ? 0 : r; bald[i] = r >= (gfx.leaves === 'pack' ? TWIG : LUSH) ? 1 : 0; if (v.bald?.[i] !== bald[i]) diff = true; const t = d >= FAR ? 17 : Math.max(0, Math.floor((d - NEAR) / (FAR - NEAR) * 16)); if (v.cut && v.cut[i] !== t) diff = true; return t; }); if (diff) thins.set(c, [cut, bald]); } }
  for (const [c, [cut, bald]] of thins) { thins.delete(c); const v = views.get(c); if (!v) continue; const moult = bald.some((s, i) => s !== (v.bald?.[i] ?? 0)); v.cut = cut; v.bald = bald; for (const m of chunkMeshes.get(c) ?? []) if (m.userData.deco) { m.userData.part.cut = cut; if (!m.userData.raw) order(m, v.on); } else if (moult && m.userData.twig) { m.userData.part.cut = bald; if (!m.userData.raw) order(m, v.on); } if (performance.now() - t0 > 3) break; }
}
// ─── КЛЕТКИ ЗА КРАЕМ ЭКРАНА ───
// Кусок 64×64 попадает в кадр и одним углом, а рисовался весь: в лесу треть граней — мимо экрана (замер на телефоне 2026-12-26). Рисуем полосами номеров вершин — по клеткам, одной командой (WEBGL_multi_draw).
// Как у других: Sodium так же отбрасывает секции и рисует оставшиеся одним glMultiDrawElementsBaseVertex. three.js умеет это только в BatchedMesh со своим шейдером, поэтому подменяем саму команду
let multi: any, next: Part | null = null; // multi: undefined — ещё не спрашивали (scene.ts и этот файл ждут друг друга, поэтому не при загрузке), null — видеокарта не умеет
function hookDraw() {
  const gl = renderer.getContext() as WebGL2RenderingContext, draw = gl.drawElements; multi = gl.getExtension('WEBGL_multi_draw'); if (!multi) return;
  gl.drawElements = function (mode: number, n: number, type: number, at: number) { const p = next; next = null; if (p) multi.multiDrawElementsWEBGL(mode, p.mc!, 0, type, p.mb!, 0, p.mn); else draw.call(gl, mode, n, type, at); };
  renderer.domElement.addEventListener('webglcontextrestored', () => { multi = gl.getExtension('WEBGL_multi_draw'); }); // после потери видеокарты расширение просят заново
}
function strips(this: any) { const p = this.userData.part as Part; next = p.mn > 0 ? p : null; }
const CB = new THREE.Box3(), seenCell = new Uint8Array(4096);
/** v не весь в кадре — собрать полосы его клеток; весь — рисовать как обычно */
function inFrame(k: number, v: View) {
  if (multi === undefined) hookDraw();
  const all = !multi || fr.planes.every(q => q.distanceToPoint(V.set(q.normal.x > 0 ? v.box.min.x : v.box.max.x, q.normal.y > 0 ? v.box.min.y : v.box.max.y, q.normal.z > 0 ? v.box.min.z : v.box.max.z)) >= 0);
  if (!all) v.cells.forEach((c, i) => { const X = v.x * 64 + (c & 3) * 16, Y = Math.floor(c / 16) * SLAB, Z = v.z * 64 + (c >> 2 & 3) * 16; CB.min.set(X - 2, Y - 2, Z - 2); CB.max.set(X + 17, Y + SLAB + 1, Z + 17); seenCell[i] = fr.intersectsBox(CB) ? 1 : 0; });
  for (const m of chunkMeshes.get(k) ?? []) { const p = m.userData.part as Part; if (!p || !m.visible || m.userData.tc || (m as any).isInstancedMesh) continue; if (all || m.geometry.drawRange.count === Infinity /* номера ещё не разложены (order) */) { p.mn = -1; continue; }
    const end = m.geometry.drawRange.count, B = m.geometry.index!.array.BYTES_PER_ELEMENT, C = p.mc ??= new Int32Array(p.s.length), O = p.mb ??= new Int32Array(p.s.length); let n = 0, last = -1;
    for (let j = 0; j < p.s.length; j++) { const a = p.at[j]; if (!p.d[j] || a >= end || !seenCell[p.s[j]]) continue; const c = (p.q[j + 1] - p.q[j]) * 6; if (a === last) C[n - 1] += c; else { C[n] = c; O[n++] = a * B; } last = a + c; }
    p.mn = n; if (n) m.onBeforeRender = strips; else m.visible = false; }
}
export const cullStats = { cells: 0, seen: 0, moved: 0, ms: 0 };
/** для замера: рисовать всё */ export const cullOff = { on: false };

let blind = true; // что видно — неизвестно: рисуем всё
/** ни одной из этих клеток куска не видно */
export function unseen(k: number, cells: Iterable<number>) { if (blind || cullOff.on) return false; const [x, z] = ckXZ(k); for (const q of cells) { const c = [x * 4 + (q & 3), Math.floor(q / 16), z * 4 + (q >> 2 & 3)]; if (sight.seesBox(c, c)) return false; } return true; }
const boxSeen = (x: number, y: number, z: number, r: number, h: number) => sight.seesBox([Math.floor((x - r) / 16), Math.floor((y - .5) / SLAB), Math.floor((z - r) / 16)], [Math.floor((x + r) / 16), Math.floor((y + h + .5) / SLAB), Math.floor((z + r) / 16)]);
const MB = new THREE.Box3(), MV = new THREE.Vector3(), sunOn = () => sun.castShadow;
const ONES = Uint8Array.from({ length: 128 }, (_, i) => { let n = 0; for (; i; i &= i - 1) n++; return n; });
/** какие стороны клетки видны с лица: камера в dx, dy, dz клетках от неё. near — на столько клеток раньше срока: к нужному дню сетка уже готова, без рывка */
const sides = (dx: number, dy: number, dz: number, near: number) => 64 | (dx >= -near ? 1 : 0) | (dx <= near ? 2 : 0) | (dy >= -near ? 4 : 0) | (dy <= near ? 8 : 0) | (dz >= -near ? 16 : 0) | (dz <= near ? 32 : 0);
const fr = new THREE.Frustum(), pv = new THREE.Matrix4();
/** тени включили: в сетках не хватает спрятанных клеток */
export function reorder() { for (const [k, v] of views) if (!v.raw) apply(k, v.on); }
/** перед кадром; whole — показать всё (снимок постройки с другого места) */
export function cull(whole = false) {
  const t0 = performance.now(), p = cam.position, x = Math.floor(p.x + .5), y = Math.floor(p.y + .5), z = Math.floor(p.z + .5), at = world.at(x, y, z), shot = whole;
  whole ||= cullOff.on || !!at && !!mc.READY.get(at)?.opaque; // глаза внутри блока — видно насквозь
  const k = whole ? 'all' : `${x >> 4},${Math.floor(y / SLAB)},${z >> 4}`, cx = x >> 4, cy = Math.floor(y / SLAB), cz = z >> 4, news = fresh.size > 0 && (hurry || t0 - lastLook > 250);
  if (k !== key || news) { key = k; hurry = false; lastLook = t0; const ok = !whole && fill(); blind = !ok; if (ok) sight.look(cx, cy, cz); cullStats.cells = cullStats.seen = 0; later.clear(); must.clear();
    for (const [c, v] of views) { if (!ok) { if (v.on || v.raw) apply(c, null); continue; } const on = new Uint8Array(v.cells.length); let n = 0, bits = 0, grow = false, soon = false, extra = 0; v.cells.forEach((q, i) => { const X = v.x * 4 + (q & 3), Y = Math.floor(q / 16), Z = v.z * 4 + (q >> 2 & 3), was = v.on ? v.on[i] : 127; if (sight.sees(X, Y, Z)) { on[i] = sides(cx - X, cy - Y, cz - Z, 1); n++; bits += ONES[on[i]]; if (sides(cx - X, cy - Y, cz - Z, 0) & ~was) grow = true; else if (on[i] & ~was) soon = true; } extra += ONES[was & ~on[i]]; });
      cullStats.cells += v.cells.length; cullStats.seen += n; if (grow || v.raw) must.set(c, { on, box: boxOf(v.x, v.z, v.cells, on) }); else if (soon || extra > 12 && extra * 4 > bits) later.set(c, on); } wakeCells(); } // появилось новое — до того, как попадёт в кадр; лишнее убираем понемногу, а мелочь не трогаем
  if (whole) for (const [c, v] of views) if (v.raw) apply(c, null); // снимок сразу после сборки
  cam.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (const [c, m] of must) if (sunOn() || fr.intersectsBox(m.box) || performance.now() - t0 < 3) { must.delete(c); apply(c, m.on); } // за краем экрана — в следующих кадрах: резкий перенос камеры без рывка
  thinAll.value = shot || gfx.deco === 'all' ? 1 : 0; thin(cx, cy, cz, !!thinAll.value, shot ? Infinity : t0);
  for (const [c, on] of later) { later.delete(c); apply(c, on); if (performance.now() - t0 > 3) break; }
  if (whole) for (const l of chunkMeshes.values()) for (const m of l) { m.visible = m.userData.on ?? m.visible; if (m.userData.part) m.userData.part.mn = -1; } // снимок: вернуть и то, что было за краем экрана
  if (renderer.shadowMap.needsUpdate) for (const l of chunkMeshes.values()) for (const m of l) { if (m.userData.part) m.userData.part.mn = -1; } // тень бросает и то, что за краем: в этом кадре — всё, а не прошлые полосы
  if (!renderer.shadowMap.needsUpdate) { for (const [c, v] of views) if (v.box.isEmpty() || !fr.intersectsBox(v.box)) for (const m of chunkMeshes.get(c) ?? []) m.visible = false; else if (!whole) inFrame(c, v); }
  const far = world.endless && !whole ? 64 * Math.max(1, Math.min(2.5, (dist() || Infinity) / 128)) : 0, shown: Parameters<(typeof crowd)[0]>[1] = whole || blind ? () => true : sunOn() ? boxSeen : (x, y, z, r, h) => fr.intersectsBox(MB.set(V.set(x - .5 - r, y - 1, z - .5 - r), MV.set(x - .5 + r, y + h + .5, z - .5 + r))) && boxSeen(x, y, z, r, h); for (const f of crowd) f(far, shown); // за краем экрана — тоже, если нет теней: тень моба видна и без него
  live.clear(); for (const l of chunkMeshes.values()) for (const m of l) if (m.visible && m.userData.anims) for (const t of m.userData.anims) live.add(t);
  cullStats.ms = performance.now() - t0;
}
