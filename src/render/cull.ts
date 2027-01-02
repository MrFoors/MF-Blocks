// Рисуем только видимое. Кусок — одна сетка на материал, клетки 16×16×8 лежат в ней подряд; видимые ставим в начало и рисуем только их:
// лишних вызовов отрисовки нет, а пещеры под землёй (или земля над пещерой) не рисуются. Что видно — core/world/sight.ts.
// Грани, повёрнутые от камеры, тоже не рисуем: в клетке они разложены по сторонам, а с какой стороны камера — ясно по номерам клеток.
// Куски вне экрана отбрасываем по коробке видимых клеток: общая сфера куска высотой 384 блока попадает в кадр почти всегда.
// Карта тени рисует всё: спрятанный от глаз блок тень бросает (compose, shade). Сетки кусков лежат в общих буферах участков — ground.ts
import * as THREE from 'three';
import { SLAB, ck, ckXZ } from '../core/world/world.ts';
import { OPEN, Sight } from '../core/world/sight.ts';
import { world } from '../editor/edit.ts';
import * as mc from '../core/assets/mc.ts';
import { bareSky, chunkMeshes, lands, movers, stands, slabCache, wakeCells, type Sea } from './chunks.ts';
import { live } from './texarr.ts';
import { idle, laden, lay, onLost, regions, ship, strip, strips, type Slot } from './ground.ts';
import { me } from '../client/item/item.ts';
import { FAR, NEAR, thinAll, twigFar } from './thin.ts';
import { cam, crowd, dist, gfx, renderer, sun } from './scene.ts';

/** из чего сложена сетка: s — номер клетки в куске, d — в какую сторону смотрят грани (1 << 0…5, как DIRV; 64 — в любую), q — с какой грани (копии модели) начинается; on — какие стороны каких клеток рисуются (нет — все) */
type Part = { s: Uint16Array, d: Uint8Array, q: Uint32Array, n: number, on: Uint8Array | null, /** веточки листвы: 1 — уже растаяли; растения: насколько стойкие (h) ещё видны в клетке, 17 — никакие */ cut?: Uint8Array | null, /** растения: стойкость (thin.ts) */ h: Uint8Array, /** анимированные картинки по клеткам */ a?: Map<number, Set<THREE.Texture>>, /** видимое по клеткам, тройками: клетка, с какой грани, сколько */ run: number[], /** оно же без разбора клеток, парами: с какой грани, сколько */ flat: number[], /** flat для видеокарты: сколько номеров, с какого байта (место base прибавлено) */ fc?: Int32Array, fo?: Int32Array, base?: number, sum?: number, /** всё, что есть, парами (whole) */ whole?: number[] };
export function partOf(l: [cell: number, n: number, dir?: number, h?: number][]): Part { // циклом, а не Array.from: у большого куска тысячи записей, так втрое быстрее
  const k = l.length, s = new Uint16Array(k), d = new Uint8Array(k), h = new Uint8Array(k), q = new Uint32Array(k + 1); for (let i = 0; i < k; i++) { const e = l[i]; s[i] = e[0]; d[i] = 1 << (e[2] ?? 6); h[i] = e[3] ?? 0; q[i + 1] = q[i] + e[1]; }
  return { s, d, q, n: q[k], on: null, run: [], flat: [], h };
}

let scratch = new Uint32Array(6 * 4096); /** место для порядка граней воды (chunks.ts, sortCell): в видеокарту он уходит сразу */ export const room = (n: number) => scratch.length < n ? scratch = new Uint32Array(n * 2) : scratch;
/** новая сетка: что из неё видно, скажет ближайший cull — тогда и разложим, один раз, а не сначала всю */
export function raw(m: THREE.Mesh) { m.userData.raw = true; if ((m as any).isInstancedMesh) (m as THREE.InstancedMesh).count = 0; else m.geometry.drawRange.count = 0; }
/** какие отрезки сетки рисовать. Прозрачное переставляет сортировка (chunks.ts, sortMesh) */
export function order(m: THREE.Mesh, on: Uint8Array | null = null, /** полупрозрачное — сортировать заново */ full = false) {
  const p = m.userData.part as Part; p.on = on; full ||= m.userData.raw || !m.userData.slot; m.userData.raw = false; m.userData.anims = null; if (p.a) { const s = m.userData.anims = new Set<THREE.Texture>(); for (const [c, l] of p.a) if (!on || on[c]) for (const t of l) s.add(t); } if (m.userData.tc) { m.userData.sorted = false; if (full) for (const e of m.userData.sea as Sea[]) e.at = null; return; }
  if ((m as any).isInstancedMesh) return orderInst(m as THREE.InstancedMesh, p, on);
  if (!m.userData.slot) { const hid = !shows(m, on); if (hid || soft && laden() && away(m) > SOFT) { (hid ? dozing : debt).add(m); m.geometry.drawRange.count = 0; p.run = []; p.flat = []; return; } lay(m, ...m.userData.home as [number, number]); }
  runs(m, p, on);
}
/** ОТРЕЗКИ. Грани клетки лежат подряд по сторонам, клетки — подряд в сетке; порядок граней у всей земли один и тот же (ground.ts, pattern), поэтому показать или спрятать — значит только выбрать другие отрезки, видеокарте ничего не отправляется.
 *  Спрятанное между двумя видимыми, если его мало (span.gap граней), рисуется заодно: отрезков меньше, а на картинке его не видно. Погашенное правкой (fade) и растаявшие растения (cut) — никогда */
