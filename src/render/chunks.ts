import '../editor/edit.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import { BIOMES, biomeColor, blendColor, type Tint } from '../core/world/biomes.ts';
import * as mc from '../core/assets/mc.ts';
import { CH, SLAB, cellId, ck, ckXZ } from '../core/world/world.ts';
import { compact, overlayTiles, pick } from '../core/assets/ctm.ts';
import { arrMat, flushArr, layerOf, leafLayer } from './texarr.ts';
import { took } from './prof.ts';
import { st } from '../client/state.ts';
import { appear } from './lit.ts';
import { DESK, cam, fitSun, gfx, wake, renderer, scene, shadowFloor, sun, dist } from './scene.ts';
import { world } from '../editor/edit.ts';
import { saveWorld } from '../client/save.ts';
import { ui } from '../editor/tools.ts';
import { g, list } from '../client/ui/inventory.ts';
import { fluidOf, solid as fSolid, corners, flowVec } from '../core/world/fluid.ts';
import { info as gInfo, FLAG } from '../core/world/game.ts';
import { links } from '../core/world/sight.ts';
import { built1, fade, patched1, gone1, order, partOf, unseen } from './cull.ts';
import { lush, lushMat } from './lush.ts';
import { FAR, LUSH, TWIG, WEED, hardy } from './thin.ts';

export let queued = false, maxY = 0, shadowsOn = true, tris = 0, budget = 8; // budget — мс на сборку кусков за кадр (на экране загрузки — больше)
export const setBudget = (ms: number) => { budget = ms; };
// тень — это вся сцена ещё раз (и расчёт тени на каждой точке): «Авто» — только у небольших построек
let heavy = false;
export function applyShadows() {
  // включить или выключить тени — пересобрать все шейдеры (секунда рывка), поэтому в мире без краёв «Авто» не передумывает: на телефоне теней нет, на компьютере — пока тянет
  if (world.endless && (tris >= 600000 || !DESK.matches)) heavy = true;
  const on = gfx.shadow === 'on' || (gfx.shadow === 'auto' && !heavy && tris < 600000);
  sun.castShadow = on; shadowFloor.visible = on; // без тени у солнца шейдеры вообще не считают тень
  renderer.shadowMap.needsUpdate = on || shadowsOn; /* без теней — нечего: зря рисовались куски за спиной (cull.ts) */ shadowsOn = on; for (const l of chunkMeshes.values()) for (const m of l) m.castShadow = casts(m);
}
// трава и цветы тень не бросают: от них только рябь, а это тысячи вырезанных картинок в карте тени
// веточки пышной листвы тоже: тень и так бросает сам блок листвы
export const matOf = (m: THREE.Mesh) => m.material as THREE.Material;
export function casts(m: THREE.Mesh) { return shadowsOn && !matOf(m).transparent && !m.userData.deco && !m.userData.twig;
}
/** клетки, что рисуются иначе, чем стоят: сундук без крышки, раскрытая бочка (lids.ts). Состояния — своими номерами после палитры: номера не меняются, пока куски в памяти */
export const bare = new Map<string, string>(); const BARE = 1e6, bareStates: string[] = [];
const bareId = (s: string) => { let i = bareStates.indexOf(s); if (i < 0) i = bareStates.push(s) - 1; return BARE + i; };
export const chunkMeshes = new Map<number, THREE.Mesh[]>(), pending = new Set<number>();
// какие слои по высоте куска пересобрать (null — весь кусок); собранные слои — в slabCache: правка пересобирает свой слой, остальные — из памяти
const pendingY = new Map<number, Set<number> | null>();
/** правки там, где игроку не видно (в новом мире в глубине долго текут родники — земля пересобиралась по нескольку раз за кадр, нашёл замер 2026-12-25): клетки ждут, пока не покажутся */
const asleep = new Map<number, Set<number>>(); let later: ReturnType<typeof setTimeout> | 0 = 0;
const cellDist = (k: number, q: number) => { const [x, z] = ckXZ(k), p = cam.position; return Math.hypot(x * CH + (q & 3) * 16 + 8 - p.x, Math.floor(q / 16) * SLAB + 4 - p.y, z * CH + (q >> 2 & 3) * 16 + 8 - p.z) - 13; };
/** что видно, стало другим (cull.ts) — разбудить показавшиеся клетки */
export function wakeCells() { let any = false; for (const [k, z] of asleep) { const ys = new Set([...z].filter(q => !unseen(k, [q]))); if (!ys.size) continue; for (const q of ys) z.delete(q); const rest = new Set(z); asleep.delete(k); addPending(k, ys); if (rest.size) asleep.set(k, rest); any = true; } if (any) dirty(); }
const addPending = (k: number, ys: Set<number> | null | undefined) => { if (!ys) asleep.delete(k); pending.add(k); const o = pendingY.get(k); if (o === null) return; if (!ys) { pendingY.set(k, null); return; } if (!o) pendingY.set(k, new Set(ys)); else for (const y of ys) o.add(y); };
// материал модели (текстура, тон, прозрачность) → материал массива, слой и тон для вершин
const SRGB = Uint8Array.from({ length: 65536 }, (_, i) => { const v = i / 65535; return Math.round((v < .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) * 255); }), srgb = (v: number) => SRGB[Math.round(Math.min(1, Math.max(0, v)) * 65535)]; // тон хранится байтом, как в игре
type Info = { mat: THREE.Material, layer: number, r: number, g: number, b: number, kind: Tint | null };
const infos = new WeakMap<THREE.Material, Info>(), leafInfos = new WeakMap<THREE.Material, Info>(), decoInfos = new WeakMap<THREE.Material, Info>();
/** leaf — сам блок листвы: прорези закрашены со всех сторон одинаково (одни грани были прозрачными, другие нет — заметил пользователь 2026-12-26), поэтому он рисуется вместе с землёй, без вырезов */
function info(m: any, leaf = false, deco = false): Info {
  const own = deco ? decoInfos : leaf ? leafInfos : infos; let i = own.get(m); if (leaf && !(m.alphaTest > 0)) return info(m); // у пака листва бывает и без прорезей
  if (!i) { const [a, layer] = leaf ? leafLayer(m.map) : layerOf(m.map); i = { mat: arrMat(a, leaf ? Object.assign(m.clone(), { alphaTest: 0 }) : m, deco ? 'deco' : m.userData.lush ? 'lush' : ''), layer, r: srgb(m.color.r), g: srgb(m.color.g), b: srgb(m.color.b), kind: m.userData.kind || null }; own.set(m, i); }
  return i;
}
export const built = { ms: 0, worst: 0, n: 0 }; // сборка кусков: сколько всего, дольше всего за раз, сколько раз — для замера
export const M4 = new THREE.Matrix4();
// цвет по биому (трава, листва, сухая листва, вода) в блоке: среднее 5×5, как в игре; кэш — пока биомы не меняли
const bcol = new Map<string, number[]>(), tcol = new THREE.Color(); let bcolVer = -1;
function biomeRGB(kind: Tint, x: number, y: number, z: number) {
  if (bcolVer !== world.bioVer) { bcol.clear(); bcolVer = world.bioVer; }
  const flat = !world.bio.size && !world.areas.size && !BIOMES.get(world.bioDef)?.mod, key = flat ? kind : kind + x + ',' + (y >> 2) + ',' + z; // весь мир — один биом без пятен: один цвет
  let c = bcol.get(key);
  if (!c) { if (bcol.size > 300000) bcol.clear(); tcol.setHex(flat ? biomeColor(kind, world.bioDef, x, z) : blendColor(kind, (a, b, d) => world.biomeAt(a, b, d), x, y, z)); bcol.set(key, c = [tcol.r, tcol.g, tcol.b, srgb(tcol.r), srgb(tcol.g), srgb(tcol.b)]); }
  return c;
}
export function dirty() { wake(); if (!queued) { queued = true; requestAnimationFrame(rebuild); } }
export function dirtyAll() { st.allDirty = true; dirty(); } // всё заново: слой
// куски собираются по нескольку за кадр (≈8 мс) — большой мир не замораживает экран и мини-игру
/** бесконечный мир: кусок рисуется, когда загружены восемь соседей (угловые — для цвета травы на стыке биомов), — иначе по его краям встали бы стены до самого дна */
const edged = (k: number) => { const [x, z] = ckXZ(k); for (let i = 0; i < 9; i++) if (!world.chunks.has(ck(x - 1 + i % 3, z - 1 + Math.floor(i / 3)))) return false; return true; };
/** сколько кусков ещё собрать (ждущие соседей — не в счёт) */
export const undone = () => world.endless ? [...pending].filter(c => !world.chunks.has(c) || edged(c)).length : pending.size;
/** таблицы по номеру палитры. В бесконечном мире палитра растёт при каждом куске — дополняем, а не считаем заново: на телефоне это была заметная часть сборки (запись главного, 2026-12-25).
 * Модель состояния сменилась (другой ресурспак, другой мир) — всё заново */
