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
import { chunkMeshes, slabCache } from './chunks.ts';
import { cam, dist, renderer } from './scene.ts';

/** из чего сложена сетка: s — номер клетки в куске, d — в какую сторону смотрят грани (1 << 0…5, как DIRV; 64 — в любую), q — с какой грани (копии модели) начинается; on — какие стороны каких клеток рисуются (нет — все) */
type Part = { s: Uint16Array, d: Uint8Array, q: Uint32Array, n: number, on: Uint8Array | null };
export function partOf(l: [cell: number, n: number, dir?: number][]): Part { const s = Uint16Array.from(l, e => e[0]), d = Uint8Array.from(l, e => 1 << (e[2] ?? 6)), q = new Uint32Array(l.length + 1); l.forEach((e, i) => { q[i + 1] = q[i] + e[1]; }); return { s, d, q, n: q[l.length], on: null }; }

const M = new THREE.Matrix4(), C = new THREE.Color();
/** видимые клетки — в начало сетки. Прозрачное переставляет сортировка (chunks.ts, sortMesh) */
export function order(m: THREE.Mesh, on: Uint8Array | null = null) {
  const p = m.userData.part as Part; p.on = on; if (m.userData.tc) { m.userData.sorted = false; return; }
  let k = 0; const inst = (m as any).isInstancedMesh ? m as THREE.InstancedMesh : null, ps = m.userData.ps as number[], col = inst?.instanceColor && (m.userData.col ||= inst.instanceColor.array.slice());
  const ix = inst ? null : m.geometry.index!, a = ix?.array as Uint16Array | Uint32Array; let seen = 0;
  for (const want of on ? [1, 0] : [1]) { for (let j = 0; j < p.s.length; j++) { if (on && (on[p.s[j]] & p.d[j] ? 1 : 0) !== want) continue;
      if (inst) for (let i = p.q[j]; i < p.q[j + 1]; i++, k++) { inst.setMatrixAt(k, M.makeTranslation(ps[i * 3], ps[i * 3 + 1], ps[i * 3 + 2])); if (col) inst.setColorAt(k, C.fromArray(col, i * 3)); }
      else for (let v = p.q[j] * 4, e = p.q[j + 1] * 4; v < e; v += 4, k += 6) { a[k] = v; a[k + 1] = v + 3; a[k + 2] = v + 2; a[k + 3] = v; a[k + 4] = v + 2; a[k + 5] = v + 1; } }
    if (want) seen = k; }
  if (inst) { inst.count = seen; inst.instanceMatrix.needsUpdate = true; if (col) inst.instanceColor!.needsUpdate = true; } else { ix!.needsUpdate = true; m.geometry.drawRange.count = seen; }
  m.onBeforeShadow = () => { if (inst) inst.count = p.n; else m.geometry.drawRange.count = Infinity; }; m.onAfterShadow = () => { if (inst) inst.count = seen; else m.geometry.drawRange.count = seen; };
}

type View = { x: number, z: number, cells: number[], on: Uint8Array | null, box: THREE.Box3 };
const views = new Map<number, View>(), fresh = new Set<number>(), later = new Map<number, Uint8Array>(), sight = new Sight();
let a: number[] | null = null, b: number[] = [], key = '', hurry = false, lastLook = 0; // a, b — границы сетки клеток
/** кусок собран; edit — правкой (мог открыться проход: смотрим сразу), а не пришёл из мира */
export function built1(k: number, x: number, z: number, cells: number[], edit: boolean) { views.set(k, { x, z, cells, on: null, box: boxOf(x, z, cells, null) }); fresh.add(k); later.delete(k); if (edit) hurry = true; }
export function gone1(k: number) { views.delete(k); fresh.add(k); later.delete(k); }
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
function apply(k: number, on: Uint8Array | null) { const v = views.get(k); if (!v) return; v.on = on; v.box = boxOf(v.x, v.z, v.cells, on); for (const m of chunkMeshes.get(k) ?? []) order(m, on); cullStats.moved++; }
export const cullStats = { cells: 0, seen: 0, moved: 0, ms: 0 };
/** для замера: рисовать всё */ export const cullOff = { on: false };