export const span = { gap: 16 }; // 48 → 16: Redmi, бамбук, 30.12 — 39,0 → 39,8 FPS; без пропуска вовсе — 37,0
function runs(m: THREE.Mesh, p: Part, on: Uint8Array | null) {
  const cut = m.userData.twig || m.userData.deco ? p.cut : null, run: number[] = p.run = [], flat: number[] = p.flat = [], { gap } = span; p.base = undefined; let seen = 0, end = -1, stop = true;
  for (let j = 0; j < p.s.length; j++) { const s = p.s[j], a = p.q[j], b = p.q[j + 1]; if (!p.d[j] || cut && cut[s] > p.h[j]) { stop = true; continue; } if (on && !(on[s] & p.d[j])) continue;
    const near = !stop && a - end <= gap, f = flat.length, w = run.length; if (near) flat[f - 1] = b - flat[f - 2]; else flat.push(a, b - a); if (near && run[w - 3] === s) run[w - 1] = b - run[w - 2]; else run.push(s, a, b - a); seen += b - a; end = b; stop = false; }
  m.geometry.drawRange.count = seen * 6;
}
/** всё, кроме погашенного, — для карты тени */
function whole(p: Part) { if (p.whole) return p.whole; const l: number[] = p.whole = []; let end = -1; for (let j = 0; j < p.s.length; j++) if (p.d[j]) { const a = p.q[j], b = p.q[j + 1]; if (a === end) l[l.length - 1] += b - a; else l.push(a, b - a); end = b; } return l; }
/** СПРЯТАННОЕ НЕ ОТПРАВЛЯЕМ. Пещеры под игроком не рисовались, но их вершины уходили в видеокарту вместе с куском — 40–46 % всей собранной земли (заметил пользователь, замер 2026-12-27). Теперь сетка получает место в буфере (lay), когда хоть одна её клетка стала видна: вершины на странице уже готовы, поэтому в том же кадре. Сетки куска поделены снизу вверх (lots), и глубина — в своих.
 *  С тенями — всё сразу: спрятанный блок тень бросает */
export function shows(m: THREE.Mesh, on: Uint8Array | null) { if (!on || sunOn()) return true; const p = m.userData.part as Part; for (let j = 0; j < p.s.length; j++) if (p.d[j] && on[p.s[j]] & p.d[j]) return true; return false; }
/** кусок склеивают: какие клетки видны сейчас. Нового в карте ещё нет — ставим его туда и смотрим; null — не узнать (карту пора строить заново) */
export function seenNow(k: number, x: number, z: number, cells: number[]): ((cell: number) => boolean) | null {
  const v = views.get(k); if (blind || cullOff.on || sunOn()) return null;
  if (!v || v.raw) { if (!a || x * 4 <= a[0] || x * 4 + 3 >= b[0] || z * 4 <= a[2] || z * 4 + 3 >= b[2]) return null; const X = x * 4, Z = z * 4; for (const c of cells) { const y = Math.floor(c / 16); if (y <= a[1] || y >= b[1]) return null; }
    /* по прежнему обходу: на месте куска было пусто до земли соседей (hollow), и видным выйдет всё, что выше неё. Это лишь порядок — что видеокарте первым; точно скажет ближайший cull. Раньше ради этого обходили весь мир — ещё раз на каждый новый кусок, почти половина всех обходов в полёте */ const l = new Set(cells.filter(c => sight.sees(X + (c & 3), Math.floor(c / 16), Z + (c >> 2 & 3)))); return c => l.has(c); }
  if (!v.on) return () => true; const s = new Set<number>(), all = new Set(v.cells); v.cells.forEach((c, i) => { if (v.on![i]) s.add(c); }); return c => s.has(c) || !all.has(c); }
