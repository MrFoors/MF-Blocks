import '../editor/edit.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import { BIOMES, biomeColor, blendColor, type Tint } from '../core/world/biomes.ts';
import * as mc from '../core/assets/mc.ts';
import { CH, SLAB, cellId, ck, ckXZ } from '../core/world/world.ts';
import { compact, overlayTiles, pick } from '../core/assets/ctm.ts';
import { arrMat, flushArr, layerOf, leafLayer, shining } from './texarr.ts';
import { took } from './prof.ts';
import { st } from '../client/state.ts';
import { appear, look } from './lit.ts';
import { DESK, cam, fitSun, gfx, wake, renderer, scene, shadowFloor, sun, dist, bench } from './scene.ts';
import { leafLook } from './gfx.ts';
import { world } from '../editor/edit.ts';
import { saveWorld } from '../client/save.ts';
import { ui } from '../editor/tools.ts';
import { g, list } from '../client/ui/inventory.ts';
import { fluidOf, solid as fSolid } from '../core/world/fluid.ts';
import { info as gInfo, FLAG } from '../core/world/game.ts';
import { laden, lay, lift, type Bits, type Slot } from './ground.ts';
import { samples } from './warm.ts';
import { built1, compose, seenNow, fade, patched1, gone1, partOf, raw, reorder, room, showing, unseen, owing } from './cull.ts';
import { lushMat } from './lush.ts';
import * as jobs from './meshJobs.ts';
import { U0, U1, fix, mesher, type Env, type G, type Info, type Slab, type Stamp, LINE } from './mesh.ts';
import { FAR, twigFar, WEED } from './thin.ts';