const tab = { T: [] as any[], O: new Uint8Array(0), C: new Uint8Array(0), Lv: new Uint8Array(0), first: new Map<string, number>() };
const more = (a: Uint8Array, n: number, from: number, f: (i: number) => unknown) => { const b = new Uint8Array(n); b.set(a.subarray(0, from)); for (let i = from; i < n; i++) b[i] = Number(f(i) || 0); return b; };
function tables() {
  const pal = world.pal, n = pal.length, T = pal.map(s => mc.READY.get(s)), old = tab.T; let from = old.length; if (from > n) from = 0; for (let i = 0; i < from; i++) if (T[i] !== old[i]) { from = 0; break; }
  tab.T = T; if (from === n) return; if (!from) { tab.first.clear(); Nm = []; Pp = []; Lk = []; }
  tab.O = more(tab.O, n, from, i => T[i]?.opaque); tab.C = more(tab.C, n, from, i => T[i]?.cube); tab.Lv = more(tab.Lv, n, from, i => /_leaves\b/.test(pal[i]));
  Oc = more(Oc, n, from, i => { const g = pal[i] && gInfo(pal[i]); return g && g.flags & FLAG.occlude && g.occlusion.some((b: number[]) => b[0] <= -.5 && b[1] <= -.5 && b[2] <= -.5 && b[3] >= .5 && b[4] >= .5 && b[5] >= .5); });
  for (let i = from; i < n; i++) { const s = pal[i], m = Nm[i] = s.split('[')[0]; Pp[i] = s ? mc.parse(s) : null; if (tab.Lv[i] && !tab.first.has(m)) tab.first.set(m, i); Lk[i] = tab.Lv[i] ? tab.first.get(m)! : i; }
  fluidTables(from);
}
export function rebuild() {
  queued = false;
  { // новые модели ещё грузятся — оставляем старую картинку, перестроим, когда всё готово (без мигания)
    const miss = [...world.states(), WATER].filter(s => !mc.READY.has(s)); // вода — и для залитых блоков
    if (miss.length) { queued = true; Promise.all(miss.map(s => mc.template(s).catch(() => mc.READY.set(s, { parts: [], quads: [], full: false })))).then(() => { queued = false; dirty(); }); return; }
  }
  if (st.allDirty) { for (const c of world.chunks.keys()) addPending(c, null); for (const c of chunkMeshes.keys()) addPending(c, null); st.allDirty = false; }
  if (world.endless) { for (const c of [...world.touched]) { const ys = world.touchedY.get(c); if (!ys || pending.has(c)) continue;
      if (!chunkMeshes.has(c)) { for (const q of ys) slabCache.get(c)?.delete(q); world.touched.delete(c); world.touchedY.delete(c); continue; } // за дальностью: соберётся, когда подойдёшь (lod)
      let far = false; for (const q of ys) { const no = unseen(c, [q]); if (!no && cellDist(c, q) < 48) continue; ys.delete(q); far ||= !no; const h = asleep.get(c); if (h) h.add(q); else asleep.set(c, new Set([q])); }
      if (far && !later) later = setTimeout(() => { later = 0; wakeCells(); }, 250); // видно, но далеко (течёт вода) — не чаще 4 раз в секунду
      if (!ys.size) { world.touched.delete(c); world.touchedY.delete(c); } }
    if (!world.touched.size && !undone()) { if (world.unsaved.size) saveWorld(); return; } }
  // правка на краю: сломанный блок — в одном куске, открывшаяся стена — в соседнем. Собираем их первыми и в одном кадре, иначе на миг видно сквозь землю
  // (заметил пользователь 2026-12-25). ponytail: до 4 кусков (угол); взрыв и потоп шире — по-прежнему по частям, чтобы кадр не замирал
  let whole = world.touched.size <= 4 && [...world.touched].every(c => world.touchedY.get(c)) ? world.touched.size : 0; // кусок целиком (пришёл в бесконечном мире) — порциями
  for (const c of world.touched) addPending(c, world.touchedY.get(c)); if (whole) { const rest = [...pending].filter(c => !world.touched.has(c)); pending.clear(); for (const c of world.touched) pending.add(c); for (const c of rest) pending.add(c); whole = world.touched.size; } world.touched.clear(); world.touchedY.clear();
  tables(); const { T, O, C, Lv } = tab; const t0 = performance.now();
  st.rebuilt = true;
  // try: один кривой кусок не должен ронять всю отрисовку каждый кадр
  for (const c of pending) { const first = whole-- > 0; if (world.endless && world.chunks.has(c) && !edged(c)) continue; pending.delete(c); const ys = pendingY.get(c); pendingY.delete(c); const t1 = performance.now(); try { const left = buildChunk(c, T, O, C, Lv, ys, first ? Infinity : t0 + budget); if (left) addPending(c, left); } catch (e) { mc.noteErr(e); } took('сборка', t1); { const d = performance.now() - t1; built.ms += d; built.n++; if (d > built.worst) built.worst = d; } if (whole > 0) continue; if (performance.now() - t0 > budget) break; }
  if (world.endless && world.unsaved.size) saveWorld(); // не ждём, пока достроится картинка: в пути она достраивается всегда
  if (undone()) return dirty();
  const t2 = performance.now(); tris = 0; for (const l of chunkMeshes.values()) for (const m of l) tris += (m.geometry.index?.count ?? 0) / 3 * ((m as any).isInstancedMesh ? m.userData.part.n : 1);
  applyShadows();
  maxY = world.maxY();
  // область тени — с шагом 16 блоков: от правки она не сдвигается, и карта тени перерисовывается точь-в-точь,
  // кроме места правки (раньше каждый блок с краю двигал всю тень — и мигало всё вокруг). Огромный мир — по кускам, без обхода блоков
  const bb = world.bounds(world.size < 20000), q = (v: number, up: boolean) => (up ? Math.ceil((v + 1) / 16) : Math.floor(v / 16)) * 16;
  if (bb) fitSun(new THREE.Vector3(q(bb[0], false), 0, q(bb[2], false)), new THREE.Vector3(q(bb[3], true), q(bb[4], true), q(bb[5], true)));
  ui();
  if (!world.endless) saveWorld(); took('после сборки', t2);
}
// ─── ЗАРАНЕЕ, НА ЭКРАНЕ ЗАГРУЗКИ ─────────────────────────────────────────
// раньше первая вода (лава, огонь) давала рывок: модели каждого уровня течения строились по ходу, массив текстур нужного размера
// создавался на лету, а видеокарта впервые собирала программу шейдера для полупрозрачного материала (на телефоне — сотни мс).
// Теперь всё это — до входа: модели всех уровней жидкостей и того, что из них получается, слои текстур и программы шейдеров
// для каждого класса материала (сплошной, вырезанный, полупрозрачный, с двух сторон) — и для граней кусков, и для моделей-копий
const WARM = ['water', 'lava', 'bubble_column', 'fire', 'soul_fire', 'cobblestone', 'obsidian', 'stone', 'basalt', 'sponge', 'wet_sponge', 'ice', 'glass', 'oak_leaves', 'short_grass', 'torch'];
export async function warmUp() {
  await Promise.all(WARM.map(n => mc.warm(n)));
  const arrM = new Set<THREE.Material>(), partM = new Map<THREE.Material, any>();
  for (const [s, t] of mc.READY as Map<string, any>) { for (const q of t?.quads || []) if (q.mat?.map) { try { arrM.add(info(q.mat).mat); if (!t.boxes?.length) arrM.add(info(q.mat, false, true).mat); if (/_leaves/.test(s)) { arrM.add(info(q.mat, true).mat); arrM.add(info(lushMat(q.mat)).mat); } } catch {} } for (const p of t?.parts || []) if (p.mat && !partM.has(p.mat)) partM.set(p.mat, p.geo); }
  const g = new THREE.Group(), tri = new THREE.BufferGeometry(); tri.boundingSphere = new THREE.Sphere();
  packed(tri, new Uint16Array(12), new Uint16Array(6), new Uint8Array(12), new Int8Array(12)); tri.setIndex([0, 1, 2]);
  for (const m of arrM) { const o = new THREE.Mesh(tri, m); o.customDepthMaterial = m.userData.depth; o.castShadow = !(m as any).transparent; o.frustumCulled = false; g.add(o); }
  for (const [m, geo] of partM) { const o = new THREE.InstancedMesh(geo, m, 1); o.setMatrixAt(0, M4.identity()); o.castShadow = casts(o); o.frustumCulled = false; g.add(o); }
  scene.add(g);
  try { flushArr(renderer); renderer.compile(scene, cam);
    // не compileAsync: он ждёт материалы, и если какой-то за это время убрали — падает и не отвечает никогда (вход стоял все 20 с запаса)
    while (renderer.info.programs!.some(p => !(p as any).isReady())) await new Promise(r => setTimeout(r, 10));
    renderer.shadowMap.needsUpdate = true; renderer.render(scene, cam); } // тени — тоже: их программы собираются при первой отрисовке карты тени
  catch (e) { mc.noteErr(e); }
  scene.remove(g); tri.dispose(); for (const o of g.children) if ((o as any).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  renderer.shadowMap.needsUpdate = true;
}
// сплошные блоки (и вода) — одна сетка на материал, только грани, которые видно; остальное (ступеньки, цветы…) — копиями модели
// по номеру палитры: O — сплошной непрозрачный (за ним грань не видна), C — собирается гранями; между одинаковыми (стекло, вода, листва) грань тоже не нужна
// жидкости по номеру палитры: Lq — блок воды (1) / лавы (2); Ft — жидкость в клетке (и залитые водой блоки); Fa — количество (падающая — 8); Sd — твёрдое
const WATER = 'minecraft:water[level=0]';
// грань блока закрыта его же формой целиком (ступенька сзади, плита снизу) — воду в нём с этой стороны не рисуем (isFaceOccludedBySelf)
const DIRV = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; // как nb: восток, запад, верх, низ, юг, север
function selfFaces(t: any): boolean[] {
  return t.selfF ||= DIRV.map(v => { const ax = v.findIndex(c => c !== 0), u = (ax + 1) % 3, w = (ax + 2) % 3, pos = v[ax] > 0;
    const f = (t.boxes || []).filter((b: number[]) => pos ? b[ax + 3] >= .4999 : b[ax] <= -.4999);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const p = -.5 + (i + .5) / 8, q = -.5 + (j + .5) / 8; if (!f.some((b: number[]) => b[u] <= p && p <= b[u + 3] && b[w] <= q && q <= b[w + 3])) return false; }
    return true; });
}
let Lq = new Uint8Array(0), Ft = new Uint8Array(0), Fa = new Uint8Array(0), Sd = new Uint8Array(0), Ov = new Uint8Array(0); // Ov — стекло, лёд, слизь, мёд, листва (HalfTransparentBlock, LeavesBlock)
function fluidTables(from: number) {
  const pal = world.pal, n = pal.length, f = pal.map((s, i) => i < from ? null : fluidOf(s)); Ft = more(Ft, n, from, i => f[i] && (f[i]!.t === 'water' ? 1 : 2)); Fa = more(Fa, n, from, i => f[i]?.a); Lq = more(Lq, n, from, i => f[i] && !f[i]!.box && Ft[i]); Sd = more(Sd, n, from, i => fSolid(pal[i]));
  Ov = more(Ov, n, from, i => /^minecraft:([a-z_]*glass|ice|frosted_ice|slime_block|honey_block|[a-z_]+_leaves)(\[|$)/.test(pal[i] || ''));
}
/** листва: у природной кроны соседние блоки — разные состояния (distance 1…7), а картинка одна: Lk — первое из них, чтобы склеивать грани */
let Lk: number[] = [], leaf = false;
let Nm: string[] = [], Pp: any[] = [], cid = 0; const badCtm = new WeakSet(); // имя блока по номеру палитры (без свойств) — соединённые текстуры (CTM) тянутся к таким же; cid — текущий блок
// вершина — 20 байт вместо 48 (как у Sodium — целыми числами): p — место в клетке 16×16×8 (шаг 1/2048 блока, от −8) и слой текстуры, u — место на текстуре
// (шаг 1/2048, целые повторы убраны), c — тон (байты) и столбец клетки в куске, n — нормаль и высота клетки. Распаковка — texarr.ts, patch. ponytail: высота клетки — байт, постройки от −1024 до 1023
type G = { p: Uint16Array, u: Uint16Array, c: Uint8Array, n: Int8Array, v: number, /** граней по сторонам (DIRV, последняя — в любую), после trim */ d?: Uint32Array }; // v — вершин записано; массивы растут вдвое
const U1 = 2048, U0 = 8, fix = (v: number) => { const n = Math.round(v * U1); return n < 0 ? 0 : n > 65535 ? 65535 : n; };
function packed(geo: THREE.BufferGeometry, p: Uint16Array, u: Uint16Array, c: Uint8Array, n: Int8Array) {
  geo.setAttribute('vp', new THREE.BufferAttribute(p, 4)); geo.setAttribute('vt', new THREE.BufferAttribute(u, 2)); geo.setAttribute('vc', new THREE.BufferAttribute(c, 4)); geo.setAttribute('vn', new THREE.BufferAttribute(n, 4));
}
/** заготовка растения (модель без объёма): грани в числах вершин, место — от угла клетки; по материалам */
type Stamp = { weed: boolean, mats: (Info & { p: Uint16Array, u: Uint16Array, n: Int8Array })[] };
const stamps = new WeakMap<object, Stamp>();
/** Пустые края картинки растения не рисуем: прозрачная точка стоит видеокарте почти как видимая (замер на телефоне 2026-12-26). Грань — до видимых точек; две полосы, верхняя и нижняя,
 *  если так заметно меньше (трава вверху редкая). Анимированные — целиком: кадры разные */
export function trimQuad(q: any): any[] {
  const im = q.mat.map?.image, d = im?.data as Uint8Array | undefined, U = q.u as number[]; if (!d || q.mat.map.userData.anim || Math.min(...U) < -1e-6 || Math.max(...U) > 1 + 1e-6) return [q];
  const w = im.width, h = im.height, us = [U[0], U[2], U[4], U[6]], vs = [U[1], U[3], U[5], U[7]], u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), eq = (x: number, y: number) => Math.abs(x - y) < 1e-6;
  const at = (u: number, v: number) => us.findIndex((x, i) => eq(x, u) && eq(vs[i], v)), o = at(u0, v0), a = at(u1, v0), b = at(u0, v1); if (o < 0 || a < 0 || b < 0 || at(u1, v1) < 0 || eq(u0, u1) || eq(v0, v1)) return [q];
  const box = (y0: number, y1: number) => { let x2 = w, x3 = -1, y2 = h, y3 = -1; for (let y = y0; y < y1; y++) for (let x = Math.floor(u0 * w + 1e-4); x < Math.ceil(u1 * w - 1e-4); x++) if (d[(y * w + x) * 4 + 3] > 25) { x2 = Math.min(x2, x); x3 = Math.max(x3, x + 1); y2 = Math.min(y2, y); y3 = Math.max(y3, y + 1); } return x3 < 0 ? null : [x2, y2, x3, y3]; };
  const lo = Math.floor(v0 * h + 1e-4), hi = Math.ceil(v1 * h - 1e-4), size = (r: number[] | null) => r ? (r[2] - r[0]) * (r[3] - r[1]) : 0, all = box(lo, hi); if (!all) return [q];
  let best: (number[] | null)[] = [all], area = size(all) * .8; for (let y = all[1] + 1; y < all[3]; y++) { const two = [box(lo, y), box(y, hi)], n = size(two[0]) + size(two[1]); if (n < area) { area = n; best = two; } }
  return best.filter(r => r).map(r => { const lim = [Math.max(u0, r![0] / w), Math.max(v0, r![1] / h), Math.min(u1, r![2] / w), Math.min(v1, r![3] / h)], u: number[] = [], p: number[] = [];
    for (let i = 0; i < 4; i++) { const x = eq(us[i], u0) ? lim[0] : lim[2], y = eq(vs[i], v0) ? lim[1] : lim[3], f = (x - u0) / (u1 - u0), g = (y - v0) / (v1 - v0); u.push(x, y); for (let k = 0; k < 3; k++) p.push(q.p[o * 3 + k] + (q.p[a * 3 + k] - q.p[o * 3 + k]) * f + (q.p[b * 3 + k] - q.p[o * 3 + k]) * g); }
    return { ...q, u, p }; });
}
function stampOf(t: any, name: string): Stamp {
  let s = stamps.get(t); if (s) return s; const by = new Map<string, any[]>(); for (const q of t.quads.flatMap(trimQuad)) { const f = info(q.mat, false, true), k = `${f.mat.uuid}|${f.r},${f.g},${f.b}|${f.kind}`, l = by.get(k); if (l) l.push([f, q]); else by.set(k, [[f, q]]); }
  s = { weed: WEED.test(name), mats: [...by.values()].map(l => { const p = new Uint16Array(l.length * 16), u = new Uint16Array(l.length * 8), n = new Int8Array(l.length * 16);
    l.forEach(([f, q], i) => { const u0 = Math.floor(Math.min(q.u[0], q.u[2], q.u[4], q.u[6]) + 1e-6), v0 = Math.floor(Math.min(q.u[1], q.u[3], q.u[5], q.u[7]) + 1e-6);
      for (let v = 0, j = i * 16; v < 4; v++, j += 4) { for (let k = 0; k < 3; k++) { p[j + k] = fix(q.p[v * 3 + k] + U0); n[j + k] = Math.round(q.n[k] * 127); } p[j + 3] = f.layer; u[i * 8 + v * 2] = fix(q.u[v * 2] - u0); u[i * 8 + v * 2 + 1] = fix(q.u[v * 2 + 1] - v0); } });
    return { ...l[0][0], p, u, n }; }) }; stamps.set(t, s); return s;
}
type Slab = { groups: Map<THREE.Material, G>, twigs: Map<THREE.Material, G>[], /** трава, цветы, факелы, рельсы */ deco: Map<THREE.Material, G>, inst: Map<number, number[]>, /** какие грани клетки видны друг из друга (sight.ts) */ see: number };
const LO = (U0 - .5) * U1, HI = [LO + 16 * U1, LO + SLAB * U1, LO + 16 * U1], sideOf = new Uint8Array(65536);
/** грани клетки — подряд по сторонам, куда смотрят (cull.ts прячет повёрнутые от камеры); two — видны с обеих сторон. Сторона — по обходу вершин, как у видеокарты; грань вне клетки — «в любую» */
function bySide(g: G, two: boolean, deco = false) { // deco — вместо сторон по стойкости: самые стойкие — первыми
  const n = g.v / 4, d = g.d = new Uint32Array(deco ? 16 : 7), P = g.p, side = n > sideOf.length ? new Uint8Array(n) : sideOf;
  for (let i = 0; i < n; i++) { let s = 6;
    if (deco) s = 15 - (g.c[i * 16 + 3] >> 4); else if (!two) { const a = i * 16, c = a + 12, b = a + 8, x1 = P[c] - P[a], y1 = P[c + 1] - P[a + 1], z1 = P[c + 2] - P[a + 2], x2 = P[b] - P[a], y2 = P[b + 1] - P[a + 1], z2 = P[b + 2] - P[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2;
      const k = x && !y && !z ? 0 : y && !x && !z ? 1 : z && !x && !y ? 2 : -1; if (k >= 0) { const plus = (k ? k === 1 ? y : z : x) > 0, at = P[a + k]; if (P[a + 4 + k] === at && (plus ? at >= LO : at <= HI[k])) s = k * 2 + (plus ? 0 : 1); } }
    side[i] = s; d[s]++; }
  const at = new Uint32Array(d.length); for (let s = 1; s < d.length; s++) at[s] = at[s - 1] + d[s - 1];
  const p = new Uint16Array(n * 16), u = new Uint16Array(n * 8), c = new Uint8Array(n * 16), m = new Int8Array(n * 16);
  for (let i = 0; i < n; i++) { const o = at[side[i]]++; for (let j = 0; j < 16; j++) { p[o * 16 + j] = P[i * 16 + j]; c[o * 16 + j] = g.c[i * 16 + j]; m[o * 16 + j] = g.n[i * 16 + j]; } for (let j = 0; j < 8; j++) u[o * 8 + j] = g.u[i * 8 + j]; }
  g.p = p; g.u = u; g.c = c; g.n = m;
}
export const slabCache = new Map<number, Map<number, Slab>>(); // кусок → клетка (cellId) → собранное
// номера блоков слоя (z·64 + x) по клеткам 16×16: CELL[qz·4 + qx] — по строкам z, в строке по x (полосы граней идут по x)
const CELL = Array.from({ length: 16 }, (_, q) => { const a = new Uint16Array(256), x0 = (q & 3) * 16, z0 = (q >> 2) * 16; for (let j = 0; j < 256; j++) a[j] = (z0 + (j >> 4)) * 64 + x0 + (j & 15); return a; });
// грани жидкости прячутся и за блоками, которые в игре закрывают соседей целиком (canOcclude + целая форма), даже если у нас они
// «не непрозрачные» (у дёрна полупрозрачная накладка на боках): иначе низ воды рисовался поверх травы и сквозь воду был виден вторым слоем
// (FluidRenderer.isFaceOccludedByNeighbor). ponytail: только для жидкостей — у обычных блоков грани к такому соседу пока не прячем
let Oc = new Uint8Array(0); const deaf = new Uint8Array(256 * SLAB);
export function buildChunk(k: number, T: any[], O: Uint8Array, C: Uint8Array, Lv?: Uint8Array, ys?: Set<number> | null, until = Infinity): Set<number> | void { // ys — какие слои пересобрать (нет — все); не успел до until — вернёт, что осталось, прежняя картинка пока на месте
  const c = world.chunks.get(k); if (!c || far(k, 48)) { drop(k); slabCache.delete(k); return; } // за дальностью — не собираем: соберётся, когда подлетишь
  // группа — материал массива текстур (класс прозрачности); у вершины — слой текстуры и тон
  const grow = (g: G) => { const n = g.v * 2 || 4096, p = new Uint16Array(n * 4), u = new Uint16Array(n * 2), c = new Uint8Array(n * 4), m = new Int8Array(n * 4); p.set(g.p); u.set(g.u); c.set(g.c); m.set(g.n); g.p = p; g.u = u; g.c = c; g.n = m; }, nb = [0, 0, 0, 0, 0, 0];
  let groups = new Map<THREE.Material, G>(), inst = new Map<number, number[]>(), twigs = [0, 1, 2, 3].map(() => new Map<THREE.Material, G>()), runs = new Map<number, any>();
  // веточки листвы — отдельными сетками по четвертям куска (32×32): «Пышная листва: рядом» показывает только ближние
  let decos = new Map<THREE.Material, G>();
  const plant = (t: Stamp, x: number, y: number, z: number) => { // растение из заготовки: только прибавить место
    const dx = (x - X0) * U1, dy = (y - Y0) * U1, dz = (z - Z0) * U1, cw = cq0 | (t.weed ? hardy(x, z) : 15) << 4;
    for (const f of t.mats) { const k = f.p.length >> 2, bc = f.kind && biomeRGB(f.kind, x, y, z), R = bc ? bc[3] : f.r, Gr = bc ? bc[4] : f.g, B = bc ? bc[5] : f.b;
      let g = decos.get(f.mat); if (!g) decos.set(f.mat, g = { p: new Uint16Array(0), u: new Uint16Array(0), c: new Uint8Array(0), n: new Int8Array(0), v: 0 }); while ((g.v + k) * 4 > g.p.length) grow(g);
      g.u.set(f.u, g.v * 2); g.n.set(f.n, g.v * 4);
      for (let i = 0, j = g.v * 4, e = k * 4; i < e; i += 4, j += 4) { g.p[j] = f.p[i] + dx; g.p[j + 1] = f.p[i + 1] + dy; g.p[j + 2] = f.p[i + 2] + dz; g.p[j + 3] = f.p[i + 3]; g.c[j] = R; g.c[j + 1] = Gr; g.c[j + 2] = B; g.c[j + 3] = cw; g.n[j + 3] = cy; }
      g.v += k; }
  };
  let into = groups, off = 0, X0 = 0, Y0 = 0, Z0 = 0, cq0 = 0, cy = 0; const uv = new Float64Array(8); // X0… — угол клетки; // off — сдвиг веточки вдоль нормали: одинаковые плоскости соседних блоков не совпадают (не мерцают)
  const emit = (q: any, x: number, y: number, z: number, lift: boolean, ex: number, ez: number) => { // грань или прямоугольник ex×ez одинаковых граней (вдоль x и z)
    const f = info(q.mat, leaf);
    let g = into.get(f.mat); if (!g) into.set(f.mat, g = { p: new Uint16Array(0), u: new Uint16Array(0), c: new Uint8Array(0), n: new Int8Array(0), v: 0 });
    if ((g.v + 4) * 4 > g.p.length) grow(g);
    const nx = Math.round(q.n[0] * 127), ny = Math.round(q.n[1] * 127), nz = Math.round(q.n[2] * 127);
    for (let v = 0, j = g.v * 4, w = 0; v < 4; v++, j += 4, w += 2) {
      const px = q.p[v * 3], py = q.p[v * 3 + 1], pz = q.p[v * 3 + 2], dx = ex > 1 && px > 0 ? ex - 1 : 0, dz = ez > 1 && pz > 0 ? ez - 1 : 0;
      if (f.kind) { const bc = biomeRGB(f.kind, x + dx, y, z + dz); g.c[j] = bc[3]; g.c[j + 1] = bc[4]; g.c[j + 2] = bc[5]; } // по биому: полоса граней — цвет своего края
      else { g.c[j] = f.r; g.c[j + 1] = f.g; g.c[j + 2] = f.b; }
      const wx = px + x + dx + q.n[0] * off, wy = (lift && py > .3 ? .5 : py) + y + q.n[1] * off, wz = pz + z + dz + q.n[2] * off;
      g.p[j] = fix(wx - X0 + U0); g.p[j + 1] = fix(wy - Y0 + U0); g.p[j + 2] = fix(wz - Z0 + U0); g.p[j + 3] = f.layer; g.c[j + 3] = cq0; g.n[j] = nx; g.n[j + 1] = ny; g.n[j + 2] = nz; g.n[j + 3] = cy;
      if (q.big) { // CTM repeat одной картинкой: кусок — по месту в мире (как pick() в ctm.ts: верх картинки — север / сверху)
        const n = q.big, d = q.d;
        uv[w] = (d === 'north' ? .5 - wx : d === 'west' ? wz + .5 : d === 'east' ? .5 - wz : wx + .5) / n;
        uv[w + 1] = d === 'up' ? -(wz + .5) / n : d === 'down' ? (wz + .5) / n : (wy + .5) / n;
      } else { uv[w] = q.u[v * 2] + (dx && q.gx[0] * dx) + (dz && q.gz[0] * dz); uv[w + 1] = q.u[v * 2 + 1] + (dx && q.gx[1] * dx) + (dz && q.gz[1] * dz); }
    }
    const u0 = Math.floor(Math.min(uv[0], uv[2], uv[4], uv[6]) + 1e-6), v0 = Math.floor(Math.min(uv[1], uv[3], uv[5], uv[7]) + 1e-6);
    for (let w = 0, o = g.v * 2; w < 8; w += 2) { g.u[o + w] = fix(uv[w] - u0); g.u[o + w + 1] = fix(uv[w + 1] - v0); }
    g.v += 4;
  };
  const cq = { mat: null, p: null, n: null, u: null }; // грань с CTM: та же грань, но плитка (свой слой) по месту блока
  // соединяется ли блок с соседом (dx,dy,dz) по правилу: тот же блок / то же состояние / та же текстура на этой стороне
  const joins = (r: any, q: any, x: number, y: number, z: number) => (dx: number, dy: number, dz: number) => {
    const o = world.idAt(x + dx, y + dy, z + dz);
    return r.connect === 'state' ? o === cid : r.connect === 'tile' ? !!T[o]?.quads.some((p: any) => p.d === q.d && p.tex === q.tex) : Nm[o] === Nm[cid];
  };
  const hasTex = (o: number, d: string, set: Set<string>) => !!T[o]?.quads.some((p: any) => p.d === d && set.has(p.tex));
  // слои поверх грани (overlay): плитки по соседям — каждая отдельной гранью чуть над исходной
  const emitOv = (q: any, x: number, y: number, z: number, lift: boolean) => {
    for (const c of q.ov) {
      const r = c.rule, same = joins(r, q, x, y, z), at = (v: number[]) => world.idAt(x + v[0], y + v[1], z + v[2]);
      const ts = r.method !== 'overlay' ? [pick(r, x, y, z, q.d, same, c.axis)] : overlayTiles(q.d,
        v => { const o = at(v), p = Pp[o]; return !!T[o]?.full && (!r.cblocks || mc.inBlocks(r.cblocks, p.name, p.props)) && (!r.ctex || hasTex(o, q.d, r.ctex)) && !same(v[0], v[1], v[2]); },
        v => { const o = at(v), p = Pp[o]; return !!p && (!r.blocks || mc.inBlocks(r.blocks, p.name, p.props)) && (!r.tex || hasTex(o, q.d, r.tex)); },
        v => !O[at(v)]);
      for (const i of ts) if (c.mats[i]) { off = .002 * (1 + ts.indexOf(i)); cq.mat = c.mats[i]; cq.p = q.p; cq.n = q.n; cq.u = q.u; emit(cq, x, y, z, lift, 1, 1); }
      off = 0;
    }
  };
  const emitCtm = (q: any, x: number, y: number, z: number, lift: boolean) => {
    let c = q.ctm, same = joins(c.rule, q, x, y, z), i = pick(c.rule, x, y, z, q.d, same, c.axis);
    while (c.subs?.[i]) { c = c.subs[i]; same = joins(c.rule, q, x, y, z); i = pick(c.rule, x, y, z, q.d, same, c.axis); } // плитка-заглушка — подменяется своим правилом
    const m = c.comp ? c.comp(compact(q.d, same)) : c.mats[i];
    // top без соседа сверху — исходная текстура; плитки с таким номером нет (кривое правило в паке) — тоже, а не падение каждый кадр
    if (i < 0 || !m) { if (!m && i >= 0 && !badCtm.has(c.rule)) { badCtm.add(c.rule); mc.noteErr('ctm ' + c.rule.method + ' ' + i + '/' + c.mats.length); } return emit(q, x, y, z, lift, 1, 1); }
    cq.mat = m; cq.p = q.p; cq.n = q.n; cq.u = q.u; emit(cq, x, y, z, lift, 1, 1);
  };
  // полоса вдоль x, у которой текстура повторяется и по z (верх/низ блоков), склеивается с такой же в следующем ряду z —
  // прямоугольник вместо десятков полос: на ровной земле треугольников в разы меньше
  let rects = new Map<string, any>();
  const flush = (r: any) => {
    if (r.az || !r.q.gz) return emit(r.q, r.x, r.y, r.z, r.lift, r.az ? 1 : r.len, r.az ? r.len : 1);
    const k = r.key + '|' + r.x + '|' + r.len + '|' + r.y, o = rects.get(k);
    if (o && o.z + o.zl === r.z) { o.zl++; return; }
    if (o) emit(o.q, o.x, o.y, o.z, o.lift, o.len, o.zl);
    rects.set(k, { ...r, zl: 1 });
  };
  // жидкость с неровной поверхностью — как LiquidBlockRenderer: углы по соседям, верх — «текущая» текстура по направлению течения,
  // бока — от низа до углов; грань к той же жидкости и к сплошному блоку не рисуется. Ровная (озеро из источников) — false: обычными гранями (склеиваются)
  const fq = { mat: null as any, p: new Array(12), n: [0, 0, 0], u: new Array(8) };
  const liquid = (t: any, x: number, y: number, z: number, lq: number, force = false, self?: boolean[]) => { // force — всегда своими гранями (вода в залитом блоке); self — грани, закрытые самим блоком
    const h = (X: number, Y: number, Z: number) => { const o = world.idAt(X, Y, Z); return Ft[o] === lq ? (Ft[world.idAt(X, Y + 1, Z)] === lq ? 1 : Fa[o] / 9) : Sd[o] ? -1 : 0; };
    const ov = t.overlay && [0, 1, 4, 5].some(d => Ov[nb[d]]); // у стекла и листвы бок воды — другой текстурой
    const cs = corners(h, x, y, z); if (!force && !ov && cs.every(v => Math.abs(v - 8 / 9) < 1e-4)) return false;
    const m = t.fq ||= { up: t.quads.find((q: any) => q.d === 'up')?.mat, side: t.quads.find((q: any) => q.d === 'north')?.mat, down: t.quads.find((q: any) => q.d === 'down')?.mat };
    const quad = (mat: any, n: number[], p: number[], u: number[]) => { if (!mat) return; fq.mat = mat; fq.n = n;
      // треугольники (0,3,2) и (0,2,1) должны смотреть по нормали (у непрозрачной лавы грань односторонняя) — иначе вершины 1 и 3 местами
      const ax = p[9] - p[0], ay = p[10] - p[1], az = p[11] - p[2], bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2];
      const flip = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2] < 0, o = [0, flip ? 3 : 1, 2, flip ? 1 : 3];
      for (let v = 0; v < 4; v++) { for (let i = 0; i < 3; i++) fq.p[v * 3 + i] = p[o[v] * 3 + i]; fq.u[v * 2] = u[o[v] * 2]; fq.u[v * 2 + 1] = u[o[v] * 2 + 1]; }
      emit(fq, x, y, z, false, 1, 1); };
    const [nw, ne, sw, se] = cs.map(v => v - .5);
    // как FluidRenderer: бока — на 0.001 внутрь клетки, низ (если рисуется) — на 0.001 выше: иначе грань воды лежит в одной плоскости
    // с гранью соседа (дверь, люк, забор, стекло) и они мерцают, споря за глубину
    const E = .001, dn = y > world.min && !self?.[3] && !(nb[3] && (O[nb[3]] || Oc[nb[3]] || Ft[nb[3]] === lq)), bo = dn ? -.5 + E : -.5; // пол сцены (низ мира) — как земля: низа нет
    // под глухим блоком поверхность снизу видна, только если рядом сверху (3×3) есть просвет — не вода и не глухой блок (FluidState.shouldRenderBackwardUpFace);
    // иначе под каменным козырьком в глубине висели тёмные водяные плёнки (заметил пользователь 2026-12-25)
    let gap = !O[nb[2]]; for (let i = 0; !gap && i < 9; i++) { const o = world.idAt(x - 1 + i % 3, y + 1, z - 1 + Math.floor(i / 3)); gap = !O[o] && Ft[o] !== lq; }
    if (Ft[nb[2]] !== lq && gap) { // верх
      const top = [-.5, nw - .001, -.5, -.5, sw - .001, .5, .5, se - .001, .5, .5, ne - .001, -.5];
      const own = (X: number, Y: number, Z: number) => { const o = world.idAt(X, Y, Z); return Ft[o] === lq ? Fa[o] / 9 : Ft[o] ? -1 : 0; };
      const fall = Fa[world.idAt(x, y, z)] === 8 && /level=(8|9|1\d)/.test(world.at(x, y, z) || '');
      const f = flowVec(own, (X, Y, Z) => { const o = world.idAt(X, Y, Z); return Ft[o] !== lq && !!Sd[o]; }, x, y, z, fall);
      if (!f[0] && !f[2]) quad(m.up, [0, 1, 0], top, [0, 1, 0, 0, 1, 0, 1, 1]);
      else { const a = Math.atan2(f[2], f[0]) - Math.PI / 2, sn = Math.sin(a) * .25, cn = Math.cos(a) * .25;
        quad(m.side, [0, 1, 0], top, [.5 - cn - sn, 1 - (.5 - cn + sn), .5 - cn + sn, 1 - (.5 + cn + sn), .5 + cn + sn, 1 - (.5 + cn - sn), .5 + cn - sn, 1 - (.5 - cn - sn)]); }
    }
    // бока: [сосед, нормаль, углы (x,z) слева и справа, их высоты]
    const a = .5 - E, sides: [number, number[], number[], number, number][] = [[5, [0, 0, -1], [-.5, -a, .5, -a], nw, ne], [4, [0, 0, 1], [.5, a, -.5, a], se, sw], [1, [-1, 0, 0], [-a, .5, -a, -.5], sw, nw], [0, [1, 0, 0], [a, -.5, a, .5], ne, se]];
    for (const [d, n, c, h1, h2] of sides) {
      const o = nb[d]; if (self?.[d] || o && (O[o] || Oc[o] || Ft[o] === lq)) continue;
      quad(ov && Ov[o] ? t.overlay : m.side, n, [c[0], h1, c[1], c[2], h2, c[3], c[2], bo, c[3], c[0], bo, c[1]], [0, 1 - (.5 - h1) * .5, .5, 1 - (.5 - h2) * .5, .5, .5, 0, .5]);
    }
    if (dn) quad(m.down, [0, -1, 0], [-.5, bo, .5, .5, bo, .5, .5, bo, -.5, -.5, bo, -.5], [0, 1, 1, 1, 1, 0, 0, 0]);
    return true;
  };
  // клетки куска: 16×16 по горизонтали × SLAB по высоте. Собранные — в памяти; правка пересобирает только задетые (world.touchedY)
  let cache = slabCache.get(k); if (!cache || !ys) slabCache.set(k, cache = new Map());
  const have = new Set<number>(); for (const y of c.layers.keys()) if (y <= st.cutY) for (let q = 0; q < 16; q++) have.add(cellId(Math.floor(y / SLAB), q & 3, q >> 2));
  for (const b of [...cache.keys()]) if (!have.has(b)) cache.delete(b); // клетка опустела
  const todo = [...have].filter(q => !cache!.has(q) || ys?.has(q)).sort((a, b) => a - b); // не задетые — из памяти
  for (let n = 0; n < todo.length; n++) { const cell = todo[n]; if (n && performance.now() > until) return new Set(todo.slice(n));
    const b = Math.floor(cell / 16), q = cell - b * 16, ids = CELL[q]; X0 = c.x * CH + (q & 3) * 16; Y0 = b * SLAB; Z0 = c.z * CH + (q >> 2) * 16; cq0 = q; cy = b;
    groups = new Map(); inst = new Map(); decos = new Map(); twigs = [0, 1, 2, 3].map(() => new Map()); runs = new Map(); rects = new Map(); into = groups; deaf.fill(0); let dn0 = 0; // грани — в клетку; deaf — глухие блоки клетки
  for (let y = b * SLAB; y < b * SLAB + SLAB; y++) {
    const l = c.layers.get(y); if (!l || y > st.cutY) continue;
    const up = y + 1 > st.cutY ? null : c.layers.get(y + 1), dn = c.layers.get(y - 1);
    for (let j = 0; j < 256; j++) { const i = ids[j];
      const id = l[i]; if (!id) continue; cid = id; leaf = !!Lv?.[id]; if (O[id]) { deaf[(y - b * SLAB) * 256 + j] = 1; dn0++; }
      const lx = i & 63, lz = i >> 6, odd = bare.size ? bare.get(`${c.x * CH + lx},${y},${c.z * CH + lz}`) : undefined;
      if (Ft[id] === 1 && !Lq[id]) { // залит водой (ступенька, плита, ламинария…): вода внутри — как источник
        const x = c.x * CH + lx, z = c.z * CH + lz, W = mc.READY.get(WATER);
        if (W) { for (let d = 0; d < 6; d++) nb[d] = world.idAt(x + DIRV[d][0], y + DIRV[d][1], z + DIRV[d][2]); if (y + 1 > st.cutY) nb[2] = 0; liquid(W, x, y, z, 1, true, selfFaces(T[id] || {})); }
      }
      if (!odd && !C[id] && !T[id].boxes?.length) { const x = c.x * CH + lx, z = c.z * CH + lz; plant(stampOf(T[id], Nm[id]), x, y, z); continue; } // трава, цветы, факелы — в общую сетку: по копии модели на вид выходили сотни команд видеокарте
      if (odd || !C[id]) { const as = odd ? bareId(odd) : id; let a = inst.get(as); if (!a) inst.set(as, a = []); a.push(c.x * CH + lx, y, c.z * CH + lz); continue; }
      // соседи; -1 — за краем куска (смотрим в соседний). Внутри земли ничего не видно — таких большинство, отсекаем сразу
      const a0 = lx < 63 ? l[i + 1] : -1, a1 = lx ? l[i - 1] : -1, a2 = up ? up[i] : 0, a3 = dn ? dn[i] : 0, a4 = lz < 63 ? l[i + 64] : -1, a5 = lz ? l[i - 64] : -1;
      if (a0 > 0 && a1 > 0 && a4 > 0 && a5 > 0 && O[a0] & O[a1] & O[a2] & O[a3] & O[a4] & O[a5]) continue;
      const x = c.x * CH + lx, z = c.z * CH + lz, t = T[id];
      nb[0] = a0 < 0 ? world.idAt(x + 1, y, z) : a0; nb[1] = a1 < 0 ? world.idAt(x - 1, y, z) : a1; nb[2] = a2; nb[3] = a3;
      nb[4] = a4 < 0 ? world.idAt(x, y, z + 1) : a4; nb[5] = a5 < 0 ? world.idAt(x, y, z - 1) : a5;
      if (O[nb[0]] && O[nb[1]] && O[nb[2]] && O[nb[3]] && O[nb[4]] && O[nb[5]]) continue;
      const lq = Lq[id], lift = !!lq && Ft[nb[2]] === lq; // вода под водой (и под залитым блоком) — до самого верха, без щелей
      if (lq && !lift && liquid(t, x, y, z, lq)) continue; // поверхность неровная (течение, край) — своими гранями
      // украшения внутри модели (пышная листва ресурспака — плоскости наискосок): у блока, со всех сторон закрытого такими же
      // или сплошными, их не видно — не рисуем (в кроне — тысячи); «Пышная листва: выкл» — у листвы не рисуем вовсе
      const crown = leaf; // листва к листве — внутри кроны граней нет
      let open = 0; for (let d = 0; d < 6; d++) if (!(O[nb[d]] || nb[d] === id || crown && Lv![nb[d]])) open |= 1 << d; const inner = !open;
      const noDeco = inner || crown && gfx.leaves !== 'pack', tw = Lv?.[id] ? twigs[(lx >> 5) + (lz >> 5) * 2] : groups;
      if (crown && !inner && gfx.leaves === 'own') { const m = t.quads.find((q: any) => q.di >= 0 && q.mat?.map)?.mat; if (m) { into = tw; leaf = false; const cq = cq0; lush(lushMat(m), x, y, z, open, q => { cq0 = cq | q.d << 4; emit(q, x, y, z, false, 1, 1); }); cq0 = cq; into = groups; leaf = true; } }
      for (let qi = 0; qi < t.quads.length; qi++) {
        let q = t.quads[qi];
        // вода на полу сцены — без низа, как на земле в игре
        if (q.di >= 0) { const o = nb[q.di]; if (o && (O[o] || o === id || crown && Lv![o] || lq && (Ft[o] === lq || Oc[o])) || lq && q.di === 3 && y === world.min) continue; }
        else if (noDeco) continue; else { into = tw; leaf = false; off = ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0) % 7 * .003; q.ctm ? emitCtm(q, x, y, z, lift) : emit(q, x, y, z, lift, 1, 1); into = groups; off = 0; leaf = crown; continue; } // внутренняя часть модели — всегда по одной
        if (q.ov) emitOv(q, x, y, z, lift);
        if (lq && q.n[1] <= 0) q = q.wq ||= { ...q, p: q.p.map((v: number, i: number) => v - q.n[i % 3] * .001) }; // ровная вода: бока и низ — на 0.001 внутрь (как FluidRenderer), не мерцают с соседом
        if (q.ctm?.big) q = q.bigQ ||= { ...q, mat: q.ctm.big, big: q.ctm.n, ctm: null }; // repeat — тоже полосами: картинка привязана к миру
        else if (q.ctm) { emitCtm(q, x, y, z, lift); continue; } // random: у каждого блока своя плитка — полосой не склеить
        // одинаковые грани подряд — одной полосой (текстура повторяется): по x, а боковые east/west — по z. Детали те же, треугольников в разы меньше
        const az = !q.gx && q.gz; if (!q.gx && !az) { emit(q, x, y, z, lift, 1, 1); continue; }
        const key = (((Lk[id] * 64 + qi) * 2 + (lift ? 1 : 0)) * 65) + (az ? lx + 1 : 0), r = runs.get(key), at = az ? lz : lx; // по z — своя полоса на каждый столбец x
        if (r && r.nx === at && r.y === y && (az ? r.x === x : r.z === z)) { r.len++; r.nx++; continue; }
        if (r) { const was = leaf; leaf = r.leaf; flush(r); leaf = was; }
        runs.set(key, { q, x, y, z, lift, len: 1, nx: at + 1, az, key, leaf });
      }
    }
  }
    for (const r of runs.values()) { leaf = r.leaf; flush(r); }
    for (const o of rects.values()) { leaf = o.leaf; emit(o.q, o.x, o.y, o.z, o.lift, o.len, o.zl); }
    leaf = false;
    const trim = (gs: Map<THREE.Material, G>) => { for (const [m, g] of gs) bySide(g, m.side === THREE.DoubleSide); return gs; }; // в памяти — без запаса
    for (const g of decos.values()) bySide(g, true, true);
    cache.set(cell, { groups: trim(groups), twigs: twigs.map(trim), deco: decos, inst, see: links(deaf, dn0) });
  }
  // слои — в одну сетку на материал (как раньше: вызовов отрисовки не больше), копированием готовых массивов
  const keys = [...cache.keys()].sort((a, b) => a - b), slabs = keys.map(b => cache!.get(b)!);
  // ПРАВКА НЕСКОЛЬКИХ КЛЕТОК: кусок целиком не склеиваем (это 64×64 на всю высоту — на телефоне 50 мс на каждый сломанный блок, замер 2026-12-26). В прежних сетках клетки гасим, новые
  // кладём рядом маленькими сетками; накопилось — склеит mergeLater или эта же правка
  const had = chunkMeshes.get(k), was = joined.get(k), hot = had && was && ys?.size && todo.length && todo.length < 17 && had.length - was.n < 48 && was.keys.length === keys.length && was.keys.every((q, i) => q === keys[i]) ? new Set(todo.map(q => keys.indexOf(q))) : null;
  if (world.endless && !had) appear(c.x, c.z); if (!hot) drop(k, false);
  const join = (pick: (s: Slab) => Map<THREE.Material, G>) => { const out = new Map<THREE.Material, [number, G][]>(); slabs.forEach((s, i) => { if (!hot || hot.has(i)) for (const [m, g] of pick(s)) if (g.v) { let a = out.get(m); if (!a) out.set(m, a = []); a.push([i, g]); } }); return out; };
  inst = new Map(); const instAt = new Map<number, [number, number][]>(); slabs.forEach((s, i) => { if (!hot || hot.has(i)) for (const [id, ps] of s.inst) { let a = inst.get(id); if (!a) { inst.set(id, a = []); instAt.set(id, []); } instAt.get(id)!.push([i, ps.length / 3]); for (const v of ps) a.push(v); } });
  const list: THREE.Mesh[] = [];
  for (let gi = 0; gi < 6; gi++) for (const [mat, gl] of join(s => gi === 5 ? s.deco : gi ? s.twigs[gi - 1] : s.groups)) {
    const deco = gi === 5, tw = gi && !deco;
    const n = gl.reduce((a, g) => a + g[1].v, 0), P = new Uint16Array(n * 4), U = new Uint16Array(n * 2), Cc = new Uint8Array(n * 4), N = new Int8Array(n * 4);
    let o = 0; for (const [, g] of gl) { P.set(g.p, o * 4); U.set(g.u, o * 2); Cc.set(g.c, o * 4); N.set(g.n, o * 4); o += g.v; }
    const geo = new THREE.BufferGeometry(); packed(geo, P, U, Cc, N); geo.setIndex(new THREE.BufferAttribute(n > 65536 ? new Uint32Array(n / 4 * 6) : new Uint16Array(n / 4 * 6), 1)); // порядок граней — order()
    const y0 = Math.floor(keys[gl[0][0]] / 16) * SLAB, y1 = (Math.floor(keys[gl[gl.length - 1][0]] / 16) + 1) * SLAB; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(CH / 2, (y0 + y1) / 2, CH / 2), Math.hypot(CH / 2 + 2, (y1 - y0) / 2 + 2, CH / 2 + 2));
    const m = new THREE.Mesh(geo, tw ? mat.userData.twig() : mat); m.position.set(c.x * CH, 0, c.z * CH); m.userData.part = partOf(gl.flatMap(([i, g]) => [...g.d!].map((k, d): [number, number, number, number] => deco ? [i, k, 6, 15 - d] : [i, k, d, 0]).filter(e => e[1]))); m.userData.deco = deco; order(m); m.customDepthMaterial = mat.userData.depth; m.receiveShadow = true;
    if (tw) { m.userData.twig = [c.x * CH + (gi - 1 & 1) * 32, c.z * CH + (gi - 1 >> 1) * 32]; m.visible = m.userData.on = boxDist(m.userData.twig[0], m.userData.twig[1], 32) < (gfx.leaves === 'pack' ? TWIG : LUSH); } // угол четверти. Видна сразу: сломал блок — rebuild() идёт посреди кадра (input.ts), после lod(), и крона на кадр пропадала (заметил пользователь 2026-12-26)
    // сначала непрозрачное, потом вырезанное (листва): стволы и земля заранее закрывают часть листвы — её не считают (на телефоне это главное)
    m.renderOrder = (mat as THREE.Material).alphaTest > 0 ? 1 : 0;
    if ((mat as THREE.Material).transparent) prepSort(m, n, c.x * CH, c.z * CH); // вода, цветное стекло — грани по удалённости (sortTranslucent)
    m.castShadow = casts(m); m.updateMatrixWorld(); m.userData.still = true; scene.add(m); list.push(m);
  }
  for (const [id, ps] of inst) for (const part of (id < BARE ? T[id] : mc.READY.get(bareStates[id - BARE]))?.parts || []) {
    const m = new THREE.InstancedMesh(part.geo, part.mat, ps.length / 3); m.name = id < BARE ? Nm[id] : 'сундуки'; // имя — для замеров: у кого сколько команд
    m.renderOrder = (part.mat as THREE.Material).alphaTest > 0 ? 1 : 0;
    for (let j = 0; j < ps.length; j += 3) m.setMatrixAt(j / 3, M4.makeTranslation(ps[j], ps[j + 1], ps[j + 2]));
    const kd = (part.mat as any).userData?.kind as Tint | null, mcl = (part.mat as any).color as THREE.Color;
    if (kd) for (let j = 0; j < ps.length; j += 3) { const bc = biomeRGB(kd, ps[j], ps[j + 1], ps[j + 2]); m.setColorAt(j / 3, tcol.setRGB(bc[0] / (mcl.r || 1), bc[1] / (mcl.g || 1), bc[2] / (mcl.b || 1))); } // трава и папоротник — множитель к цвету материала
    m.userData.part = partOf(instAt.get(id)!); m.userData.ps = ps; order(m);
    m.computeBoundingSphere(); m.castShadow = casts(m); m.receiveShadow = true;
    m.userData.still = true; scene.add(m); list.push(m);
  }
  if (hot) { const rest = had!.filter(m => { const n = fade(m, hot); if (!n) { scene.remove(m); if ((m as any).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose(); else m.geometry.dispose(); } return n; }); chunkMeshes.set(k, rest.concat(list)); patched1(k, list); mergeLater(); return; }
  chunkMeshes.set(k, list); joined.set(k, { keys, n: list.length }); built1(k, c.x, c.z, keys, !!ys);
}
/** из каких клеток склеен кусок и сколько в нём было сеток */
const joined = new Map<number, { keys: number[], n: number }>(); let mergeT: ReturnType<typeof setTimeout> | undefined;
/** правки утихли — куски с лишними сетками склеить: каждая сетка — команда видеокарте */
function mergeLater() { clearTimeout(mergeT); mergeT = setTimeout(() => { let any = false; for (const [k, j] of joined) if ((chunkMeshes.get(k)?.length ?? 0) - j.n > 12) { addPending(k, new Set()); any = true; } if (any) dirty(); }, 3000); }
// мелочь (трава, цветы, факелы) в дальних кусках не рисуется: издалека её не видно, а это тысячи вырезанных картинок
// ─── ПОЛУПРОЗРАЧНОЕ ПО УДАЛЁННОСТИ (как в игре) ──────────────────────────
// Вода и цветное стекло рисуются без записи глубины: грань, нарисованная позже, ложится поверх. Без сортировки дальняя грань
// (растёкшаяся вода внизу) могла лечь поверх ближней (стенки столба) — сквозь воду чётко видно, как она растекается.
// Как в игре (VertexSorting.byDistance, LevelRenderer.scheduleTranslucentSectionResort): грани куска — от дальних к ближним по центру грани;
// пересортировка, когда камера перешла в другой блок: ближние куски — сразу, остальные — понемногу (1/8 за кадр, не меньше 4)
function prepSort(m: THREE.Mesh, n: number, X: number, Z: number) {
  const A = (k: string) => m.geometry.getAttribute(k).array, p = A('vp'), t = A('vc'), h = A('vn'), q = n / 4, c = new Float32Array(q * 3), o = [0, 0, 0];
  for (let i = 0; i < q; i++) { const s = t[i * 16 + 3]; o[0] = X + (s & 3) * 16 - U0; o[1] = h[i * 16 + 3] * SLAB - U0; o[2] = Z + (s >> 2 & 3) * 16 - U0; for (let k = 0; k < 3; k++) c[i * 3 + k] = o[k] + (p[i * 16 + k] + p[i * 16 + 4 + k] + p[i * 16 + 8 + k] + p[i * 16 + 12 + k]) / 4 / U1; }
  m.userData.tc = c;
}
function sortMesh(m: THREE.Mesh, P: THREE.Vector3) {
  const c = m.userData.tc as Float32Array, all = c.length / 3, part = m.userData.part, d = new Float32Array(all); let o = new Uint32Array(all), q = 0;
  for (let j = 0; j < part.s.length; j++) if (part.d[j] && (!part.on || part.on[part.s[j]] & part.d[j])) for (let i = part.q[j]; i < part.q[j + 1]; i++) o[q++] = i; o = o.subarray(0, q); m.geometry.drawRange.count = q * 6; // невидимые клетки не рисуем и не сортируем
  for (let j = 0; j < q; j++) { const i = o[j], x = c[i * 3] - P.x, y = c[i * 3 + 1] - P.y, z = c[i * 3 + 2] - P.z; d[i] = x * x + y * y + z * z; }
  o.sort((a, b) => d[b] - d[a] || a - b);
  const ix = m.geometry.index!, a = ix.array as Uint16Array | Uint32Array;
  for (let j = 0; j < q; j++) { const v = o[j] * 4, t = j * 6; a[t] = v; a[t + 1] = v + 3; a[t + 2] = v + 2; a[t + 3] = v; a[t + 4] = v + 2; a[t + 5] = v + 1; }
  ix.needsUpdate = true; m.userData.stale = false; m.userData.sorted = true;
}
let sortBlock = '';
export function sortTranslucent() {
  const P = cam.position, b = Math.floor(P.x) + ',' + Math.floor(P.y) + ',' + Math.floor(P.z), moved = b !== sortBlock; sortBlock = b;
  let n = 0; for (const l of chunkMeshes.values()) for (const m of l) if (m.userData.tc) { n++; if (moved) m.userData.stale = true; }
  // и сами куски — от дальних к ближним: у всех сеток место одно (начало мира), и three.js рисовал их по времени создания — пересобранный ложился
  // поверх ближних. Чуть меньше нуля: вода — раньше частиц, как в игре
  for (const [k, l] of chunkMeshes) { let d = 1; for (const m of l) if ((m.material as THREE.Material).transparent) { if (d > 0) d = -1e-6 * (1 + chunkFlat(k)); m.renderOrder = d; } }
  let budget = Math.max(4, Math.ceil(n / 8));
  for (const [k, l] of chunkMeshes) for (const m of l) {
    if (!m.userData.tc || m.userData.sorted && !m.userData.stale) continue;
    if (!m.userData.sorted || chunkDist(k) < 16 || budget-- > 0) sortMesh(m, P);
  }
}
/** убрать картинку куска; gone — насовсем (не замена на новую) */
export function drop(k: number, gone = true) { for (const m of chunkMeshes.get(k) || []) { scene.remove(m); if ((m as any).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); else m.geometry.dispose(); } chunkMeshes.delete(k); joined.delete(k); gone1(k); const z = gone && asleep.get(k); if (z) { for (const q of z) slabCache.get(k)?.delete(q); asleep.delete(k); } /* вернёмся — эти клетки собрать заново */ } // модель блока общая — её не трогаем
// от камеры до коробки куска (по высоте — от дна до верха мира)
export function chunkDist(k: number) { return boxDist((Math.floor(k / 65536) - 32768) * CH, (k % 65536 - 32768) * CH, CH); }
function boxDist(x0: number, z0: number, s: number) { const p = cam.position;
  return Math.hypot(Math.max(x0 - p.x, 0, p.x - x0 - s), Math.max(world.min - p.y, 0, p.y - maxY), Math.max(z0 - p.z, 0, p.z - z0 - s));
}
const chunkFlat = (k: number) => { const p = cam.position, x = (Math.floor(k / 65536) - 32768) * CH, z = (k % 65536 - 32768) * CH; return Math.hypot(Math.max(x - p.x, 0, p.x - x - CH), Math.max(z - p.z, 0, p.z - z - CH)); }; // без высоты: куски стоят столбами
export const far = (k: number, pad: number) => dist() > 0 && chunkDist(k) > dist() + pad;
// дальность: подлетел — кусок собирается, улетел — убирается из памяти (с запасом, чтобы не мигал на границе)
export let noDecoTest = false; export const setNoDecoTest = (v: boolean) => { noDecoTest = v; }; // замер скорости: без травы и цветов
export function lod() {
  for (const k of world.chunks.keys()) if (!chunkMeshes.has(k) && !pending.has(k) && !far(k, 16) && (!world.endless || edged(k))) { pending.add(k); dirty(); }
  for (const [k, l] of chunkMeshes) {
    if (far(k, 64)) { drop(k); continue; }
    const d = chunkDist(k), on = d < (dist() || Infinity), deco = on && !noDecoTest && (gfx.deco === 'all' || d < FAR);
    for (const m of l) { const tw = m.userData.twig;
      // веточки «рядом»: четверть куска ближе TWIG (своя листва — LUSH); к этому расстоянию они уже растаяли (thin.ts), поэтому не мигают
      m.visible = m.userData.on = m.userData.deco ? deco : tw ? on && boxDist(tw[0], tw[1], 32) < (gfx.leaves === 'pack' ? TWIG : LUSH) : on; }
  }
}