// ОТКРЫЛОСЬ СРАЗУ МНОГО. Вылетел из-за холма или к каньону — всё, что было спрятано, уходило видеокарте в одном кадре: до 7 МБ при пределе 0,4 (замер 2026-12-29), и через кадр-два телефон замирал на 100 мс.
// Теперь спрятанное у поверхности уходит заранее, по детали за кадр, пока видеокарта свободна; а если открылось раньше — ближнее сразу, дальнее в следующих кадрах, от ближних к дальним. Пещеры внизу по-прежнему не отправляем
/** спрятано, места в буфере нет */ const dozing = new Set<THREE.Mesh>(); /** видно, но ждёт следующего кадра */ const debt = new Set<THREE.Mesh>(); export const owing = () => debt.size > 0; /** в кадре есть земля, которой ещё нет у видеокарты */ export const bare = () => owing() || fresh.size > 0 || [...must.values()].some(m => fr.intersectsBox(m.box)); /** дальнее (больше SOFT блоков) может и подождать */ let soft = false; const SOFT = 32;
const keyOf = (m: THREE.Mesh) => ck(...m.userData.home as [number, number]), alive = (m: THREE.Mesh) => !m.userData.slot && !!chunkMeshes.get(keyOf(m))?.includes(m), away = (m: THREE.Mesh) => { const [x, z] = m.userData.home, p = cam.position; const [lo, hi] = tall(m); return Math.hypot(Math.max(x * 64 - p.x, 0, p.x - x * 64 - 64), Math.max(lo - p.y, 0, p.y - hi) / 2 /* летишь высоко — земля прямо под тобой не дальняя: её отсутствие и видно лучше всего */, Math.max(z * 64 - p.z, 0, p.z - z * 64 - 64)); };
/** от какой до какой высоты деталь */ function tall(m: THREE.Mesh): [number, number] { let h = m.userData.tall as [number, number] | undefined; if (h) return h; const v = views.get(keyOf(m)); if (!v) return [-Infinity, Infinity]; h = [Infinity, -Infinity]; for (const s of (m.userData.part as Part).s) { const y = Math.floor(v.cells[s] / 16) * SLAB; h[0] = Math.min(h[0], y); h[1] = Math.max(h[1], y + SLAB); } return m.userData.tall = h; }
/** деталь не глубже 16 блоков под самым низким местом куска */
function high(m: THREE.Mesh) {
  let h = m.userData.high as boolean | undefined; if (h !== undefined) return h; const [x, z] = m.userData.home, v = views.get(keyOf(m)); if (!v) return false; let top = Infinity; for (const [a, b] of [[32, 32], [12, 12], [52, 12], [12, 52], [52, 52]]) top = Math.min(top, world.top(x * 64 + a, z * 64 + b));
  return m.userData.high = tall(m)[1] > top - 16;
}
function catchUp() { let sentOne = false;
  if (debt.size) for (const m of [...debt].sort((a, b) => away(a) - away(b))) { if (alive(m)) { if (laden() && sentOne) break; sentOne = true; /* по одной — всегда, даже если кадр уже полон: иначе земля в кадре ждала, пока не кончится всё прочее */ order(m, views.get(keyOf(m))?.on ?? null); } debt.delete(m); }
  if (dozing.size && !debt.size && !sunOn() && idle()) { let best: THREE.Mesh | null = null, d = Infinity; for (const m of dozing) { if (!alive(m)) { dozing.delete(m); continue; } if (!high(m)) continue; const q = away(m); if (q < d) { d = q; best = m; } }
    if (best) { dozing.delete(best); lay(best, ...best.userData.home as [number, number]); raw(best); } } // raw: вершины на месте, порядок граней запишет order(), когда станет видно
}
/** новый кусок: видимое — видеокарте понемногу, покажется, когда уйдёт всё. false — ещё не всё */
function staged(k: number, on: Uint8Array | null) { for (const m of chunkMeshes.get(k) ?? []) if (m.userData.home && !m.userData.slot && shows(m, on)) { if (laden()) return false; lay(m, ...m.userData.home as [number, number]); } return true; }
/** сверка (audit.ts): видно, а не рисуется — показать. Сколько таких сеток */
export function unhide(k: number) { const v = views.get(k); let n = 0; if (v && !v.raw && !must.has(k)) for (const m of lands.get(k) ?? []) { const u = m.userData; if (u.deco || u.twig || u.tc || debt.has(m) || !shows(m, v.on) || u.slot && !u.raw && u.part.run.length) continue; order(m, v.on); n++; } return n; }
/** клетки (номера в куске) перестроены отдельно — погасить их здесь. Их отрезки больше не рисуются; false — гасить больше нечего, сетка пуста */
export function fade(m: THREE.Mesh, gone: Set<number>): boolean {
  const p = m.userData.part as Part; let hit = false, left = false; for (let j = 0; j < p.s.length; j++) if (p.d[j]) if (gone.has(p.s[j])) hit = true; else left = true;
  if (!hit || !left) return left; const on = p.on; if (m.userData.raw || m.userData.home && !m.userData.slot) { for (let j = 0; j < p.s.length; j++) if (gone.has(p.s[j])) p.d[j] = 0; return true; }
  if ((m as any).isInstancedMesh || m.userData.tc) { for (let j = 0; j < p.s.length; j++) if (gone.has(p.s[j])) p.d[j] = 0; order(m, on, true); return true; }
  for (let j = 0; j < p.s.length; j++) if (gone.has(p.s[j])) p.d[j] = 0; p.whole = undefined; runs(m, p, on); return true;
}
/** копии модели: место — три последних числа матрицы, остальное у всех одно */
function orderInst(m: THREE.InstancedMesh, p: Part, on: Uint8Array | null) {
  const ps = m.userData.ps as number[], M = m.instanceMatrix.array, ic = m.instanceColor?.array, col = ic && (m.userData.col ||= ic.slice()); let k = 0, seen = 0;
  for (const want of on && sunOn() ? [1, 0] : [1]) { for (let j = 0; j < p.s.length; j++) { if (!p.d[j]) continue; if (on && (on[p.s[j]] ? 1 : 0) !== want) continue;
      for (let i = p.q[j] * 3, e = p.q[j + 1] * 3; i < e; i += 3, k++) { const o = k * 16 + 12, q = k * 3; M[o] = ps[i]; M[o + 1] = ps[i + 1]; M[o + 2] = ps[i + 2]; if (col) { ic[q] = col[i]; ic[q + 1] = col[i + 1]; ic[q + 2] = col[i + 2]; } } }
    if (want) seen = k; }
  m.count = seen; m.userData.none = !k; m.visible = !!k && m.userData.on !== false; /* рисовать нечего — и не обходим */ m.instanceMatrix.needsUpdate = true; if (ic) m.instanceColor!.needsUpdate = true;
  m.onBeforeShadow = () => { m.count = k; }; m.onAfterShadow = () => { m.count = seen; };
}