export let queued = false, maxY = 0, shadowsOn = false, tris = 0, budget = 8; // budget — мс на сборку кусков за кадр (на экране загрузки — больше)
export const setBudget = (ms: number) => { budget = ms; };
// тени от солнца — наши (в игре их нет), только по выбору на странице «MF-Blocks»: это вся сцена ещё раз и расчёт на каждой точке
export function applyShadows() {
  const on = !!gfx.sunShade;
  sun.castShadow = on; shadowFloor.visible = on; // без тени у солнца шейдеры вообще не считают тень
  renderer.shadowMap.needsUpdate = on || shadowsOn; /* без теней — нечего: зря рисовались куски за спиной (cull.ts) */ const lit = on && !shadowsOn; shadowsOn = on; if (lit) reorder(); /* в сетках не было спрятанных клеток — тень бросают и они */ for (const l of chunkMeshes.values()) for (const m of l) m.castShadow = casts(m);
}
// трава и цветы тень не бросают: от них только рябь, а это тысячи вырезанных картинок в карте тени
// веточки пышной листвы тоже: тень и так бросает сам блок листвы
export const matOf = (m: THREE.Mesh) => m.material as THREE.Material;
export function casts(m: THREE.Mesh) { return shadowsOn && !matOf(m).transparent && !m.userData.deco && !m.userData.twig;
}
/** клетки, которые едут от поршня (slides.ts): в мире блок уже на новом месте, а на картинке там пока пусто. Пока собирается сетка, в слоях на их месте 0 — так видны и грани соседей */
export const hollow = new Map<string, number[]>();
function unfilled<T>(f: () => T): T {
  if (!hollow.size) return f(); const back: [Uint16Array, number, number][] = [];
  for (const [x, y, z] of hollow.values()) { const l = world.chunks.get(ck(x >> 6, z >> 6))?.layers.get(y), i = (z & 63) << 6 | x & 63; if (l?.[i]) { back.push([l, i, l[i]]); l[i] = 0; } }
  try { return f(); } finally { for (const [l, i, v] of back) l[i] = v; }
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
/** ГЛУБИНА — ПОТОМ. Три четверти клеток куска лежат глубже 24 блоков под землёй, и в полёте их никто не видит, а грани собирались для всех: больше половины работы потоков земли, пока игрок летит над новым (Redmi: 57 FPS над готовой землёй, 31 над новой; отчёт 2026-12-31).
 *  Теперь у глубоких сразу узнаём только, сквозь что в них видно (seeOf), и они спят в asleep, пока не покажутся или игрок не подойдёт. С тенями — как раньше: спрятанное тоже бросает тень */
function deepOf(k: number, cells: number[]): Set<number> | null {
  if (sun.castShadow) return null; const [x, z] = ckXZ(k), low: number[] = []; for (let q = 0; q < 16; q++) { let t = Infinity; for (const i of [1, 6, 10, 14]) for (const j of [1, 6, 10, 14]) t = Math.min(t, world.top(x * CH + (q & 3) * 16 + i, z * CH + (q >> 2) * 16 + j)); low.push(t - 16); }
  const out = cells.filter(q => Math.floor(q / 16) * SLAB + SLAB <= low[q & 15] && cellDist(k, q) > AWAKE); return out.length ? new Set(out) : null;
}
/** ближе — собираем, даже если не видно: за углом пещеры стена уже готова */ const AWAKE = 28;
/** что видно, стало другим (cull.ts) — разбудить показавшиеся клетки */
export function wakeCells() { let any = false; for (const [k, z] of asleep) { const ys = new Set(showing(k, z, chunkDist(k) <= AWAKE + 13 ? q => cellDist(k, q) <= AWAKE : null)); if (!ys.size) continue; for (const q of ys) z.delete(q); const rest = new Set(z); asleep.delete(k); addPending(k, ys); if (rest.size) asleep.set(k, rest); any = true; } if (any) dirty(); }
/** игрок под землёй, потоки свободны — собрать и дальние стены: за углом они откроются все разом, а вход в пещеру без стен — это дыра в небо */
function burrow() {
  if (!world.endless || !asleep.size || bench.hold || !jobs.idle() || undone()) return; const p = cam.position; if (world.top(Math.round(p.x), Math.round(p.z)) < p.y + 8) return;
  let best = -1, d = 100; for (const [k, z] of asleep) if (slabCache.has(k) && chunkDist(k) < d) for (const q of z) { const c = cellDist(k, q); if (c < d) { d = c; best = k; } } if (best < 0) return;
  const z = asleep.get(best)!, ys = new Set([...z].filter(q => cellDist(best, q) < 100).sort((a, b) => cellDist(best, a) - cellDist(best, b)).slice(0, 48)), rest = new Set([...z].filter(q => !ys.has(q))); asleep.delete(best); addPending(best, ys); if (rest.size) asleep.set(best, rest); dirty();
}
setInterval(burrow, 150);
const addPending = (k: number, ys: Set<number> | null | undefined) => { jobs.cancel(k, false, ys); if (!ys) asleep.delete(k); pending.add(k); const o = pendingY.get(k); if (o === null) return; if (!ys) { pendingY.set(k, null); return; } if (!o) pendingY.set(k, new Set(ys)); else for (const y of ys) o.add(y); };
// материал модели (текстура, тон, прозрачность) → материал массива, слой и тон для вершин
const SRGB = Uint8Array.from({ length: 65536 }, (_, i) => { const v = i / 65535; return Math.round((v < .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) * 255); }), srgb = (v: number) => SRGB[Math.round(Math.min(1, Math.max(0, v)) * 65535)]; // тон хранится байтом, как в игре
const infos = new WeakMap<THREE.Material, Info>(), leafInfos = new WeakMap<THREE.Material, Info>(), decoInfos = new WeakMap<THREE.Material, Info>();
/** размер картинки течения: бока воды крупнее верха, а стекло — как верх. Всё полупрозрачное — в одном массиве, значит, в одной сетке, как в игре: грани сортируются вместе. Раньше верх и бока воды лежали
 *  в двух сетках, и что сверху — решал порядок их создания: после правки рядом вода становилась то светлее, то темнее */
const flowSize = () => mc.READY.get(WATER)?.quads.reduce((n: number, q: any) => Math.max(n, q.mat?.map?.image.width ?? 0), 0) ?? 0;
/** leaf — сам блок листвы: прорези закрашены со всех сторон одинаково (одни грани были прозрачными, другие нет — заметил пользователь 2026-12-26), поэтому он рисуется вместе с землёй, без вырезов */
function info(m: any, leaf = false, deco = false): Info {
  const own = deco ? decoInfos : leaf ? leafInfos : infos; let i = own.get(m); if (leaf && !(m.alphaTest > 0)) return info(m); // у пака листва бывает и без прорезей
  if (!i) { const [a, layer] = leaf ? leafLayer(m.map) : layerOf(m.map, m.transparent ? flowSize() : 0); const mat = arrMat(a, leaf ? Object.assign(m.clone(), { alphaTest: 0 }) : m, deco ? 'deco' : m.userData.lush ? 'lush' : ''); i = { mat, two: mat.side === THREE.DoubleSide, one: m.transparent && m.side !== THREE.DoubleSide, layer, r: srgb(m.color.r), g: srgb(m.color.g), b: srgb(m.color.b), kind: m.userData.kind || null }; own.set(m, i); }
  return i;
}
export const built = { ms: 0, worst: 0, n: 0 }; // сборка кусков: сколько всего, дольше всего за раз, сколько раз — для замера
export const M4 = new THREE.Matrix4();
// цвет по биому (трава, листва, сухая листва, вода) в блоке: среднее 5×5, как в игре; кэш — пока биомы не меняли
const bcol = new Map<number, Map<number, number[] | null>>(), flats = new Map<Tint, number[]>(), tcol = new THREE.Color(), TINT: Record<Tint, number> = { grass: 0, foliage: 1, dry: 2, water: 3 }; let bcolVer = -1, /** сглаживание биомов, с которым посчитано */ bcolR = 2;
export function biomeRGB(kind: Tint, x: number, y: number, z: number) {
  if (bcolR !== (gfx.blend ?? 2)) { bcolR = gfx.blend ?? 2; bcol.clear(); }
  if (bcolVer !== world.bioVer) { if (!world.endless) bcol.clear(); flats.clear(); bcolVer = world.bioVer; } // бесконечный мир: биомы не меняют, а новый кусок на готовые цвета не влияет: страница собирает только куски, у которых все соседи есть (edged). Раньше память стиралась с каждым куском, и вода у правки красилась заново
  const make = (hex: number) => { tcol.setHex(hex); return [tcol.r, tcol.g, tcol.b, srgb(tcol.r), srgb(tcol.g), srgb(tcol.b)]; };
  if (!world.bio.size && !world.areas.size && !BIOMES.get(world.bioDef)?.mod) { let c = flats.get(kind); if (!c) flats.set(kind, c = make(biomeColor(kind, world.bioDef, x, z))); return c; } // весь мир — один биом без пятен: один цвет
  const k = ck(x >> 6, z >> 6); let q = (((y >> 2) + 512) * 4 + TINT[kind]) * 4096 + (z & 63) * 64 + (x & 63);
  let m = bcol.get(k); if (!m) { if (bcol.size > 100) bcol.clear(); bcol.set(k, m = new Map()); }
  let c = m.get(q); if (c === null || c === undefined && world.soft.near(x, y, z, bcolR)) { m.set(q, null); q = -1 - (((y + 2048) * 4 + TINT[kind]) * 4096 + (z & 63) * 64 + (x & 63)); c = m.get(q); } // у границы биомов цвет свой на каждой высоте, а не один на четыре слоя
  if (!c) { if (m.size > 60000) m.clear(); m.set(q, c = make(blendColor(kind, (a, b, d) => world.biomeAt(a, b, d), x, y, z, world.soft.mixed, bcolR))); } return c;
}
export function dirty() { wake(); if (!queued) { queued = true; requestAnimationFrame(rebuild); } }
export function dirtyAll() { st.allDirty = true; dirty(); } // всё заново: слой
// куски собираются по нескольку за кадр (≈8 мс) — большой мир не замораживает экран и мини-игру
/** все восемь соседей на месте. Рисовать кусок можно и раньше: поток считает край без соседа закрытым (meshJobs.ts, snap) — стен до дна нет, — а сосед пришёл — край собирается заново (rims).
 *  Раньше кусок ждал всех восьмерых, и земля вокруг появлялась втрое позже, чем была готова (просил пользователь 2026-12-27). Страница сама собирает только куски с соседями */
const edged = (k: number) => { const [x, z] = ckXZ(k); for (let i = 0; i < 9; i++) if (!world.chunks.has(ck(x - 1 + i % 3, z - 1 + Math.floor(i / 3)))) return false; return true; };
/** сколько кусков ещё собрать (ждущие соседей — не в счёт) */
export const undone = () => world.endless ? todo() + jobs.working() : pending.size;
/** в куске нет ни блока (Край): рисовать нечего, но он на месте */ export const bareSky = (k: number) => world.chunks.get(k)?.layers.size === 0;
/** сколько из девяти кусков вокруг места уже нарисовано. Что дальше дальности (углы при «64»; игрока унесло — /tp, смерть), рисоваться и не будет — не ждём: иначе вход стоял минуту, а дальняя земля не приходила никогда (tiles.ts, ring) */ export const around = (px: number, pz: number) => { const x = Math.floor(px / CH), z = Math.floor(pz / CH); let n = 0; for (let i = 0; i < 9; i++) { const k = ck(x - 1 + i % 3, z - 1 + Math.floor(i / 3)); if (chunkMeshes.has(k) || far(k, 16) || bareSky(k)) n++; } return n; };
/** эта клетка мира изменилась, а картинка ещё прежняя */
export const stale = (x: number, y: number, z: number) => { const k = ck(x >> 6, z >> 6), q = Math.floor(y / SLAB) * 16 + ((z >> 4 & 3) << 2 | x >> 4 & 3), in1 = (s: Set<number> | null | undefined) => !s || s.has(q); return world.touched.has(k) && in1(world.touchedY.get(k)) || pending.has(k) && in1(pendingY.get(k)) || !!made.get(k)?.has(q) || !!joined.get(k) && !!slabCache.get(k)?.has(q) && !joined.get(k)!.keys.includes(q); }; // последнее: собрана, но в сетки кадра ещё не вклеена
const todo = () => { let n = 0; for (const c of pending) if (!world.chunks.has(c) || jobs.canSend(c) || edged(c)) n++; return n; };
/** пришёл сосед: у готовых кусков вокруг собрать заново клетки у этого края (угловому — один столбец клеток: там цвет травы и высота воды). Где по обе стороны всё сплошное или пусто — ничего не изменится */
function rims() {
  if (!world.came.size) return; tables(); const O = tab.O, open = (l: Uint16Array | undefined, x: number, z: number) => !l || !O[l[z * 64 + x]];
  for (const k of world.came) { const [cx, cz] = ckXZ(k), b = world.chunks.get(k); if (!b) continue;
    for (let i = 0; i < 9; i++) { const dx = i % 3 - 1, dz = Math.floor(i / 3) - 1, n = ck(cx + dx, cz + dz), a = i === 4 ? undefined : world.chunks.get(n); if (!a || world.touched.has(n) && !world.touchedY.get(n) || !chunkMeshes.has(n) && !slabCache.has(n) && !jobs.inWork(n)) continue;
      const ys = world.touchedY.get(n) ?? new Set<number>(), span = (d: number) => d ? [d > 0 ? 0 : 3] : [0, 1, 2, 3];
      for (const qx of span(dx)) for (const qz of span(dz)) for (const y of a.layers.keys()) { const q = cellId(Math.floor(y / SLAB), qx, qz); if (y > st.cutY || ys.has(q)) continue; const la = a.layers.get(y), lb = b.layers.get(y);
        for (let j = 0; j < (dx && dz ? 4 : 16); j++) { const ax = dx ? dx > 0 ? (dz ? j & 1 : 0) : 63 - (dz ? j & 1 : 0) : qx * 16 + j, az = dz ? dz > 0 ? (dx ? j >> 1 : 0) : 63 - (dx ? j >> 1 : 0) : qz * 16 + j;
          if (open(la, ax, az) || open(lb, dx ? 63 - ax : ax, dz ? 63 - az : az)) { ys.add(q); break; } } }
      if (ys.size) { world.touched.add(n); world.touchedY.set(n, ys); } } }
  world.came.clear();
}
/** клетки, что собрал поток, а в кадре их ещё нет: лягут заплаткой */ const made = new Map<number, Set<number>>(); const NEAR_EDIT = 16;
const close = (k: number, ys: Iterable<number>) => { for (const q of ys) if (cellDist(k, q) < NEAR_EDIT) return true; return false; };
// поток собрал клетки: в память и показать в ближайшем кадре; без клеток — собрать заново (на странице или другим потоком)
/** собраны целиком, но ещё не показаны */ const show = new Set<number>();
jobs.onDone((k, cells, left, stale) => { if (k >= 0 && checks.delete(k) && !differ(k, cells, stale)) return dirty(); if (k >= 0) { if (cells) {
  // кусок ещё ни разу не показан — показываем как есть, а клетки, что успели измениться, пересоберём следом. Раньше ответ ждал тишины, а в свежей земле её нет: трава под постройкой, листва, лава — дыра стояла минутами (нашёл пятый, 2026-12-26)
  if (chunkMeshes.has(k) || cells.size < 17) for (const q of stale) cells.delete(q); else { show.add(k); if (stale.length) addPending(k, new Set(stale)); }
  let c = slabCache.get(k); if (!c) slabCache.set(k, c = new Map()); let z = asleep.get(k); for (const [q, s] of cells) { c.set(q, s); if (s.deep) { if (!z) asleep.set(k, z = new Set()); z.add(q); } else z?.delete(q); } const j = joined.get(k); if (!j || j.redo || cells.size * 2 > j.keys.length) { if (j) j.redo = true; made.delete(k); } /* прежние сетки — от старых клеток: склеить целиком, а не заплаткой */ else { const o = made.get(k); if (o) for (const q of cells.keys()) o.add(q); else made.set(k, new Set(cells.keys())); } if (!pending.has(k)) addPending(k, new Set()); } else addPending(k, chunkMeshes.has(k) ? left : null); } dirty(); }); jobs.onFail(e => mc.noteErr(e));
// ─── СВЕРКА (audit.ts) ───
/** кусок отдан потоку только для сверки */ const checks = new Set<number>(); /** что нашла сверка: клетки, которых не было в кадре, и клетки, собранные неверно */ export const amiss = { lost: 0, wrong: 0, /** первые клетки: где, было → стало, по высоте */ log: [] as string[] };
/** сколько в собранной клетке вершин и копий моделей */ const sumOf = (s: Slab) => { let n = 0; for (const l of [s.groups, ...s.twigs, s.deco]) for (const g of l.values()) n += g.v; for (const a of s.inst.values()) n += a.length; return n; };
/** поток собрал кусок заново: оставить только клетки, что вышли другими, чем в памяти. false — всё сошлось */
function differ(k: number, cells: Map<number, Slab> | null, stale: number[]) { const c = slabCache.get(k), z = asleep.get(k); if (!cells || !c || !chunkMeshes.has(k)) return false; const old = new Set(stale); for (const [q, s] of cells) { const h = c.get(q); if (!h || h.deep || old.has(q) || z?.has(q) || sumOf(h) === sumOf(s)) cells.delete(q); else if (amiss.log.length < 12) { const [x, z] = ckXZ(k); amiss.log.push(`${x * CH + (q & 3) * 16} ${Math.floor(q / 16) * SLAB} ${z * CH + (q >> 2 & 3) * 16}: ${sumOf(h)} → ${sumOf(s)}`); } } amiss.wrong += cells.size; return cells.size > 0; }
/** в покое ли кусок: ничего не ждёт и не считается */ const still = (k: number) => !!chunkMeshes.get(k) && !pending.has(k) && !made.has(k) && !show.has(k) && !half.has(k) && !jobs.inWork(k) && !world.touched.has(k) && !joined.get(k)?.redo && edged(k);
/** сверить кусок: всё ли собранное лежит в сетках кадра (нет — дорисовать), а всё ли собрано верно, скажет поток. false — кусок занят, спросить позже */
export function recheck(k: number): boolean {
  const c = slabCache.get(k), keys = joined.get(k)?.keys; if (!still(k) || !c || !keys || !jobs.canSend(k) || !jobs.idle()) return false; tables(); if (!still(k)) return false;
  const have = new Uint32Array(keys.length), lost = new Set<number>(); for (const m of chunkMeshes.get(k)!) { const { s, d, q } = m.userData.part, n = inst1(m) ? 0 : 4; for (let j = 0; j < s.length; j++) if (d[j]) have[s[j]] += (q[j + 1] - q[j]) * n; }
  keys.forEach((q, i) => { const s = c.get(q); let n = 0; if (s) for (const l of [s.groups, ...s.twigs, s.deco]) for (const g of l.values()) n += g.v; if (n !== have[i]) lost.add(q); });
  if (lost.size) { amiss.lost += lost.size; made.set(k, lost); addPending(k, new Set()); dirty(); return false; }
  const z = asleep.get(k), need = keys.filter(q => !c.get(q)?.deep && !z?.has(q)); /* спящим положено быть прежними: их соберут, когда покажутся */ if (!need.length) return true; checks.add(k); if (give(k, need, null)) return true; checks.delete(k); return false;
}
/** клетки куска: 16×16 по горизонтали × SLAB по высоте */
// спрашивают на каждый ждущий кусок в каждом кадре, а меняется он, только когда появился или исчез слой: список — из памяти, пока высоты те же
/** на этот кадр хватит: видеокарте уже много, или ждёт то, что открылось взгляду, — оно важнее новой земли */ const full = () => laden() || owing();
const cellsMem = new WeakMap<object, { sign: string, have: Set<number> }>();
const cellsOf = (c: { layers: Map<number, Uint16Array> }): ReadonlySet<number> => { const slabs: number[] = []; let was = NaN; for (const y of c.layers.keys()) { if (y > st.cutY) continue; const s = Math.floor(y / SLAB); if (s !== was && !slabs.includes(was = s)) slabs.push(s); }
  const sign = slabs.join(), old = cellsMem.get(c); if (old?.sign === sign) return old.have; const have = new Set<number>(); for (const s of slabs) for (let q = 0; q < 16; q++) have.add(cellId(s, q & 3, q >> 2)); const list = new Set([...have].sort((a, b) => a - b)); cellsMem.set(c, { sign, have: list }); return list; }; // по порядку: снизу вверх
/** отдать клетки куска потоку; deep — у каких только узнать, сквозь что в них видно */
function give(k: number, need: number[], deep: Set<number> | null) {
  const lids: [number, number, number, number][] = []; for (const [key, s] of bare) { const [x, y, z] = key.split(',').map(Number); if (ck(x >> 6, z >> 6) === k) lids.push([x, y, z, bareId(s)]); }
  return unfilled(() => jobs.send(world, k, need, { ...tab, Oc, Ft, Fa, Lq, Sd, Ov, By, Lk, Bk, fall: Fall, water: world.id(WATER), leaves: leafLook(), blend: gfx.blend ?? 2, info, stamp: id => stampOf(tab.T[id], Nm[id]), lush: lushMat }, st.cutY, lids, world.id(STONE), deep));
}
/** бесконечный мир: кусок собирает поток, если правка больше заплатки (16 клеток, buildChunk) или дальше 16 блоков: течёт вода, горит лес, опадает листва — на кадр позже не заметно, а страница свободна. true — отдан, 'busy' — потоки заняты, false — собрать здесь */
function toWorker(k: number, ys: Set<number> | null | undefined, /** не все соседи на месте: на странице собирать нельзя */ alone = false): boolean | 'busy' {
  const c = world.chunks.get(k); if (!world.endless || !c || far(k, 48) || !jobs.canSend(k)) return false; const cache = slabCache.get(k);
  if (!jobs.inWork(k) && (!ys || !cache) && !jobs.idle()) return 'busy'; // потоки заняты — и считать, что отдать, незачем: спросят в следующем кадре
  const all = [...cellsOf(c)]; if (jobs.inWork(k)) { if (!ys) return false; if (all.every(q => cache?.has(q))) return !alone && close(k, ys) ? false : 'busy'; for (const q of ys) cache?.delete(q); return true; } // ещё не показан, а клетки изменились: из ответа они вычеркнуты, соберутся после него
  const need = all.filter(q => !ys || !cache?.has(q) || ys.has(q)); if (!need.length || !alone && need.length < 17 && close(k, need)) return false;
  return give(k, need, !ys || !cache ? deepOf(k, need) : null) || 'busy';
}
/** таблицы по номеру палитры. В бесконечном мире палитра растёт при каждом куске — дополняем, а не считаем заново: на телефоне это была заметная часть сборки (запись главного, 2026-12-25).
 * Модель состояния сменилась (другой ресурспак, другой мир) — всё заново */
const tab = { T: [] as any[], O: new Uint8Array(0), Hd: new Uint8Array(0), C: new Uint8Array(0), Lv: new Uint8Array(0), first: new Map<string, number>() };
const more = (a: Uint8Array, n: number, from: number, f: (i: number) => unknown) => { const b = new Uint8Array(n); b.set(a.subarray(0, from)); for (let i = from; i < n; i++) b[i] = Number(f(i) || 0); return b; };
/** у ресурспака соединённые картинки смотрят и на закрытых соседей — с ним пересобираем всё */ world.solid = id => !mc.hasPack() && !!tab.O[id];
function tables() { if (world.endless) { world.id(WATER); world.id(STONE); } // вода — и для залитых блоков: потоку она нужна в таблице; камень — край, за которым земли ещё нет
  const pal = world.pal, n = pal.length, T = pal.map(s => mc.READY.get(s)), old = tab.T; let from = old.length; if (from > n) from = 0; for (let i = 0; i < from; i++) if (T[i] !== old[i]) { from = 0; break; }
  tab.T = T; if (from === n) return; if (!from) { jobs.forget(); tab.first.clear(); Nm = []; Pp = []; Lk = []; }
  tab.O = more(tab.O, n, from, i => T[i]?.opaque); tab.C = more(tab.C, n, from, i => /^minecraft:(dirt_path|farmland)\b/.test(pal[i]) ? 2 : T[i]?.cube); /* тропинка и грядка ниже блока, но бока между соседними — закрыты, как в игре: раньше они просвечивали линиями по стыкам (заметил пользователь 2026-12-26) */ tab.Lv = more(tab.Lv, n, from, i => /_leaves\b/.test(pal[i]));
  tab.Hd = more(tab.Hd, n, from, i => tab.O[i] || tab.Lv[i] && T[i]?.cube && T[i].full); // у пака листва бывает и не кубом
  Bk = more(Bk, n, from, i => bakes(T[i]));
  Oc = more(Oc, n, from, i => { const g = pal[i] && gInfo(pal[i]); return g && g.flags & FLAG.occlude && g.occlusion.some((b: number[]) => b[0] <= -.5 && b[1] <= -.5 && b[2] <= -.5 && b[3] >= .5 && b[4] >= .5 && b[5] >= .5); });
  for (let i = from; i < n; i++) { const s = pal[i], m = Nm[i] = s.split('[')[0]; Pp[i] = s ? mc.parse(s) : null; if (tab.Lv[i] && !tab.first.has(m)) tab.first.set(m, i); Lk[i] = tab.Lv[i] ? tab.first.get(m)! : i; }
  fluidTables(from);
}
/** блоки, что игрок только что сломал или поставил сам, и когда. Их клетки собираем раньше всего и в том же кадре, сколько бы вокруг ни менялось: рядом опадала листва, текла вода, приходила земля — и сломанный блок ждал общей очереди, висел в кадре до 3 секунд (замер 2026-12-27; заметил пользователь) */
const mine = new Map<string, number>(); export const byHand = (keys: Iterable<string>) => { for (const k of keys) mine.set(k, performance.now()); };
function handFirst() {
  if (!mine.size) return; const t = performance.now(), by = new Map<number, Set<number>>();
  for (const [key, at] of mine) { if (t - at > 2000) { mine.delete(key); continue; } const [x, y, z] = key.split(',').map(Number); if (!world.touchedY.get(ck(x >> 6, z >> 6))?.has(cellId(Math.floor(y / SLAB), (x & 63) >> 4, (z & 63) >> 4))) continue; // ядро ещё не ответило
    mine.delete(key); for (let i = 0; i < 27; i++) { const a = x - 1 + i % 3, b = y - 1 + Math.floor(i / 3) % 3, c = z - 1 + Math.floor(i / 9), k = ck(a >> 6, c >> 6), q = cellId(Math.floor(b / SLAB), (a & 63) >> 4, (c & 63) >> 4); if (world.touchedY.get(k)?.has(q)) { let s = by.get(k); if (!s) by.set(k, s = new Set()); s.add(q); } } }
  atOnce(by, Infinity);
}
/** собрать только эти клетки и сейчас же; прочее, что ждёт в этих кусках, — своим чередом. glue — сколько мс можно склеивать кусок, если заплаткой не вышло */
function atOnce(by: Map<number, Set<number>>, glue: number) {
  let ready = false; for (const [k, ys] of by) { const c = world.chunks.get(k), cache = slabCache.get(k); if (!c || !cache || !chunkMeshes.has(k) || !edged(k) || [...cellsOf(c)].filter(q => !cache.has(q) && !ys.has(q)).length > 4) continue; // не готов — общим порядком
    if (!ready) { tables(); ready = true; } jobs.cancel(k, false, ys); const t1 = performance.now(); try { if (buildChunk(k, ys, Infinity, performance.now() + glue, true)) { show.add(k); addPending(k, new Set()); } } catch (e) { mc.noteErr(e); continue; }
    const p = pendingY.get(k), had = p?.size; for (const q of ys) { world.touchedY.get(k)!.delete(q); p?.delete(q); asleep.get(k)?.delete(q); } if (had && !p!.size && !made.has(k) && !show.has(k) && !joined.get(k)?.redo) { pending.delete(k); pendingY.delete(k); } /* ждать больше нечего: пустой список значит «склеить целиком» */ if (!world.touchedY.get(k)!.size) { world.touched.delete(k); world.touchedY.delete(k); } st.rebuilt = true; took('сборка', t1); }
}
/** каких моделей ещё нет. Палитра только растёт, поэтому смотрим лишь новое: раньше на каждую пересборку — все сотни состояний мира */
let palWas: string[] | null = null, palN = 0, lag: number[] = [];
function missing() {
  const p = world.pal, has = (s: string) => mc.READY.has(s); if (p !== palWas || p.length < palN) { palWas = p; palN = 0; lag = []; } for (; palN < p.length; palN++) if (palN && !has(p[palN])) lag.push(palN);
  if (lag.length) lag = lag.filter(i => !has(p[i])); const miss = lag.filter(i => world.cnt[i] > 0).map(i => p[i]); for (const s of [WATER, STONE]) if (!has(s)) miss.push(s); /* вода — и для залитых блоков */ return miss;
}
export function rebuild() {
  queued = false; if (bench.hold) return; // проверка скорости: потом позовёт сама (deep.ts, runFlight)
  { // новые модели ещё грузятся — оставляем старую картинку, перестроим, когда всё готово (без мигания)
    const miss = missing();
    if (miss.length) { queued = true; Promise.all(miss.map(s => mc.template(s).catch(() => mc.READY.set(s, { parts: [], quads: [], full: false })))).then(() => { queued = false; dirty(); }); return; }
  }
  if (st.allDirty) { bcol.clear(); flats.clear(); for (const c of world.chunks.keys()) addPending(c, null); for (const c of chunkMeshes.keys()) addPending(c, null); st.allDirty = false; }
  if (world.endless) { handFirst(); rims(); for (const c of [...world.touched]) { const ys = world.touchedY.get(c); if (!ys || pending.has(c)) continue;
      if (!chunkMeshes.has(c)) { for (const q of ys) slabCache.get(c)?.delete(q); jobs.cancel(c, false, ys); world.touched.delete(c); world.touchedY.delete(c); continue; } // за дальностью: соберётся, когда подойдёшь (lod)
      let far = false; for (const q of ys) { const no = unseen(c, [q]); if (!no && cellDist(c, q) < 48) { asleep.get(c)?.delete(q); continue; } ys.delete(q); far ||= !no; const h = asleep.get(c); /* спит */ if (h) h.add(q); else asleep.set(c, new Set([q])); }
      if (far && !later) later = setTimeout(() => { later = 0; wakeCells(); }, 250); // видно, но далеко (течёт вода) — не чаще 4 раз в секунду
      if (!ys.size) { world.touched.delete(c); world.touchedY.delete(c); } }
    if (!world.touched.size && !undone()) { if (world.unsaved.size) saveWorld(); return; } }
  // правка на краю: сломанный блок — в одном куске, открывшаяся стена — в соседнем. Собираем их первыми и в одном кадре, иначе на миг видно сквозь землю
  // (заметил пользователь 2026-12-25). ponytail: до 4 кусков (угол); взрыв и потоп шире — по-прежнему по частям, чтобы кадр не замирал
  let whole = world.touched.size <= 4 && [...world.touched].every(c => world.touchedY.get(c)) && (!world.endless || [...world.touched].reduce((n, c) => n + world.touchedY.get(c)!.size, 0) <= 2 && [...world.touched].some(c => close(c, world.touchedY.get(c)!))) ? world.touched.size : 0; // кусок целиком (пришёл в бесконечном мире) — порциями. Сломанное и поставленное рукой собрано раньше (handFirst), здесь — природа: течёт вода, опала листва. Она — порциями: 13 клеток за кадр — рывок, и 8 тоже (на Redmi до 68 мс, 2026-12-27)
  // бесконечный мир: собираем только задетое. Раньше кусок шёл целиком, вместе со всем, что в нём уже ждало (края у новой земли, до сотни клеток), и без предела по времени: 106 мс за раз на компьютере, 89 на Redmi (2026-12-27)
  if (whole && world.endless) { atOnce(new Map([...world.touchedY].map(([k, l]) => [k, new Set(l!)])), JOIN); whole = 0; }
  for (const c of world.touched) addPending(c, world.touchedY.get(c)); if (whole) { const rest = [...pending].filter(c => !world.touched.has(c)); pending.clear(); for (const c of world.touched) pending.add(c); for (const c of rest) pending.add(c); whole = world.touched.size; } world.touched.clear(); world.touchedY.clear();
  // В ПУТИ. Новая земля и роняла кадры: на Redmi с ней 24 % кадров дольше 40 мс, без неё — 2 % (по очереди, 2026-12-27). Видеокарта занята — кадр не рисуется, а сборка шла дальше, и за один раз ей уходило до 3,5 МБ: теперь ждёт, пока не заберут уже собранное. И времени ей в кадре вдвое меньше
  const paced = world.endless && budget <= 8, most = paced ? 4 : budget; if (paced && !whole && full()) { if (world.unsaved.size) saveWorld(); dirty(); return; }
  tables(); const t0 = performance.now(), glue = world.endless ? t0 + (budget > 8 ? budget : JOIN) : Infinity; let cut = false;
  st.rebuilt = true;
  // try: один кривой кусок не должен ронять всю отрисовку каждый кадр
  // бесконечный мир: сперва куски, которых ещё не видно, от ближних к дальним, потом правки по очереди. Иначе края, что ждут пересборки после каждого соседа, стояли в потоках перед новой землёй
  const line = [...pending], head = world.endless ? line.slice(whole).filter(c => !chunkMeshes.has(c)).sort((a, b) => chunkDist(a) - chunkDist(b)) : [], first1 = new Set(head);
  for (const c of head.length ? [...line.slice(0, whole), ...head, ...line.slice(whole).filter(c => !first1.has(c))] : line) { const first = whole-- > 0; if (paced && !first && full()) { cut = true; break; } const alone = world.endless && world.chunks.has(c) && !edged(c); if (world.endless && !chunkMeshes.has(c) && world.chunks.has(c) && far(c, 32)) { pending.delete(c); pendingY.delete(c); show.delete(c); continue; } /* за дальностью: подойдёшь — соберётся (lod) */ if (show.has(c) || made.has(c) && chunkMeshes.has(c) && pendingY.get(c)?.size) try { if (buildChunk(c, new Set(), paced ? t0 + most : Infinity, glue)) { show.add(c); cut = true; break; } show.delete(c); if (pendingY.get(c)?.size === 0) { pending.delete(c); pendingY.delete(c); took('сборка', t0); continue; } /* больше ничего не ждёт. Раньше кусок шёл дальше с пустым списком — «склеить целиком» — и уходил видеокарте второй раз подряд (замер 2026-12-29: в полёте каждый второй новый кусок) */ } catch (e) { mc.noteErr(e); } /* готовое — сразу: вода течёт без остановки, и очередь правок может не кончаться */ const ys = pendingY.get(c), t1 = performance.now(), gone = !first && toWorker(c, ys, alone); if (gone === 'busy' || alone && !gone && (!ys || ys.size) && !far(c, 48)) continue; pending.delete(c); pendingY.delete(c); if (gone) { took('сборка', t1); if (performance.now() - t0 > most) { cut = true; break; } continue; } try { const left = buildChunk(c, ys, first ? Infinity : t0 + most, first ? Infinity : glue); if (left) { addPending(c, left); cut = true; } } catch (e) { mc.noteErr(e); } took('сборка', t1); { const d = performance.now() - t1; built.ms += d; built.n++; if (d > built.worst) built.worst = d; } if (whole > 0) continue; if (performance.now() - t0 > most) { cut = true; break; } }
  if (world.endless && world.unsaved.size) saveWorld(); // не ждём, пока достроится картинка: в пути она достраивается всегда
  if (undone()) { if (cut || !jobs.working()) dirty(); return; } // остальное считают потоки: ответят — позовут
  const t2 = performance.now(); tris = 0; for (const l of chunkMeshes.values()) for (const m of l) tris += (m as any).isInstancedMesh ? (m.geometry.index?.count ?? 0) / 3 * m.userData.part.n : m.userData.part.n * 2;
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
  for (const [s, t] of mc.READY as Map<string, any>) { for (const q of t?.quads || []) if (q.mat?.map) { try { arrM.add(info(q.mat).mat); if (!t.boxes?.length) arrM.add(info(q.mat, false, true).mat); if (/_leaves/.test(s)) { arrM.add(info(q.mat, true).mat); arrM.add(info(lushMat(q.mat)).mat); } } catch {} } if (t && bakes(t)) try { for (const m of stampOf(t, s.split('[')[0]).mats) arrM.add(m.mat); } catch {} /* трава, цветы, факелы — свои материалы, часто двусторонние */ for (const p of t?.parts || []) if (p.mat && !partM.has(p.mat)) partM.set(p.mat, p.geo); }
  const g = new THREE.Group(), tri = new THREE.BufferGeometry(); tri.boundingSphere = new THREE.Sphere();
  packed(tri, new Uint16Array(12), new Uint16Array(6), new Uint8Array(12), new Int8Array(12)); tri.setIndex([0, 1, 2]);
  for (const m of arrM) { const o = new THREE.Mesh(tri, m); o.customDepthMaterial = m.userData.depth; o.castShadow = !(m as any).transparent; o.frustumCulled = false; g.add(o); }
  for (const [m, geo] of partM) { const o = new THREE.InstancedMesh(geo, m, 1); o.setMatrixAt(0, M4.identity()); o.castShadow = casts(o); o.frustumCulled = false; g.add(o); }
  for (const o of samples()) g.add(o); // мобы и вещи
  scene.add(g);
  const glows = look.src; try { flushArr(renderer); shining(!glows); renderer.compile(scene, cam); shining(glows); renderer.compile(scene, cam); // земля — двумя шейдерами: взял в руку факел — второй уже готов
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
const WATER = 'minecraft:water[level=0]', STONE = 'minecraft:stone';
let Lq = new Uint8Array(0), Ft = new Uint8Array(0), Fa = new Uint8Array(0), Sd = new Uint8Array(0), Ov = new Uint8Array(0), Fall = new Uint8Array(0), By = new Uint8Array(0); // By — занимает сторону листвы: ветки туда не растут; Ov — стекло, лёд, слизь, мёд, листва (HalfTransparentBlock, LeavesBlock)
function fluidTables(from: number) {
  const pal = world.pal, n = pal.length, f = pal.map((s, i) => i < from ? null : fluidOf(s)); Ft = more(Ft, n, from, i => f[i] && (f[i]!.t === 'water' ? 1 : 2)); Fa = more(Fa, n, from, i => f[i]?.a); Lq = more(Lq, n, from, i => f[i] && !f[i]!.box && Ft[i]); Sd = more(Sd, n, from, i => fSolid(pal[i]));
  Fall = more(Fall, n, from, i => /level=(8|9|1\d)/.test(pal[i])); Ov = more(Ov, n, from, i => /^minecraft:([a-z_]*glass|ice|frosted_ice|slime_block|honey_block|[a-z_]+_leaves)(\[|$)/.test(pal[i] || ''));
  By = more(By, n, from, i => pal[i] && !Lq[i] && !/^minecraft:(([a-z]+_)?air|[a-z_]*lantern|[a-z_]*chain|bubble_column)(\[|$)/.test(pal[i])); // лампы и цепи висят среди веток (просил пользователь 2026-12-26)
}
/** листва: у природной кроны соседние блоки — разные состояния (distance 1…7), а картинка одна: Lk — первое из них, чтобы склеивать грани */
let Lk: number[] = [];
let Nm: string[] = [], Pp: any[] = []; const badCtm = new WeakSet(); // имя блока по номеру палитры (без свойств) — соединённые текстуры (CTM) тянутся к таким же
// вершина — 20 байт вместо 48 (как у Sodium — целыми числами): p — место в клетке 16×16×8 (шаг 1/2048 блока, от −8) и слой текстуры, u — место на текстуре
// (шаг 1/2048, целые повторы убраны), c — тон (байты) и столбец клетки в куске, n — нормаль и высота клетки. Распаковка — texarr.ts, patch. ponytail: высота клетки — байт, постройки от −1024 до 1023
function packed(geo: THREE.BufferGeometry, p: Uint16Array, u: Uint16Array, c: Uint8Array, n: Int8Array) {
  geo.setAttribute('vp', new THREE.BufferAttribute(p, 4)); geo.setAttribute('vt', new THREE.BufferAttribute(u, 2)); geo.setAttribute('vc', new THREE.BufferAttribute(c, 4)); geo.setAttribute('vn', new THREE.BufferAttribute(n, 4));
}
const stamps = new WeakMap<object, Stamp>();
/** модель можно класть в общую сетку: вся из обычных граней, без полупрозрачного и соединённых картинок. 2 — верх и низ одинаковы (бамбук, столб забора): между двумя такими граней не видно */
function bakes(t: any): number {
  if (!t || !t.boxes?.length || !t.quads?.length || t.cube) return 0; const tris = t.parts.reduce((a: number, p: any) => a + (p.geo.index?.count ?? p.geo.attributes.position.count) / 3, 0);
  if (tris !== t.quads.length * 2 || !t.quads.every((q: any) => { const im = q.mat?.map?.image; return im && im.width === im.height && !q.mat.transparent && !q.ctm && !q.ov && q.p.every((v: number) => Math.abs(v) < 7); })) return 0;
  const cut = (d: number) => t.quads.filter((q: any) => q.di === d).map((q: any) => [0, 2].map(k => [0, 1, 2, 3].map(i => q.p[i * 3 + k].toFixed(3)).sort().join()).join('|')).sort().join(';'); const a = cut(2); return a && a === cut(3) ? 2 : 1;
}
/** Пустые края картинки растения не рисуем: прозрачная точка стоит видеокарте почти как видимая (замер на телефоне 2026-12-26). Грань — до видимых точек; две полосы, верхняя и нижняя,
 *  если так заметно меньше (трава вверху редкая). Анимированные — целиком: кадры разные */
export function trimQuad(q: any): any[] { const { sym } = q; // sym — её же видно сзади зеркально: пустое — то, что пусто с обеих сторон
  const im = q.mat.map?.image, d = im?.data as Uint8Array | undefined, U = q.u as number[]; if (!d || q.mat.map.userData.anim || Math.min(...U) < -1e-6 || Math.max(...U) > 1 + 1e-6) return [q];
  const w = im.width, h = im.height, us = [U[0], U[2], U[4], U[6]], vs = [U[1], U[3], U[5], U[7]], u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), eq = (x: number, y: number) => Math.abs(x - y) < 1e-6;
  const at = (u: number, v: number) => us.findIndex((x, i) => eq(x, u) && eq(vs[i], v)), o = at(u0, v0), a = at(u1, v0), b = at(u0, v1); if (o < 0 || a < 0 || b < 0 || at(u1, v1) < 0 || eq(u0, u1) || eq(v0, v1)) return [q];
  const box = (y0: number, y1: number) => { let x2 = w, x3 = -1, y2 = h, y3 = -1; for (let y = y0; y < y1; y++) for (let x = Math.floor(u0 * w + 1e-4); x < Math.ceil(u1 * w - 1e-4); x++) if (d[(y * w + x) * 4 + 3] > 25 || sym && d[(y * w + w - 1 - x) * 4 + 3] > 25) { x2 = Math.min(x2, x); x3 = Math.max(x3, x + 1); y2 = Math.min(y2, y); y3 = Math.max(y3, y + 1); } return x3 < 0 ? null : [x2, y2, x3, y3]; };
  const lo = Math.floor(v0 * h + 1e-4), hi = Math.ceil(v1 * h - 1e-4), size = (r: number[] | null) => r ? (r[2] - r[0]) * (r[3] - r[1]) : 0, all = box(lo, hi); if (!all) return [q];
  let best: (number[] | null)[] = [all], area = size(all) * .8; for (let y = all[1] + 1; y < all[3]; y++) { const two = [box(lo, y), box(y, hi)], n = size(two[0]) + size(two[1]); if (n < area) { area = n; best = two; } }
  return best.filter(r => r).map(r => { const lim = [Math.max(u0, r![0] / w), Math.max(v0, r![1] / h), Math.min(u1, r![2] / w), Math.min(v1, r![3] / h)], u: number[] = [], p: number[] = [];
    for (let i = 0; i < 4; i++) { const x = eq(us[i], u0) ? lim[0] : lim[2], y = eq(vs[i], v0) ? lim[1] : lim[3], f = (x - u0) / (u1 - u0), g = (y - v0) / (v1 - v0); u.push(x, y); for (let k = 0; k < 3; k++) p.push(q.p[o * 3 + k] + (q.p[a * 3 + k] - q.p[o * 3 + k]) * f + (q.p[b * 3 + k] - q.p[o * 3 + k]) * g); }
    return { ...q, u, p }; });
}
/** двусторонний близнец материала */ const twins = new WeakMap<THREE.Material, THREE.Material>(), twin = (m: THREE.Material) => { let o = twins.get(m); if (!o) twins.set(m, o = Object.assign(m.clone(), { side: THREE.DoubleSide })); return o; };
/** грани спина к спине — одной двусторонней (texarr.ts, bothSides): вершин вдвое меньше. Картинка сзади должна быть той же или зеркальной по ширине, иначе остаются две */
function paired(quads: any[]): any[] {
  const out: any[] = [], left = new Set(quads), near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
  for (const q of quads) { if (!left.delete(q)) continue; let best: any = null; if (q.mat.side === THREE.FrontSide && !q.mat.transparent) for (const r of left) { if (r.mat !== q.mat || !q.n.every((v: number, i: number) => near(v, -r.n[i]))) continue;
      const to = [0, 1, 2, 3].map(i => [0, 1, 2, 3].find(j => [0, 1, 2].every(k => near(q.p[i * 3 + k], r.p[j * 3 + k])))); if (to.some(j => j === undefined) || !to.every((j, i) => near(q.u[i * 2 + 1], r.u[j! * 2 + 1]))) continue;
      const same = to.every((j, i) => near(q.u[i * 2], r.u[j! * 2])), sym = !same && to.every((j, i) => near(q.u[i * 2] + r.u[j! * 2], 1)); if (same || sym) { best = { ...q, mat: twin(q.mat), sym }; left.delete(r); break; } }
    out.push(best ?? q); } return out;
}
function stampOf(t: any, name: string): Stamp {
  let s = stamps.get(t); if (s) return s; const by = new Map<string, any[]>(); for (const q of paired(t.quads).flatMap(trimQuad)) { const f = info(q.mat, false, true), k = `${f.mat.uuid}|${f.r},${f.g},${f.b}|${f.kind}`, l = by.get(k); if (l) l.push([f, q]); else by.set(k, [[f, q]]); }
  s = { weed: WEED.test(name), mats: [...by.values()].map(l => { const p = new Uint16Array(l.length * 16), u = new Uint16Array(l.length * 8), n = new Int8Array(l.length * 16);
    l.forEach(([f, q], i) => { const u0 = Math.floor(Math.min(q.u[0], q.u[2], q.u[4], q.u[6]) + 1e-6), v0 = Math.floor(Math.min(q.u[1], q.u[3], q.u[5], q.u[7]) + 1e-6);
      for (let v = 0, j = i * 16; v < 4; v++, j += 4) { for (let k = 0; k < 3; k++) { p[j + k] = fix(q.p[v * 3 + k] + U0); n[j + k] = Math.round(q.n[k] * 127); } p[j + 3] = f.layer; u[i * 8 + v * 2] = fix(q.u[v * 2] - u0) | (q.sym ? 16 * U1 : 0); u[i * 8 + v * 2 + 1] = fix(q.u[v * 2 + 1] - v0); } });
    return { ...l[0][0], p, u, n }; }) }; stamps.set(t, s); return s;
}
export const slabCache = new Map<number, Map<number, Slab>>(); // кусок → клетка (cellId) → собранное
// грани жидкости прячутся и за блоками, которые в игре закрывают соседей целиком (canOcclude + целая форма), даже если у нас они
// «не непрозрачные» (у дёрна полупрозрачная накладка на боках): иначе низ воды рисовался поверх травы и сквозь воду был виден вторым слоем
// (FluidRenderer.isFaceOccludedByNeighbor). ponytail: только для жидкостей — у обычных блоков грани к такому соседу пока не прячем
let Oc = new Uint8Array(0), Bk = new Uint8Array(0);
/** соединённые текстуры (CTM) — правила ресурспака по месту и соседям */
const ctm: Env['ctm'] = ({ emit, idAt, cid, off }) => { const { T, O } = tab;
  const cq = { mat: null, p: null, n: null, u: null }; // грань с CTM: та же грань, но плитка (свой слой) по месту блока
  // соединяется ли блок с соседом (dx,dy,dz) по правилу: тот же блок / то же состояние / та же текстура на этой стороне
  const joins = (r: any, q: any, x: number, y: number, z: number) => (dx: number, dy: number, dz: number) => {
    const o = idAt(x + dx, y + dy, z + dz);
    return r.connect === 'state' ? o === cid() : r.connect === 'tile' ? !!T[o]?.quads.some((p: any) => p.d === q.d && p.tex === q.tex) : Nm[o] === Nm[cid()];
  };
  const hasTex = (o: number, d: string, set: Set<string>) => !!T[o]?.quads.some((p: any) => p.d === d && set.has(p.tex));
  // слои поверх грани (overlay): плитки по соседям — каждая отдельной гранью чуть над исходной
  const emitOv = (q: any, x: number, y: number, z: number, lift: boolean) => {
    for (const c of q.ov) {
      const r = c.rule, same = joins(r, q, x, y, z), at = (v: number[]) => idAt(x + v[0], y + v[1], z + v[2]);
      const ts = r.method !== 'overlay' ? [pick(r, x, y, z, q.d, same, c.axis)] : overlayTiles(q.d,
        v => { const o = at(v), p = Pp[o]; return !!T[o]?.full && (!r.cblocks || mc.inBlocks(r.cblocks, p.name, p.props)) && (!r.ctex || hasTex(o, q.d, r.ctex)) && !same(v[0], v[1], v[2]); },
        v => { const o = at(v), p = Pp[o]; return !!p && (!r.blocks || mc.inBlocks(r.blocks, p.name, p.props)) && (!r.tex || hasTex(o, q.d, r.tex)); },
        v => !O[at(v)]);
      for (const i of ts) if (c.mats[i]) { off(.002 * (1 + ts.indexOf(i))); cq.mat = c.mats[i]; cq.p = q.p; cq.n = q.n; cq.u = q.u; emit(cq, x, y, z, lift, 1, 1); }
      off(0);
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
  return { ctm: emitCtm, ov: emitOv };
};
/** то, что сборщику клеток (mesh.ts) нужно со страницы */
const env = (): Env => ({ ...tab, Oc, Ft, Fa, Lq, Sd, Ov, By, Lk, Bk, idAt: (x, y, z) => world.idAt(x, y, z), min: world.min, cutY: st.cutY, leaves: leafLook(), rgb: biomeRGB, info, stamp: id => stampOf(tab.T[id], Nm[id]), water: mc.READY.get(WATER),
  lushOf: t => { const m = t.quads.find((q: any) => q.di >= 0 && q.mat?.map)?.mat; return m && lushMat(m); }, fall: id => !!Fall[id],
  moving: () => bare.size > 0, bare: (x, y, z) => { const s = bare.size && bare.get(`${x},${y},${z}`); return s ? bareId(s) : 0; }, ctm });
/** КУСОК ПО ЧАСТЯМ: склеить и отправить видеокарте все сетки куска разом — до 27 мс на компьютере (2026-12-27). Кладём по сетке, пока в кадре есть время; прежняя картинка стоит, новая покажется целиком. Клетки за это время изменились — начинаем заново */
const half = new Map<number, { slabs: Slab[], at: number, list: THREE.Mesh[], /** какие клетки видны (cull.ts, seenNow) — одно на все порции */ seen: ((cell: number) => boolean) | null, /** сколько байт каждой посылки ещё нужно */ used: Map<ArrayBufferLike, number> }>(), /** мс кадра на склейку */ JOIN = 4;
/** клетки одного материала — порциями примерно по 480 КБ: большая сетка — это 2 МБ видеокарте в одном кадре. Команд от этого не больше (ground.ts), а меняется видимое — переписываются номера вершин только задетой порции */
function lots(l: [number, G][], most = 12288) { const out: [number, G][][] = []; let n = Infinity; for (const e of l) { if (n + e[1].v > most) { out.push([]); n = 0; } out[out.length - 1].push(e); n += e[1].v; } return out; }
function unhalf(k: number) { const h = half.get(k); if (!h) return; half.delete(k); for (const m of h.list) lift(m); }
export function buildChunk(k: number, ys?: Set<number> | null, until = Infinity, /** до этого времени склеивать */ glue = Infinity, /** правка рукой: только эти клетки, прочее новое — следом */ now = false): Set<number> | void { // ys — какие слои пересобрать (нет — все); не успел до until — вернёт, что осталось, прежняя картинка пока на месте
  const c = world.chunks.get(k); if (!c || far(k, 48)) { drop(k); slabCache.delete(k); return; } // за дальностью — не собираем: соберётся, когда подлетишь
  // клетки куска: 16×16 по горизонтали × SLAB по высоте. Собранные — в памяти; правка пересобирает только задетые (world.touchedY)
  let cache = slabCache.get(k); if (!cache || !ys) slabCache.set(k, cache = new Map());
  const have = cellsOf(c);
  for (const b of [...cache.keys()]) if (!have.has(b)) cache.delete(b); // клетка опустела
  const todo = [...have].filter(q => !cache!.has(q) || ys?.has(q)); // не задетые — из памяти
  const done = now ? undefined : made.get(k); if (!now) made.delete(k); const make = todo.length ? mesher(env()) : null!, all = done?.size ? [...new Set([...done, ...todo])].filter(q => have.has(q)) : todo;
  for (let n = 0; n < todo.length; n++) { const cell = todo[n]; if (n && performance.now() > until) { if (done || joined.has(k)) made.set(k, new Set([...done ?? [], ...todo.slice(0, n)])); /* собрано, но в кадре их ещё нет. Раньше кусок без made о них забывал: рядом с игроком оставалась прежняя картинка — вода обрывалась ступенькой (пользователь, 2026-12-31) */ return new Set(todo.slice(n)); }
    cache.set(cell, unfilled(() => make(c, cell))!);
  }
  // Край у нового соседа — это до сотни клеток: кладём их заплатками, по нескольку за кадр. Раньше больше 16 клеток значило «отправить весь кусок заново», до 4 МБ вместо сотен КБ
  let fresh = all, rest1 = false; if (world.endless && all.length > 1 && !now && !joined.get(k)?.redo && chunkMeshes.has(k)) { let n = 0, v = 0; for (; n < all.length && n < 16 && (!n || v < 24576); n++) { const s = cache.get(all[n]); if (s) for (const l of [s.groups, ...s.twigs, s.deco]) for (const g of l.values()) v += g.v; } if (n < all.length) { fresh = all.slice(0, n); made.set(k, new Set(all.slice(n))); rest1 = true; } }
  // слои — в одну сетку на материал (как раньше: вызовов отрисовки не больше), копированием готовых массивов
  const keys = [...cache.keys()].sort((a, b) => a - b), slabs = keys.map(b => cache!.get(b)!);
  // ПРАВКА НЕСКОЛЬКИХ КЛЕТОК: кусок целиком не склеиваем (это 64×64 на всю высоту — на телефоне 50 мс на каждый сломанный блок, замер 2026-12-26). В прежних сетках клетки гасим, новые
  // кладём рядом маленькими сетками; накопилось — склеит mergeLater или эта же правка
  const had = chunkMeshes.get(k), was = joined.get(k), fit = had && was && (now || !was.redo) && (ys?.size || done?.size) && fresh.length && fresh.length < 17 && was.keys.length === keys.length && was.keys.every((q, i) => q === keys[i]) ? new Set(fresh.map(q => keys.indexOf(q))) : null;
  // правят обычно одно место — клетки ложатся в ту же заплатку (до 16 клеток); не влезли — в новую, а после четвёртой кусок склеивается целиком: сеток немного, сколько бы ни копали и ни текла вода
  // Участок рисуется одной командой, сколько бы в нём ни было сеток, поэтому правка — своя маленькая заплатка: видеокарте уходят только изменившиеся клетки, а не вся прежняя заплатка (до 16 клеток) ради одной. Копии моделей (заборы, сундуки) — всё ещё команда на сетку: с ними заплатки объединяем, как раньше
  const alone = fit && was!.over.length < OVER && was!.over.filter(o => o.list.some(inst1)).length < 4, one = !fit || alone ? undefined : was!.over.find(o => new Set([...o.cells, ...fit]).size <= 16),
    // Мелких заплаток накопилось — склеиваем их между собой, а не весь кусок: рост бамбука и листвы гонял видеокарте по 4 МБ одной и той же земли каждые три секунды, хотя игрок стоял на месте (замер 2026-12-29: 55 МБ за 40 с)
    small = alone ? was!.over.filter(o => o.cells.size <= 5) : [], pals = one ? [one] : small.length > 5 ? small : [], hot = fit && (alone || one) ? new Set([...pals.flatMap(o => [...o.cells]), ...fit]) : null;
  let part = half.get(k); if (part && (hot || part.slabs.length !== slabs.length || part.slabs.some((s, i) => s !== slabs[i]))) { unhalf(k); part = undefined; }
  const join = (pick: (s: Slab) => Map<THREE.Material, G>) => { const out = new Map<THREE.Material, [number, G][]>(); slabs.forEach((s, i) => { if (!hot || hot.has(i)) for (const [m, g] of pick(s)) if (g.v) { let a = out.get(m); if (!a) out.set(m, a = []); a.push([i, g]); } }); return out; };
  const inst = new Map<number, number[]>(), instAt = new Map<number, [number, number][]>(); slabs.forEach((s, i) => { if (!hot || hot.has(i)) for (const [id, ps] of s.inst) { let a = inst.get(id); if (!a) { inst.set(id, a = [] as number[]); instAt.set(id, []); } instAt.get(id)!.push([i, ps.length / 3]); for (const v of ps) a.push(v); } });
  // буфер потока, где половина клеток уже заменена новыми, целиком держать незачем: нужное переложим, он освободится
  const used = part?.used ?? new Map<ArrayBufferLike, number>(); if (!hot && !part) /* кусок склеивается за несколько кадров — считаем один раз */ for (const s of slabs) for (const l of [s.groups, ...s.twigs, s.deco]) for (const g of l.values()) if (g.v) for (const a of [g.p, g.u, g.c, g.n]) used.set(a.buffer, (used.get(a.buffer) ?? 0) + a.byteLength);
  const thrifty = (b: ArrayBufferLike) => hot || used.get(b)! > b.byteLength * .9;
  const seen = hot ? null : part ? part.seen : seenNow(k, c.x, c.z, keys), list: THREE.Mesh[] = part?.list ?? []; let nth = 0, from = part?.at ?? 0;
  for (let gi = 0; gi < 6; gi++) for (const [mat, all] of join(s => gi === 5 ? s.deco : gi ? s.twigs[gi - 1] : s.groups)) for (const gl of (mat as THREE.Material).transparent ? [all] : !seen ? lots(all) : [...lots(all.filter(([i]) => seen(keys[i]))), ...lots(all.filter(([i]) => !seen(keys[i])), 8192)]) { // спрятанное — отдельно и мельче: видеокарте оно уйдёт, только когда покажется
    if (nth++ < from) continue; if (nth - 1 > from && !hot && (performance.now() > glue || glue < Infinity && budget <= 8 && full())) { half.set(k, { slabs, at: nth - 1, list, seen, used }); return new Set(); }
    const deco = gi === 5, tw = gi && !deco;
    // Вершины клеток уходят видеокарте прямо из посылки потока, без копии: копия была половиной всей склейки, а мусора от неё — десятки МБ в минуту. Копируем, только если от прежней посылки нужна уже малая часть — иначе держалась бы вся;
    // и полупрозрачное: его граням нужен общий порядок (prepSort)
    const n = gl.reduce((a, g) => a + g[1].v, 0), clear = (mat as THREE.Material).transparent, move = clear && gl.length > 1 ? gl : gl.filter(([, g]) => !thrifty(g.p.buffer)); let bits: Bits[] | null = null;
    if (move.length) { const n = move.reduce((a, g) => a + g[1].v, 0), P = new Uint16Array(n * 4), U = new Uint16Array(n * 2), Cc = new Uint8Array(n * 4), N = new Int8Array(n * 4); if (clear) bits = [[P, U, Cc, N]];
      let o = 0; for (const [, g] of move) { const e = o + g.v; P.set(g.p, o * 4); U.set(g.u, o * 2); Cc.set(g.c, o * 4); N.set(g.n, o * 4);
      /* клетка дальше живёт в этой же копии: иначе вершины лежат в памяти дважды, а от прежнего буфера потока держится всё, даже если нужна из него одна клетка */ g.p = P.subarray(o * 4, e * 4); g.u = U.subarray(o * 2, e * 2); g.c = Cc.subarray(o * 4, e * 4); g.n = N.subarray(o * 4, e * 4); o = e; } }
    const geo = new THREE.BufferGeometry(); // пустая: нужна three.js. Вершины — в userData.bits; в видеокарту их кладёт lay (ground.ts), порядок граней — order()
    const m = new THREE.Mesh(geo, tw ? mat.userData.twig() : mat); m.position.set(c.x * CH, 0, c.z * CH); m.userData.bits = bits ?? gl.map(([, g]): Bits => [g.p, g.u, g.c, g.n]); m.userData.part = partOf(gl.flatMap(([i, g]) => (deco ? [...g.d!].map((k, d): [number, number, number, number] => [i, k, 6, 15 - d]) : LINE.map((d): [number, number, number, number] => [i, g.d![d], d, 0])).filter(e => e[1]))); m.userData.deco = deco; const live = mat.userData.live as Map<number, THREE.Texture>; if (live?.size) for (const [i, g] of gl) { let was = -1; for (let q = 3; q < g.v * 4; q += 16) { const l = g.p[q] & 4095; if (l === was) continue; was = l; const t = live.get(l); if (t) { const a: Map<number, Set<THREE.Texture>> = m.userData.part.a ??= new Map(); let s = a.get(i); if (!s) a.set(i, s = new Set()); s.add(t); } } } raw(m);
    if (tw) { m.userData.twig = [c.x * CH + (gi - 1 & 1) * 32, c.z * CH + (gi - 1 >> 1) * 32]; m.visible = m.userData.on = boxDist(m.userData.twig[0], m.userData.twig[1], 32) < twigFar(gfx.leaves === 'own'); } // угол четверти. Видна сразу: сломал блок — rebuild() идёт посреди кадра (input.ts), после lod(), и крона на кадр пропадала (заметил пользователь 2026-12-26)
    if ((mat as THREE.Material).transparent) prepSort(m, n, c.x * CH, c.z * CH); // вода, цветное стекло — грани по удалённости (sortTranslucent)
    m.castShadow = casts(m); m.userData.home = [c.x, c.z]; if ((mat as THREE.Material).transparent || seen && seen(keys[gl[0][0]])) lay(m, c.x, c.z); list.push(m); // прочее — когда станет видно (cull.ts, shows)
  }
  // Склеен заново: прежняя картинка — на экране, пока видимое из новой уходит видеокарте порциями. Раньше прежнюю убирали сразу, и весь кусок уходил в одном кадре — до 5 МБ (замер 2026-12-29)
  if (had && !hot && glue < Infinity && budget <= 8) { const see = seenNow(k, c.x, c.z, keys); for (const m of list) { if (m.userData.slot || see && !(m.userData.part.s as Uint16Array).some(i => see(keys[i]))) continue; if (full()) { half.set(k, { slabs, at: nth, list, seen, used }); return new Set(); } lay(m, c.x, c.z); } }
  half.delete(k); if (world.endless && !had) appear(c.x, c.z); if (!hot) drop(k, false);
  for (const [id, ps] of inst) for (const part of (id < BARE ? tab.T[id] : mc.READY.get(bareStates[id - BARE]))?.parts || []) {
    const m = new THREE.InstancedMesh(part.geo, part.mat, ps.length / 3); m.name = id < BARE ? Nm[id] : 'сундуки'; // имя — для замеров: у кого сколько команд
    m.renderOrder = (part.mat as THREE.Material).alphaTest > 0 ? 1 : 0;
    for (let j = 0; j < ps.length; j += 3) m.setMatrixAt(j / 3, M4.makeTranslation(ps[j], ps[j + 1], ps[j + 2]));
    const kd = (part.mat as any).userData?.kind as Tint | null, mcl = (part.mat as any).color as THREE.Color;
    if (kd) for (let j = 0; j < ps.length; j += 3) { const bc = biomeRGB(kd, ps[j], ps[j + 1], ps[j + 2]); m.setColorAt(j / 3, tcol.setRGB(bc[0] / (mcl.r || 1), bc[1] / (mcl.g || 1), bc[2] / (mcl.b || 1))); } // трава и папоротник — множитель к цвету материала
    m.userData.part = partOf(instAt.get(id)!); m.userData.ps = ps;
    m.computeBoundingSphere(); raw(m); m.castShadow = casts(m); m.receiveShadow = true;
    m.userData.still = true; standOf(k).add(m); list.push(m);
  }
  if (hot) { const old = new Set(pals.flatMap(o => o.list)), free = (m: THREE.Mesh) => { if ((m as any).isInstancedMesh) { m.removeFromParent(); (m as unknown as THREE.InstancedMesh).dispose(); } else lift(m); };
    const rest = had!.filter(m => { const keep = !old.has(m) && fade(m, fit!); if (!keep) free(m); return keep; }); keepMeshes(k, rest.concat(list)); was!.over = [...was!.over.filter(o => !pals.includes(o)), { cells: hot, list }]; for (const o of was!.over) if (o.list !== list) for (const i of fit!) o.cells.delete(i); was!.over = was!.over.filter(o => o.cells.size); was!.at = performance.now(); patched1(k, list); mergeLater(); return rest1 ? new Set() : undefined; }
  if (rest1) made.delete(k); /* склеен целиком — остальные клетки уже в нём */ keepMeshes(k, list); joined.set(k, { keys, over: [], at: 0 }); built1(k, c.x, c.z, keys, !!had);
}
/** из каких клеток склеен кусок; заплатки поверх: какие клетки в каждой и её сетки; когда правили */
const joined = new Map<number, { keys: number[], over: { cells: Set<number>, list: THREE.Mesh[] }[], at: number, /** в памяти клетки уже новее, чем в сетках: склеить целиком (правка рукой всё же ляжет заплаткой) */ redo?: boolean }>(); let mergeT: ReturnType<typeof setTimeout> | undefined;
/** заплаток на кусок, не больше */ const OVER = 28, inst1 = (m: THREE.Mesh) => !!(m as any).isInstancedMesh;
/** правки в куске утихли — заплатки вклеить, если их много или в них копии моделей (каждая сетка копий — команда видеокарте): склеить — значит отправить кусок заново. По одному куску за раз */
function mergeLater() { mergeT ??= setTimeout(() => { mergeT = undefined; const now = performance.now(); let wait = false; for (const [k, j] of joined) if (j.over.length > OVER / 2 && (j.over.length >= OVER || !undone()) /* земля ещё приходит — подождёт: отправить кусок заново дороже, чем рисовать с заплатками */ || j.over.filter(o => o.list.some(inst1)).length > 1) { wait = true; if (now - j.at > 3000 && !pending.has(k)) { addPending(k, new Set()); dirty(); break; } } if (wait) mergeLater(); }, 2000); }
// мелочь (трава, цветы, факелы) в дальних кусках не рисуется: издалека её не видно, а это тысячи вырезанных картинок
// ─── ПОЛУПРОЗРАЧНОЕ ПО УДАЛЁННОСТИ (как в игре) ──────────────────────────
// Вода и цветное стекло рисуются без записи глубины: грань, нарисованная позже, ложится поверх. Без сортировки дальняя грань
// (растёкшаяся вода внизу) могла лечь поверх ближней (стенки столба) — сквозь воду чётко видно, как она растекается.
// Как в игре (VertexSorting.byDistance, LevelRenderer.scheduleTranslucentSectionResort): грани клетки 16×16×8 — от дальних к ближним по центру грани, а сами клетки — от дальних к ближним (cull.ts, compose).
// Раньше сортировался весь кусок 64×64 и на каждый блок пути уходил видеокарте заново: над замёрзшим океаном 640 КБ на блок (заметил пользователь 2026-12-28: у воды и льда FPS меньше, чем в лесу)
/** клетка с полупрозрачным: где она (в клетках мира), её записи в part (j0…j1) и грани (q, n); flat — всё в одной горизонтальной плоскости: закрывать друг друга нечему, порядок не важен.
 *  at — где стояла камера при сортировке (блок; null — ещё не сортировали), bits — какие грани были видны, seen — сколько их, time — когда */
export type Sea = { s: number, x: number, y: number, z: number, j0: number, j1: number, q: number, n: number, flat: boolean, by: boolean, at: number[] | null, bits: number, seen: number, time: number };
function prepSort(m: THREE.Mesh, n: number, X: number, Z: number) {
  const [p, , t, h] = (m.userData.bits as Bits[])[0], q = n / 4, c = new Float32Array(q * 3), o = [0, 0, 0], by = new Int8Array(q); let any = false;
  for (let i = 0; i < q; i++) { const s = t[i * 16 + 3]; o[0] = X + (s & 3) * 16 - U0; o[1] = h[i * 16 + 3] * SLAB - U0; o[2] = Z + (s >> 2 & 3) * 16 - U0; for (let k = 0; k < 3; k++) c[i * 3 + k] = o[k] + (p[i * 16 + k] + p[i * 16 + 4 + k] + p[i * 16 + 8 + k] + p[i * 16 + 12 + k]) / 4 / U1;
    if (s & 32) { const k = h[i * 16] ? 0 : h[i * 16 + 1] ? 1 : 2; by[i] = h[i * 16 + k] > 0 ? k + 1 : -k - 1; any = true; } }
  const part = m.userData.part, sea: Sea[] = m.userData.sea = []; for (let j = 0; j < part.s.length;) { const j0 = j, s = part.s[j]; while (j < part.s.length && part.s[j] === s) j++; const f = part.q[j0], n = part.q[j] - f, w = t[f * 16 + 3]; let flat = true, ice = false;
    for (let i = f; i < f + n; i++) { if (by[i]) ice = true; if (by[i] || h[i * 16] || h[i * 16 + 2] || c[i * 3 + 1] !== c[f * 3 + 1]) flat = false; }
    // верх льда и поверхность воды в проруби (на 1/9 блока ниже): сверху они ближе всего прочего в клетке, а по серединам склеенных прямоугольников вода и стенки проруби ложились поверх льда (заметил пользователь 2026-12-28)
    if (!flat) { let top = -Infinity; const y0 = h[f * 16 + 3] * SLAB - U0; for (let i = f * 4; i < (f + n) * 4; i++) top = Math.max(top, y0 + p[i * 4 + 1] / U1); for (let i = f; i < f + n; i++) if (!by[i] && h[i * 16 + 1] > 0 && c[i * 3 + 1] > top - .15) { by[i] = c[i * 3 + 1] > top - .01 ? 4 : 5; any = true; } }
    sea.push({ s, x: X / 16 + (w & 3), y: h[f * 16 + 3], z: Z / 16 + (w >> 2 & 3), j0, j1: j, q: f, n, flat, by: ice, at: null, bits: 0, seen: 0, time: 0 }); }
  m.userData.tc = c; m.userData.by = any ? by : null; // by — вода вплотную ко льду: куда смотрит грань (±1…3); 4 — самый верх клетки, 5 — чуть ниже него
}
let ranks = new Float64Array(0); const FARQ = 2 ** 27, SLOTQ = 2 ** 20, STEP = FARQ * SLOTQ;
/** порядок граней клетки — на её место в списке номеров участка */
function sortCell(m: THREE.Mesh, e: Sea, P: THREE.Vector3) {
  const at = [P.x, P.y, P.z], c = m.userData.tc as Float32Array, by = m.userData.by as Int8Array | null, part = m.userData.part, s = m.userData.slot as Slot; let q = 0; if (ranks.length < e.n) ranks = new Float64Array(e.n * 2);
  // вода, что касается льда: смотрим со стороны льда — она под ним, раньше всех; со своей — поверх всех. Склеенные прямоугольники разной длины, и по серединам вода выходила ближе льда
  const turn = (i: number) => { const d = by ? by[i] : 0; if (!d) return STEP; if (d > 3) return at[1] > c[i * 3 + 1] ? STEP * (d === 4 ? 4 : 3) : STEP; const k = Math.abs(d) - 1; return (at[k] - c[i * 3 + k]) * d > 0 ? 0 : STEP * 2; };
  // одно число на грань: дальность (1/256 блока², от дальних) и место в буфере — и сортировка чисел без своей функции сравнения: в разы быстрее. Невидимые не рисуем и не сортируем
  for (let j = e.j0; j < e.j1; j++) if (part.d[j] && (!part.on || part.on[e.s] & part.d[j])) for (let i = part.q[j], z = part.q[j + 1]; i < z; i++) { const x = c[i * 3] - P.x, y = c[i * 3 + 1] - P.y, z = c[i * 3 + 2] - P.z; ranks[q++] = (FARQ - Math.min(FARQ, Math.round((x * x + y * y + z * z) * 256))) * SLOTQ + s.q + i + turn(i); }
  const o = ranks.subarray(0, q).sort(), a = room(q * 6); for (let j = 0; j < q; j++) { const v = o[j] % SLOTQ * 4, t = j * 6; a[t] = v; a[t + 1] = v + 3; a[t + 2] = v + 2; a[t + 3] = v; a[t + 4] = v + 2; a[t + 5] = v + 1; }
  if (q) s.r.index(s.q, e.q * 6, a.subarray(0, q * 6)); m.geometry.drawRange.count += (q - e.seen) * 6; e.seen = q;
}
let sortBlock = '';
export function sortTranslucent() {
  const P = cam.position, B = [Math.floor(P.x + .5), Math.floor(P.y + .5), Math.floor(P.z + .5)], b = B.join(), moved = b !== sortBlock, cx = B[0] >> 4, cy = Math.floor(B[1] / SLAB), cz = B[2] >> 4; sortBlock = b;
  // новые, ближние и те, где видно стало другое, — сразу; остальные — кто дольше ждал, пока есть время
  const t0 = performance.now(), wait: [THREE.Mesh, Sea][] = [], sort = (m: THREE.Mesh, e: Sea, bits: number) => { sortCell(m, e, P); e.at = B; e.bits = bits; e.time = t0; };
  for (const l of seas.values()) for (const m of l) { if (m.userData.raw || !moved && m.userData.sorted) continue; const on = m.userData.part.on as Uint8Array | null; m.userData.sorted = true;
    for (const e of m.userData.sea as Sea[]) { const bits = on ? on[e.s] : 127; if (!e.at || bits !== e.bits) { sort(m, e, bits); continue; } if (e.flat) continue; const dx = cx - e.x, dy = cy - e.y, dz = cz - e.z, near = Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(dz) < 2;
      if (near) { if (e.at[0] !== B[0] || e.at[1] !== B[1] || e.at[2] !== B[2]) sort(m, e, bits); } else if (turned(e, dx, dy, dz, B)) wait.push([m, e]); } }
  if (wait.length) { wait.sort((a, b) => a[1].time - b[1].time); for (let i = 0; i < wait.length; i++) { const [m, e] = wait[i]; if (i >= 16 && performance.now() - t0 > 1.5) m.userData.sorted = false; /* в следующем кадре */ else sort(m, e, e.bits); } }
  compose(); // порядок воды готов — собрать, что рисовать
}
/** дальнюю клетку пора пересортировать (TranslucencyPointOfView): камера теперь с другой её стороны; а пока камера вровень с ней — на каждом блоке, если вода касается льда, иначе когда сместились на восьмую часть расстояния */
function turned(e: Sea, dx: number, dy: number, dz: number, B: number[]) {
  const [x, y, z] = e.at!, side = Math.sign; if (side((x >> 4) - e.x) !== side(dx) || side(Math.floor(y / SLAB) - e.y) !== side(dy) || side((z >> 4) - e.z) !== side(dz)) return true;
  if (dx && dy && dz) return false; const way = Math.max(Math.abs(B[0] - x), Math.abs(B[1] - y), Math.abs(B[2] - z)); return way > 0 && (e.by || way >= Math.max(Math.abs(dx) * 2, Math.abs(dz) * 2, Math.abs(dy)));
}
/** убрать картинку куска; gone — насовсем (не замена на новую) */
export function drop(k: number, gone = true) { unhalf(k); if (gone) jobs.cancel(k); for (const m of chunkMeshes.get(k) || []) if ((m as any).isInstancedMesh) { m.removeFromParent(); (m as THREE.InstancedMesh).dispose(); } else lift(m); chunkMeshes.delete(k); lands.delete(k); pickOut(k, []); joined.delete(k); gone1(k); if (gone) { stands.get(k)?.removeFromParent(); stands.delete(k); } const z = gone && asleep.get(k); if (z) { for (const q of z) slabCache.get(k)?.delete(q); asleep.delete(k); } /* вернёмся — эти клетки собрать заново */ } // модель блока общая — её не трогаем
/** другое измерение: картинку прежнего — вон сразу. Сама она ушла бы, только когда кусок с тем же номером соберут заново, — и обычный мир стоял наполовину из Незера */
export function clearLand() { for (const k of new Set([...chunkMeshes.keys(), ...slabCache.keys(), ...asleep.keys()])) { drop(k); slabCache.delete(k); } pending.clear(); pendingY.clear(); show.clear(); made.clear(); checks.clear(); world.touched.clear(); world.touchedY.clear(); st.allDirty = true; /* и цвета биомов: помнятся по номеру куска */ }
// от камеры до коробки куска (по высоте — от дна до верха мира)
export function chunkDist(k: number) { return boxDist((Math.floor(k / 65536) - 32768) * CH, (k % 65536 - 32768) * CH, CH); }
function boxDist(x0: number, z0: number, s: number) { const p = cam.position; x0 -= .5; z0 -= .5; // блок стоит серединой на целом числе
  return Math.hypot(Math.max(x0 - p.x, 0, p.x - x0 - s), Math.max(world.min - p.y, 0, p.y - maxY), Math.max(z0 - p.z, 0, p.z - z0 - s));
}
export const far = (k: number, pad: number) => dist() > 0 && chunkDist(k) > dist() + pad;
// дальность: подлетел — кусок собирается, улетел — убирается из памяти (с запасом, чтобы не мигал на границе)
export let noDecoTest = false; export const setNoDecoTest = (v: boolean) => { noDecoTest = v; lodKey = ''; }; // замер скорости: без травы и цветов
/** Копии моделей (ступеньки, заборы, сундуки) — группой на кусок. В шахтах и пещерах их больше двух тысяч, почти все не видны, а three.js и мы обходили каждую по несколько раз за кадр: теперь кусок пропускается целиком (cull.ts) */
export const stands = new Map<number, THREE.Group>();
function standOf(k: number) { let g = stands.get(k); if (!g) { stands.set(k, g = new THREE.Group()); g.name = 'куски'; g.userData.still = true; g.matrixAutoUpdate = false; scene.add(g); } return g; }
/** сетки куска без копий моделей — для того, что делается каждый кадр */ export const lands = new Map<number, THREE.Mesh[]>();
/** из них полупрозрачные и с анимированными картинками: каждый кадр обходим только их, а не все сетки мира (на 32 чанках — тысячи) */ const seas = new Map<number, THREE.Mesh[]>(); export const movers = new Map<number, THREE.Mesh[]>();
function pickOut(k: number, l: THREE.Mesh[]) { for (const [to, is] of [[seas, (m: THREE.Mesh) => !!m.userData.tc], [movers, (m: THREE.Mesh) => !!m.userData.part?.a]] as const) { const q = l.filter(is); if (q.length) to.set(k, q); else to.delete(k); } }
function keepMeshes(k: number, l: THREE.Mesh[]) { lodSet.delete(l); chunkMeshes.set(k, l); pickOut(k, l.filter(m => !inst1(m))); lands.set(k, l.filter(m => !inst1(m))); lodKey = ''; }
let lodKey = '', lodN = 0; const lodAt = new THREE.Vector3(Infinity);
/** что решено для сеток куска: 1 — в пределах дальности, 2 — с растениями; −1 — рядом веточки, решать каждый раз */ const lodSet = new WeakMap<THREE.Mesh[], number>();
export function lod() {
  // расстояния за кадр почти не меняются: считаем, когда камера ушла на полблока, сменились сетки или настройка, и раз в восемь кадров — на всякий случай
  const now = [gfx.leaves, gfx.deco, dist(), world.chunks.size].join(); if (now === lodKey && lodAt.distanceToSquared(cam.position) < .25 && ++lodN < 8) return; lodKey = now; lodAt.copy(cam.position); lodN = 0;
  for (const k of world.chunks.keys()) if (!chunkMeshes.has(k) && !pending.has(k) && !jobs.inWork(k) && !far(k, 16) && !bareSky(k)) { pending.add(k); dirty(); }
  for (const [k, l] of chunkMeshes) {
    if (far(k, 64)) { drop(k); continue; }
    const d = chunkDist(k), on = d < (dist() || Infinity), deco = on && !noDecoTest && (gfx.deco === 'all' || d < FAR), sprigs = on && d < twigFar(gfx.leaves === 'own'), was = lodSet.get(l), sign = (on ? 1 : 0) | (deco ? 2 : 0); if (was === sign && !sprigs) continue; lodSet.set(l, sprigs ? -1 : sign); // сетки те же и видно их так же — в полёте почти все, а обходили каждую в каждом кадре
    for (const m of l) { const tw = m.userData.twig;
      // веточки «рядом»: четверть куска ближе TWIG (своя листва — LUSH); к этому расстоянию они уже растаяли (thin.ts), поэтому не мигают
      m.visible = m.userData.on = m.userData.deco ? deco : tw ? on && boxDist(tw[0], tw[1], 32) < twigFar(gfx.leaves === 'own') : on; if (m.userData.none) m.visible = false; }
  }
}