let blind = true; // что видно — неизвестно: рисуем всё
/** мобов в мире сотни, большинство — в пещерах: кого не видно, тех не рисуем. Ставит mobs.ts: k — множитель дальности, как в игре (0 — без предела); shown — видна ли коробка (координаты блоков, x − r…) */
export const crowd = { hide: (_far: number, _shown: (x: number, y: number, z: number, r: number, h: number) => boolean) => { } };
const boxSeen = (x: number, y: number, z: number, r: number, h: number) => sight.seesBox([Math.floor((x - r) / 16), Math.floor((y - .5) / SLAB), Math.floor((z - r) / 16)], [Math.floor((x + r) / 16), Math.floor((y + h + .5) / SLAB), Math.floor((z + r) / 16)]);
const ONES = Uint8Array.from({ length: 128 }, (_, i) => { let n = 0; for (; i; i &= i - 1) n++; return n; });
/** какие стороны клетки видны с лица: камера в dx, dy, dz клетках от неё. near — на столько клеток раньше срока: к нужному дню сетка уже готова, без рывка */
const sides = (dx: number, dy: number, dz: number, near: number) => 64 | (dx >= -near ? 1 : 0) | (dx <= near ? 2 : 0) | (dy >= -near ? 4 : 0) | (dy <= near ? 8 : 0) | (dz >= -near ? 16 : 0) | (dz <= near ? 32 : 0);
const fr = new THREE.Frustum(), pv = new THREE.Matrix4();
/** перед кадром; whole — показать всё (снимок постройки с другого места) */
export function cull(whole = false) {
  const t0 = performance.now(), p = cam.position, x = Math.floor(p.x + .5), y = Math.floor(p.y + .5), z = Math.floor(p.z + .5), at = world.at(x, y, z);
  whole ||= cullOff.on || !!at && !!mc.READY.get(at)?.opaque; // глаза внутри блока — видно насквозь
  const k = whole ? 'all' : `${x >> 4},${Math.floor(y / SLAB)},${z >> 4}`, cx = x >> 4, cy = Math.floor(y / SLAB), cz = z >> 4, news = fresh.size > 0 && (hurry || t0 - lastLook > 250);
  if (k !== key || news) { key = k; hurry = false; lastLook = t0; const ok = !whole && fill(); blind = !ok; if (ok) sight.look(cx, cy, cz); cullStats.cells = cullStats.seen = 0; later.clear();
    for (const [c, v] of views) { if (!ok) { if (v.on) apply(c, null); continue; } const on = new Uint8Array(v.cells.length); let n = 0, bits = 0, grow = false, soon = false, extra = 0; v.cells.forEach((q, i) => { const X = v.x * 4 + (q & 3), Y = Math.floor(q / 16), Z = v.z * 4 + (q >> 2 & 3), was = v.on ? v.on[i] : 127; if (sight.sees(X, Y, Z)) { on[i] = sides(cx - X, cy - Y, cz - Z, 1); n++; bits += ONES[on[i]]; if (sides(cx - X, cy - Y, cz - Z, 0) & ~was) grow = true; else if (on[i] & ~was) soon = true; } extra += ONES[was & ~on[i]]; });
      cullStats.cells += v.cells.length; cullStats.seen += n; if (grow) apply(c, on); else if (soon || extra > 12 && extra * 4 > bits) later.set(c, on); } } // появилось новое — сразу; лишнее убираем понемногу, а мелочь не трогаем
  for (const [c, on] of later) { later.delete(c); apply(c, on); if (performance.now() - t0 > 3) break; }
  if (whole) for (const l of chunkMeshes.values()) for (const m of l) m.visible = m.userData.on ?? m.visible; // снимок: вернуть и то, что было за краем экрана
  if (!renderer.shadowMap.needsUpdate) { cam.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const [c, v] of views) if (v.box.isEmpty() || !fr.intersectsBox(v.box)) for (const m of chunkMeshes.get(c) ?? []) m.visible = false; }
  crowd.hide(world.endless && !whole ? 64 * Math.max(1, Math.min(2.5, (dist() || Infinity) / 128)) : 0, whole || blind ? () => true : boxSeen);
  cullStats.ms = performance.now() - t0;
}