type View = { x: number, z: number, cells: number[], again: boolean, /** в кадре: 0 — нет, 1 — весь, 2 — краем, тогда part — какие клетки */ vis: number, part: Uint8Array | null, /** сетки ещё не разложены */ raw: boolean, on: Uint8Array | null, box: THREE.Box3, cut: Uint8Array | null, /** клетки, где веточки листвы уже растаяли */ bald: Uint8Array | null, /** весь кусок дальше последних растений */ past?: boolean };
const views = new Map<number, View>(), fresh = new Set<number>(), later = new Map<number, Uint8Array>(), must = new Map<number, { on: Uint8Array, box: THREE.Box3 }>(), sight = new Sight();
let a: number[] | null = null, b: number[] = [], key = '', hurry = false, lastLook = 0; // a, b — границы сетки клеток
/** дальше этого новый кусок ждёт общего взгляда, раз в четверть секунды: при 32 чанках они приходят десятками в секунду, и каждый раз видимое искалось заново по всему миру — четверть времени страницы (ноутбук пользователя 2027-01-02) */ const SOON = 160;
/** кусок собран: что видно — смотрим сразу, до этого его сетки не разложены (raw) */
export function built1(k: number, x: number, z: number, cells: number[], /** склеен заново: прежняя картинка убрана, ждать нельзя */ again = false) { views.set(k, { x, z, cells, again, raw: true, vis: 0, part: null, on: null, box: boxOf(x, z, cells, null), cut: null, bald: null }); thins.add(k); fresh.add(k); later.delete(k); must.delete(k); if (again || Math.hypot(x * 64 + 32 - cam.position.x, z * 64 + 32 - cam.position.z) < SOON) hurry = true; }
/** правка нескольких клеток: новые сетки — с тем же видимым, что у куска; открылся проход — посмотреть сразу */
export function patched1(k: number, list: THREE.Mesh[]) { const v = views.get(k); if (!v) return; for (const m of list) { if (m.userData.deco) m.userData.part.cut = v.cut; else if (m.userData.twig) m.userData.part.cut = v.bald; order(m, v.on); } fresh.add(k); hurry = true; }
export function gone1(k: number) { views.delete(k); fresh.add(k); later.delete(k); must.delete(k); }
function boxOf(x: number, z: number, cells: number[], on: Uint8Array | null) { // с запасом: модели бывают больше блока
  let x0 = 9, x1 = -9, y0 = 1e9, y1 = -1e9, z0 = 9, z1 = -9; for (let i = 0; i < cells.length; i++) { if (on && !on[i]) continue; const c = cells[i], X = c & 3, Z = c >> 2 & 3, Y = Math.floor(c / 16); if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z; }
  const o = new THREE.Box3(); if (x1 < 0) return o; o.min.set(x * 64 + x0 * 16 - 2, y0 * SLAB - 2, z * 64 + z0 * 16 - 2); o.max.set(x * 64 + x1 * 16 + 17, y1 * SLAB + SLAB + 1, z * 64 + z1 * 16 + 17); return o;
}
const V = new THREE.Vector3();

/** клетки куска — на карту; clear — остальные в его столбцах пустые. Каждая пишется один раз, сразу верной: тогда видно, что карта прежняя, и искать видимое заново не нужно (Sight.look) */
let col = new Uint16Array(0);
function column(x: number, z: number, cells: number[], cache: { get(c: number): { see: number } | undefined } | undefined, clear: boolean, /** ниже этой высоты (в клетках) — глухо */ shut = -Infinity) {
  const X = x * 4, Z = z * 4, y0 = a![1], n = (b[1] - y0 + 1) * 16; if (clear) { if (col.length < n) col = new Uint16Array(n); col.fill(OPEN, 0, n); if (shut > y0) col.fill(0, 0, Math.min(n, (shut - y0) * 16)); }
  for (const c of cells) { const see = cache?.get(c)?.see ?? OPEN; if (clear) col[c - y0 * 16] = see; else sight.set(X + (c & 3), Math.floor(c / 16), Z + (c >> 2 & 3), see); }
  if (clear) for (let i = 0; i < n; i++) sight.set(X + (i & 3), y0 + (i >> 4), Z + (i >> 2 & 3), col[i]);
}
/** карта клеток: новые и ушедшие куски; вышли за границы — вся заново. false — мир слишком велик */
function fill() {
  const put = (k: number, clear: boolean) => { if (views.has(k)) column(...ckXZ(k) as [number, number], views.get(k)!.cells, slabCache.get(k), clear); else hollow(k); };
  /** НЕТ КУСКА — НЕТ И ОКНА В ПЕЩЕРЫ. На карте пустое место было прозрачным до самого дна, и сквозь него «виднелись» все пещеры, что выходят к его краю: их и собирали, и рисовали, пока не приходила земля (догадка пользователя 2026-12-31). Ниже самого низкого места у соседей считаем его глухим */
  const hollow = (k: number) => { const [x, z] = ckXZ(k); if (bareSky(k)) return column(x, z, [], undefined, true); let t = Infinity; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (views.has(ck(x + dx, z + dz))) for (let i = 4; i < 64; i += 14) t = Math.min(t, world.top((x + dx) * 64 + (dx ? dx > 0 ? 0 : 63 : i), (z + dz) * 64 + (dz ? dz > 0 ? 0 : 63 : i))); if (t < Infinity) column(x, z, [], undefined, true, Math.floor(t / SLAB) - 1); };
  const around = (k: number) => { const [x, z] = ckXZ(k); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = ck(x + dx, z + dz); if (!views.has(n) && fits(n)) hollow(n); } };
  const fits = (k: number) => { const [x, z] = ckXZ(k), v = views.get(k); return x * 4 > a![0] && x * 4 + 3 < b[0] && z * 4 > a![2] && z * 4 + 3 < b[2] && (!v || !v.cells.length || Math.floor(v.cells[0] / 16) > a![1] && Math.floor(v.cells[v.cells.length - 1] / 16) < b[1]); };
  if (a && [...fresh].every(k => !views.has(k) || fits(k))) { for (const k of fresh) if (fits(k)) put(k, true); for (const k of fresh) around(k); fresh.clear(); return true; }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const v of views.values()) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); if (v.cells.length) { y0 = Math.min(y0, Math.floor(v.cells[0] / 16)); y1 = Math.max(y1, Math.floor(v.cells[v.cells.length - 1] / 16)); } }
  if (x0 > x1 || y0 > y1) { a = null; return false; } a = [x0 * 4 - 5, y0 - 1, z0 * 4 - 5]; b = [x1 * 4 + 8, y1 + 2, z1 * 4 + 8]; if (!sight.size(a, b)) { a = null; return false; }
  for (const k of views.keys()) put(k, false); for (const k of views.keys()) around(k); fresh.clear(); return true;
}
/** в этой сетке видно то же, что и было: порядок граней прежний, отправлять нечего */
function same(m: THREE.Mesh, on: Uint8Array | null) { const p = m.userData.part as Part, was = p.on; if (m.userData.raw || !on !== !was) return false; if (on) for (const c of p.s) if (on[c] !== was![c]) return false; p.on = on; return true; }
function apply(k: number, on: Uint8Array | null, all = false) { const v = views.get(k); if (!v) return; v.on = on; v.raw = false; v.box = boxOf(v.x, v.z, v.cells, on); for (const m of chunkMeshes.get(k) ?? []) if (all || !same(m, on)) order(m, on, all); cullStats.moved++; }
// ─── РАСТЕНИЯ ВДАЛИ (thin.ts) ───
let thinKey = ''; /** куски, где ещё не пересчитали, и сетки, где ещё не переложили */ const thins = new Set<number>(), thinM = new Map<THREE.Mesh, number>();
/** сколько растений нужно в клетках: по расстоянию от камеры до клетки. Место камеры — с шагом 4 блока: пока она рядом с ним, растаявшее не понадобится, а ещё 4 блока — запас на то, что считаем не сразу. Поэтому не спешим: считаем по куску, перекладываем по сетке, пока есть время.
 *  Раньше считали от клетки до клетки, с запасом до 24 блоков, и половина граней растений в кадре уже растаяла (джунгли: 5,6 тыс. из 12,2, замер 2026-12-30).
 *  Раньше все куски считались в одном кадре, и на Redmi это бывало 14 мс (запись главного, 2026-12-26) */
/** черновики: чаще всего ничего не сменилось, и новые массивы на каждый кусок были лишними */ let cutS = new Uint8Array(0), baldS = new Uint8Array(0);
function thin(p: THREE.Vector3, all: boolean, whole: boolean) {
  const x = Math.round(p.x / 4) * 4, y = Math.round(p.y / 4) * 4, z = Math.round(p.z / 4) * 4, bush = twigFar(gfx.leaves === 'own'), k = all && bush === Infinity ? 'all' : `${all},${x},${y},${z}`, end = whole ? Infinity : performance.now() + 2; // своя листва тает и тогда, когда трава видна вся
  if (k !== thinKey) { thinKey = k; for (const c of views.keys()) thins.add(c); }
  /** от камеры до клетки по оси: номер клетки, её размер */ const gap = (c: number, s: number, at: number) => Math.max(0, c * s - .5 - at, at - c * s + .5 - s);
  for (const c of thins) { thins.delete(c); const v = views.get(c), l = chunkMeshes.get(c); if (!v) continue; const past = !all && v.past && v.cut && v.bald && Math.hypot(gap(v.x, 64, x), gap(v.z, 64, z)) - 7.5 >= FAR; if (past || !l?.some(m => m.userData.deco || m.userData.twig)) continue; // весь кусок и был, и остался за краем растений
    const n = v.cells.length; if (cutS.length < n) { cutS = new Uint8Array(n * 2); baldS = new Uint8Array(n * 2); } const cut = cutS, bald = baldS; let deco = !v.cut, moult = !v.bald; const h = [0, 1, 2, 3].map(i => gap(v.x * 4 + i, 16, x) ** 2), w = [0, 1, 2, 3].map(i => gap(v.z * 4 + i, 16, z) ** 2);
    for (let i = 0; i < n; i++) { const q = v.cells[i], up = gap(Math.floor(q / 16), SLAB, y), r = Math.max(0, Math.sqrt(h[q & 3] + up * up + w[q >> 2 & 3]) - 7.5), d = all ? 0 : r;
      bald[i] = r >= bush ? 1 : 0; cut[i] = d >= FAR ? 17 : Math.max(0, Math.floor((d - NEAR) / (FAR - NEAR) * 16)); if (v.bald && v.bald[i] !== bald[i]) moult = true; if (v.cut && v.cut[i] !== cut[i]) deco = true; }
    v.past = !all && Math.hypot(gap(v.x, 64, x), gap(v.z, 64, z)) - 7.5 >= FAR; if (deco) v.cut = cut.slice(0, n); if (moult) v.bald = bald.slice(0, n); if (deco || moult) for (const m of l) if (m.userData.deco ? deco : moult && m.userData.twig) thinM.set(m, c);
    if (performance.now() > end) break; }
  for (const [m, c] of thinM) { thinM.delete(m); const v = views.get(c); if (!v || !chunkMeshes.get(c)?.includes(m)) continue; /* кусок собран заново */ m.userData.part.cut = m.userData.deco ? v.cut : v.bald; if (!m.userData.raw) order(m, v.on); if (performance.now() > end || laden()) break; }
}
// ─── ЧТО РИСОВАТЬ В ЭТОМ КАДРЕ ───
// Кусок 64×64 попадает в кадр и одним углом: в лесу треть граней — мимо экрана (замер на телефоне 2026-12-26). Рисуем полосами номеров вершин — по клеткам, со всех кусков участка одной командой (ground.ts)
const F = new Float64Array(24); // плоскости экрана числами: клеток тысячи, а проверяем каждый кадр
/** коробка: 0 — мимо экрана, 1 — вся в нём, 2 — краем */
function inside(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  let all = 1; for (let i = 0; i < 24; i += 4) { const a = F[i], b = F[i + 1], c = F[i + 2], d = F[i + 3]; if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + d < 0) return 0; if (a * (a > 0 ? x0 : x1) + b * (b > 0 ? y0 : y1) + c * (c > 0 ? z0 : z1) + d < 0) all = 2; } return all;
}
function frame(whole: boolean) {
  fr.planes.forEach((q, i) => { F[i * 4] = q.normal.x; F[i * 4 + 1] = q.normal.y; F[i * 4 + 2] = q.normal.z; F[i * 4 + 3] = q.constant; });
  for (const v of views.values()) { const { min: a, max: b } = v.box; if (whole) { v.vis = 1; continue; } v.vis = a.x > b.x ? 0 : inside(a.x, a.y, a.z, b.x, b.y, b.z); if (v.vis !== 2) continue;
    const { cells, on } = v, vis = v.part ??= new Uint8Array(cells.length); for (let i = 0; i < cells.length; i++) { if (on && !on[i]) { vis[i] = 0; continue; } const c = cells[i], X = v.x * 64 + (c & 3) * 16, Y = Math.floor(c / 16) * SLAB, Z = v.z * 64 + (c >> 2 & 3) * 16; vis[i] = inside(X - 2, Y - 2, Z - 2, X + 17, Y + SLAB + 1, Z + 17) ? 1 : 0; } }
}
/** отрезки куска — сразу числами для видеокарты: целый кусок копируется разом */
function packStrips(q: Part, base: number) { const l = q.flat, n = l.length >> 1, c = q.fc = new Int32Array(n), o = q.fo = new Int32Array(n); let sum = 0; for (let j = 0; j < n; j++) { sum += c[j] = l[j * 2 + 1] * 6; o[j] = (base + l[j * 2]) * 24; } q.base = base; q.sum = sum; }
let near: [number, number][] = [];
/** полосы участков — после сортировки воды, перед самым кадром. Куски — от ближних к дальним: ближняя земля закрывает дальнюю, и её точки видеокарта не считает; полупрозрачное — наоборот, клетками: на ровной решётке клетка, до которой меньше шагов, никогда не загорожена той, до которой больше */
export function compose() {
  const p = cam.position, X = Math.floor(p.x + .5) >> 4, Y = Math.floor(Math.floor(p.y + .5) / SLAB), Z = Math.floor(p.z + .5) >> 4, sea: [Slot, Sea][][] = [], shade = renderer.shadowMap.needsUpdate && sunOn(); for (const r of regions.values()) { r.draw.n = r.draw.total = r.shade.n = r.shade.total = 0; }
  near = []; for (const [k, v] of views) if (v.vis || shade) { const x = v.x * 64 - .5, z = v.z * 64 - .5; /* полблока: блок стоит серединой на целом числе. Без этого у стыка ближним считался чужой кусок, и сквозь лёд шла тёмная полоса */ near.push([Math.hypot(Math.max(x - p.x, 0, p.x - x - 64), Math.max(z - p.z, 0, p.z - z - 64)), k]); } near.sort((a, b) => a[0] - b[0]);
  const run = (k: number) => { const v = views.get(k)!; for (const m of lands.get(k) ?? []) { const s = m.userData.slot as Slot | null; if (!s || m.userData.raw) continue; if (m.userData.tc) { if (m.visible && v.vis) for (const e of m.userData.sea as Sea[]) if (e.seen && (v.vis === 1 || v.part![e.s])) (sea[Math.abs(e.x - X) + Math.abs(e.y - Y) + Math.abs(e.z - Z)] ??= []).push([s, e]); continue; } const q = m.userData.part as Part, base = s.q, d = s.r.draw, n = m.geometry.drawRange.count;
      if (shade && m.castShadow) { const l = whole(q); for (let j = 0; j < l.length; j += 2) strip(s.r.shade, l[j + 1] * 6, (base + l[j]) * 6); } if (!m.visible || !v.vis || !n) continue; if (v.vis === 1) { if (q.base !== base) packStrips(q, base); strips(d, q.fc!, q.fo!, q.sum!); continue; }
      const { run } = q, vis = v.part!; for (let j = 0; j < run.length; j += 3) if (vis[run[j]]) strip(d, run[j + 2] * 6, (base + run[j + 1]) * 6); } };
  for (const [, k] of near) run(k); for (let i = sea.length - 1; i >= 0; i--) for (const [s, e] of sea[i] ?? []) strip(s.r.draw, e.seen * 6, (s.q + e.q) * 6);
  for (const r of regions.values()) { const m = r.mesh; m.visible = r.draw.n + r.shade.n > 0; m.castShadow = r.shade.n > 0; m.geometry.drawRange.count = Math.max(r.draw.total, r.shade.total);
    if ((m.material as THREE.Material).transparent) m.renderOrder = -1e-6 * (1 + Math.hypot(Math.max(r.x - .5 - p.x, 0, p.x - r.x - 255.5), Math.max(r.z - .5 - p.z, 0, p.z - r.z - 255.5))); } // чуть меньше нуля: вода — раньше частиц, как в игре
  ship();
}
export const cullStats = { cells: 0, seen: 0, moved: 0, ms: 0 };
/** для замера: рисовать всё */ export const cullOff = { on: false };

let blind = true; // что видно — неизвестно: рисуем всё
/** ни одной из этих клеток куска не видно */
export function unseen(k: number, cells: Iterable<number>) { if (blind || cullOff.on) return false; const [x, z] = ckXZ(k); for (const q of cells) { const c = [x * 4 + (q & 3), Math.floor(q / 16), z * 4 + (q >> 2 & 3)]; if (sight.seesBox(c, c)) return false; } return true; }
/** какие из этих клеток куска видны, рядом с видимыми (покажутся первыми) или нужны и так (keep); куска на карте ещё нет — никакие */
export function showing(k: number, cells: Set<number>, keep: ((q: number) => boolean) | null): Iterable<number> & { length?: number, size?: number } { if (blind || cullOff.on) return cells; if (!views.has(k)) return []; const [x, z] = ckXZ(k); return sight.around(x * 4, z * 4, cells, keep); }
const boxSeen = (x: number, y: number, z: number, r: number, h: number) => sight.seesBox([Math.floor((x - r) / 16), Math.floor((y - .5) / SLAB), Math.floor((z - r) / 16)], [Math.floor((x + r) / 16), Math.floor((y + h + .5) / SLAB), Math.floor((z + r) / 16)]);
const MB = new THREE.Box3(), MV = new THREE.Vector3(), sunOn = () => sun.castShadow;
const ONES = Uint8Array.from({ length: 128 }, (_, i) => { let n = 0; for (; i; i &= i - 1) n++; return n; });
/** какие стороны клетки видны с лица: камера в dx, dy, dz клетках от неё. near — на столько клеток раньше срока: к нужному дню сетка уже готова, без рывка */
const sides = (dx: number, dy: number, dz: number, near: number) => 64 | (dx >= -near ? 1 : 0) | (dx <= near ? 2 : 0) | (dy >= -near ? 4 : 0) | (dy <= near ? 8 : 0) | (dz >= -near ? 16 : 0) | (dz <= near ? 32 : 0);
const fr = new THREE.Frustum(), pv = new THREE.Matrix4();
/** тени включили: в сетках не хватает спрятанных клеток */
export function reorder() { for (const [k, v] of views) if (!v.raw) apply(k, v.on, true); }
onLost.f = reorder;
/** обход и список видимого клеток; slow — порциями, по SLICE мс за раз */ let survey: Generator<void> | null = null, spot = [NaN, NaN, NaN]; const SLICE = 1.5;
function* look(whole: boolean, cx: number, cy: number, cz: number, slow: boolean): Generator<void> {
  let t = performance.now(); const late = () => slow && performance.now() - t > SLICE, ok = !whole && fill();
  if (ok && sight.begin(cx, cy, cz)) while (!sight.step(slow ? 2000 : Infinity)) if (late()) { yield; t = performance.now(); }
  blind = !ok; cullStats.cells = cullStats.seen = 0;
  for (const [c, v] of views) { if (late()) { yield; t = performance.now(); } if (fresh.has(c) && slow || views.get(c) !== v) continue; /* пришёл, пока считали: его клеток на карте ещё нет */ later.delete(c); must.delete(c); if (!ok) { if (v.on || v.raw) apply(c, null); continue; } const { cells, on: old } = v, on = new Uint8Array(cells.length); let n = 0, bits = 0, grow = false, soon = false, extra = 0;
    for (let i = 0; i < cells.length; i++) { const q = cells[i], X = v.x * 4 + (q & 3), Y = Math.floor(q / 16), Z = v.z * 4 + (q >> 2 & 3), was = old ? old[i] : 127; if (sight.sees(X, Y, Z)) { const o = on[i] = sides(cx - X, cy - Y, cz - Z, 1); n++; bits += ONES[o]; if (o & ~was) if (sides(cx - X, cy - Y, cz - Z, 0) & ~was) grow = true; else soon = true; } extra += ONES[was & ~on[i]]; }
    cullStats.cells += v.cells.length; cullStats.seen += n; if (grow || v.raw) must.set(c, { on, box: boxOf(v.x, v.z, v.cells, on) }); else if (soon || extra > 12 && extra * 4 > bits) later.set(c, on); }
  wakeCells(); // появилось новое — до того, как попадёт в кадр; лишнее убираем понемногу, а мелочь не трогаем
}
/** перед кадром; whole — показать всё (снимок постройки с другого места) */
export function cull(whole = false) {
  const t0 = performance.now(), p = cam.position, x = Math.floor(p.x + .5), y = Math.floor(p.y + .5), z = Math.floor(p.z + .5), at = world.at(x, y, z), shot = whole;
  whole ||= cullOff.on || (!me.w || me.w.ghost) && !!at && !!mc.READY.get(at)?.opaque; // редактор и наблюдатель (Camera: smartCull = false): камера внутри блока — видно насквозь. В «Прогулке» обзор тогда закрыт самим блоком (walk.ts, wallOverlay), и открывать все пещеры не нужно
  const k = whole ? 'all' : `${x >> 4},${Math.floor(y / SLAB)},${z >> 4}`, cx = x >> 4, cy = Math.floor(y / SLAB), cz = z >> 4, news = fresh.size > 0 && (hurry || t0 - lastLook > 250);
  // ОБХОД ПОРЦИЯМИ. При 32 чанках он и список видимого клеток — 20–45 мс разом, и в полёте это рывок по нескольку раз в секунду (ноутбук пользователя, 2027-01-02). Перешли в соседнюю клетку или пришло дальнее — считаем по SLICE мс за кадр, а видно пока прежнее (у игры это тоже отдельная работа, SectionOcclusionGraph).
  // Сразу, как раньше: первый раз, прыжок далеко, снимок, сборка или правка рядом (hurry)
  if (k !== key || news) { const near = !whole && !blind && !hurry && !sunOn() && spot.every((v, i) => Math.abs(v - [cx, cy, cz][i]) < 2);
    if (!near || !survey) { key = k; hurry = false; lastLook = t0; spot = [cx, cy, cz]; survey = look(whole, cx, cy, cz, near); } }
  if (survey && survey.next().done) survey = null;
  if (whole) for (const [c, v] of views) if (v.raw) apply(c, null); // снимок сразу после сборки
  cam.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  catchUp(); const late = !whole && !sunOn(); for (const [c, m] of must) if (sunOn() || fr.intersectsBox(m.box) || performance.now() - t0 < 3 && !laden()) { const v = views.get(c); if (v?.raw && !v.again && !staged(c, m.on)) continue; must.delete(c); soft = late; apply(c, m.on); soft = false; } // за краем экрана — в следующих кадрах: резкий перенос камеры без рывка
  thinAll.value = shot || gfx.deco === 'all' ? 1 : 0; thin(p, !!thinAll.value, shot);
  for (const [c, on] of later) { if (laden()) break; later.delete(c); apply(c, on); if (performance.now() - t0 > 3) break; }
  frame(whole); const shade = renderer.shadowMap.needsUpdate; // тень бросает и то, что за краем
  for (const [c, g] of stands) g.visible = whole || shade || !!views.get(c)?.vis; // копии моделей; общим сеткам хватит v.vis
  const far = world.endless && !whole ? 64 * Math.max(1, Math.min(2.5, (dist() || Infinity) / 128)) * (gfx.beasts ?? 1) : 0, shown: Parameters<(typeof crowd)[0]>[1] = whole || blind ? () => true : sunOn() ? boxSeen : (x, y, z, r, h) => fr.intersectsBox(MB.set(V.set(x - .5 - r, y - 1, z - .5 - r), MV.set(x - .5 + r, y + h + .5, z - .5 + r))) && boxSeen(x, y, z, r, h); for (const f of crowd) f(far, shown); // за краем экрана — тоже, если нет теней: тень моба видна и без него
  live.clear(); for (const [c, l] of movers) if (views.get(c)?.vis) for (const m of l) if (m.visible && m.userData.anims) for (const t of m.userData.anims) live.add(t);
  cullStats.ms = performance.now() - t0;
}
