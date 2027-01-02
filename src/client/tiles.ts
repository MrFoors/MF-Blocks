// Бесконечный одиночный мир: куски 64×64 создаются, приходят и уходят вокруг игрока. На диске — только изменённое: клетки, что стали другими,
// содержимое сундуков и дела спящих кусков (ядро, Nap); остальное при том же числе мира создастся заново
import * as mc from '../core/assets/mc.ts';
import { chest, contents, lootTable } from '../core/structure/chest.ts';
import { CH, ck, ckXZ } from '../core/world/world.ts';
import { mend } from '../core/world/mend.ts';
import { BLOCKS, parse, str } from '../core/world/blocks.ts';
import { bes } from '../core/world/bes.ts';
import { threads } from '../core/worldgen/pool.ts';
import { giveFile } from './workerFiles.ts';
import { GEN, type Tile } from '../core/worldgen/endless.ts';
import type { Live } from '../server/protocol.ts';
import type { Guest } from '../server/passage.ts';
import { liveToDisk, chunkCore, dropCore, loadCore, world } from '../editor/edit.ts';
import { around, chunkMeshes, clearLand, dirty } from '../render/chunks.ts';
import { closeLines, openLines } from '../render/meshJobs.ts';
import { DIMS } from '../core/worldgen/dims.ts';
import { applyGfx, bench, cam, controls, dist, view, DESK } from '../render/scene.ts';
import { DIM, SOLO, store } from './state.ts';
import { dGet, dKeys, dNone, dOpen, dPut, dataBox, directDisk } from './ui/projects.ts';
import { WKEY, saveWorld } from './save.ts';
import { walker } from './walk.ts';
import { rule } from '../render/gfx.ts';
import { landUrl } from './worlds.ts';
import { FAST, cost as price, first2, near as nearTo } from './ahead.ts';
import type { Rift } from '../core/worldgen/rift.ts';
import { loadChunk, loadFocus, loadTile } from './loading.ts';

type Rec = { p: string[], c: number[], b?: Record<string, any> };
let worker: Worker | null = null, ahead = 1, edits = new Set<number>(), late = new Map<number, string>(), busy = 0, reading = 0, home = [0, 0], /** высота глаз, если игрок здесь уже был */ eyeY = 100, /** где игрок, уже известно: в новом мире место называет поток земли, а до того кусок создавался в начале координат — впустую */ placed = false, /** после ошибки до этого времени новых кусков не просим */ rest = 0, waiting: (() => void) | null = null;
const asked = new Set<number>(), tries = new Map<number, number>(), born = new Map<number, string>(), wrote = new Map<number, string>(); // born — содержимое сундуков, каким его создала генерация; wrote — каким оно на диске
/** замер: сколько создано и за сколько */ export const made = { n: 0, /** прочитано с устройства */ read: 0, ms: 0, put: 0, worst: 0, /** потоков толщи */ lines: 0, /** работа в потоках земли → мс (core/tally.ts) */ by: {} as Record<string, number> };
/** запись мира пропала, правки собраны по списку: у куска из него своей записи может и не быть */ let pieced = false;
const file = (path: string) => mc.gameData(path, '26.3').then(r => path.endsWith('.json') ? r.json() : r.arrayBuffer()); // правила — всегда от этой версии: формула написана под неё
const tileOf = (key: string) => { const i = key.indexOf(','); return ck(+key.slice(0, i) >> 6, +key.slice(key.lastIndexOf(',') + 1) >> 6); };
const near = (k: number, x: number, z: number) => { const [cx, cz] = ckXZ(k); return nearTo(cx, cz, x, z); };
const inside = () => { const m = new Map<number, Record<string, any>>(); for (const [key, v] of bes) { if (key.startsWith('cart:')) continue; const k = tileOf(key); let o = m.get(k); if (!o) m.set(k, o = {}); o[key] = v; } return m; };

/** настройки испытаний из созданного: в кусках, что правились до того, как рассадники ожили, их на диске нет */
const trialsOf = (own: Record<string, any>) => Object.fromEntries(Object.entries(own).filter(([, v]) => v.normal_config || v.config));
/** сменяется, когда уходим в другое измерение: кусок прежнего, что ещё в пути, — мимо */ let era = 0, timer: ReturnType<typeof setInterval> | undefined;
async function arrive(k: number, t: Tile) { const mine = era;
  loadTile(...ckXZ(k) as [number, number], 4);
  t.pal = t.pal.map(s => { if (!s) return s; const q = parse(s); return str(q.name, q.props); }); // куски, созданные до версии 7, лежат на устройстве с неполными свойствами
  const raw = edits.has(k) ? late.get(k) ?? await dGet(WKEY + '/d/' + k) : null; if (edits.has(k) && !raw) if (pieced && await dNone(WKEY + '/d/' + k)) edits.delete(k); else throw Error('world chunk'); // правки были, а записи нет — кусок без них не показываем: сохранение стёрло бы постройку
  const rec: Rec | null = raw ? JSON.parse(raw) : null, own: Record<string, any> = {};
  for (const [key, d] of t.bes) { const b = contents(d, d.LootTable && await lootTable(file, d.LootTable), d.treasure, d.slots); if (b) own[key] = b; }
  const mobs = await Promise.all((t.mobs ?? []).map(async ({ loot, ...m }) => ({ ...m, ...loot && { items: chest(await lootTable(file, loot.table), BigInt(loot.seed)) } })));
  if (mine !== era) return; if (t.area) t.area.seed = SOLO!.seed; const t0 = performance.now(), { pal, data } = rec ? mend(t.pal, t.data, rec.p, rec.c) : t, b = Object.entries(rec?.b ? { ...trialsOf(own), ...rec.b } : own); born.set(k, JSON.stringify(own)); wrote.set(k, JSON.stringify(rec?.b ?? own));
  for (const [key, v] of b) bes.set(key, v); world.putChunk(pal, data, t.area); if (rec) { const m = new Map<number, number>(), ids = rec.p.map(s => world.id(s)); for (let i = 0; i < rec.c.length; i += 2) m.set(rec.c[i], ids[rec.c[i + 1]]); world.edits!.set(k, m); }
  loadTile(...ckXZ(k) as [number, number], 5); chunkCore(pal, data, b, t.flow, t.area, mobs, t.zones); dirty(); const ms = performance.now() - t0; made.put += ms; made.worst = Math.max(made.worst, ms);
}
function leave(k: number) { asked.delete(k); born.delete(k); wrote.delete(k); world.edits!.delete(k); world.dropChunk(k); for (const key of [...bes.keys()]) if (!key.startsWith('cart:') && tileOf(key) === k) bes.delete(key); dropCore(k); dirty(); }
// ─── СОЗДАННОЕ — на устройстве: зашёл снова — земля сразу на месте, а не создаётся заново (просил пользователь 2026-12-25). Правки игрока — отдельно, как и были ───
/** сколько кусков помнить. Было 100 на телефоне: минута полёта — 70 новых, и земля, где уже летал, стиралась и создавалась заново (пользователь, 2026-12-29). Сжатый кусок — около 110 КБ: 1500 — это 160 МБ и 2,5 × 2,5 км */
const KEEP = DESK.matches ? 4000 : 1500, gkey = (k: number) => landUrl(SOLO!.id, SOLO!.gen!, DIM) + k; /** от давних к недавним */ let kept = new Set<number>(), keepT: ReturnType<typeof setTimeout> | undefined;
async function keep(k: number, t: string) { const mine = era;
  if (await dPut(gkey(k), t, true)) { if (mine !== era) return; recall(k); forget(kept.size - KEEP); } else forget(100); /* места на устройстве нет: давняя земля — вон, постройкам оно нужнее */
}
/** кусок понадобился — теперь он самый недавний */
function recall(k: number) { kept.delete(k); kept.add(k); keepT ??= setTimeout(() => { keepT = undefined; store.set('mfb-gen', JSON.stringify([...kept])); }, 500); }
/** n самых давних — вон: создадутся заново */
function forget(n: number) { if (n > 0) void dataBox.then(box => { for (const q of kept) { if (n-- <= 0) break; kept.delete(q); box?.delete(gkey(q)); } }); }
/** кусок: с устройства, а нет — создать */
/** поток разбирает сохранённый текст куска */ const opened = new Map<number, [(t: Tile) => void, (e: Error) => void]>();
async function ask(k: number) { const mine = era;
  if (kept.has(k)) { reading++; try { let t = await dOpen(gkey(k)); if (mine !== era) return; if (t === undefined) { const s = await dGet(gkey(k)); if (mine !== era) return; t = s ? await new Promise<Tile>((ok, no) => { opened.set(k, [ok, no]); worker!.postMessage({ k, s }); }) : null; } if (t) { await arrive(k, t); if (mine !== era) return; recall(k); made.read++; reading--; waiting?.(); pump(); return; } kept.delete(k); } catch (e) { if (mine !== era) return; mc.noteErr(e); world.dropChunk(k); } reading--; }
  busy++; const [x, z] = ckXZ(k); worker!.postMessage({ k, x, z });
}
/** вход в мир: пока девять кусков вокруг игрока не нарисованы, дальних не берём — их распаковка и свет отнимали процессор у ближних: те были готовы на третьей секунде, а рисовались с восьмой */ let ring = true;
/** сколько из девяти кусков вокруг игрока нарисовано */ export const drawn = () => { if (ring) for (const k of world.chunks.keys()) if (chunkMeshes.has(k)) loadTile(...ckXZ(k) as [number, number], 6); return around(home[0], home[1]); };
/** камеру — туда, где стоит игрок: рисуется то, что рядом с ней, а в новом мире она ещё в начале координат */
export const lookHome = () => { cam.position.set(home[0], eyeY, home[1]); controls.target.set(home[0], eyeY - 10, home[1] - 10); };
/** ЗЕМЛЯ ОДНИМ ПОТОКОМ — на телефоне: быстрых ядер там два, и два потока земли отнимали их у картинки. Redmi, по очереди на одном пути: два — 27,2 FPS и 17 % кадров дольше 40 мс, один — 29,7 и 2 % (2026-12-27).
 *  Второй — пока мир открывается и когда земли нет уже в пределах видимости: игрок быстрее, чем она готовится */
let one = false, twoAt = 0; export const pair = { /** сколько мс работали оба */ ms: 0 };
function lanes(at: number[], /** летит быстро — одного потока не хватит заведомо */ fast: boolean) {
  if (DESK.matches || made.lines < 2) return; let d = Infinity; const R = dist() + CH; for (let x = Math.floor((at[0] - R) / CH); x <= Math.floor((at[0] + R) / CH); x++) for (let z = Math.floor((at[1] - R) / CH); z <= Math.floor((at[1] + R) / CH); z++) { const k = ck(x, z); if (!world.chunks.has(k)) d = Math.min(d, near(k, at[0], at[1])); }
  const want = !waiting && !fast && d > (one ? dist() : dist() + CH / 2), t = performance.now(); if (!one && twoAt) pair.ms += t - twoAt; twoAt = t; if (want !== one) worker!.postMessage({ slow: one = want });
}
/** о каких кусках поток уже предупреждён (Endless.soon) */ let hinted = '';
/** сколько кусков сейчас создаётся */ export const making = () => busy;
/** Край: пока игрок у дракона, весь остров загружен и живёт, как бы мала ни была дальность (TicketType.DRAGON): куски −2…1 и по одному вокруг */
const isle = (x: number, z: number, at: number[]) => DIM === 'the_end' && x >= -3 && x < 3 && z >= -3 && z < 3 && Math.hypot(at[0], at[1]) < 200;
/** недостающие куски; какой раньше — ahead.ts */
function pump() {
  if (!worker || !placed || Date.now() < rest) return; const at = walker ? [cam.position.x, cam.position.z] : home, R = dist() + CH * 1.5, L = DIM === 'the_end' ? Math.max(R, 400) : R, look = walker ? [-Math.sin(walker.yaw * Math.PI / 180), Math.cos(walker.yaw * Math.PI / 180)] : [0, 0], v = walker ? [walker.vx * 20, walker.vz * 20] : [0, 0];
  const still = !!walker?.ghost && !rule('spectators_generate_chunks'); /* наблюдателю — только готовая земля (ChunkMap.skipPlayer) */ lanes(at, Math.hypot(v[0], v[1]) >= FAST); const gone = [...world.chunks.keys()].filter(k => near(k, at[0], at[1]) > R + 96 && !isle(...ckXZ(k) as [number, number], at)), have = gone.length ? inside() : null;
  for (const k of gone) { if (world.unsaved.has(k) || JSON.stringify(have!.get(k) ?? {}) !== wrote.get(k)) { jot(k, have!); world.unsaved.delete(k); saveWorld(); } leave(k); } // не записанное ждёт в late, а не держит в памяти весь кусок: запись — раз в 5 минут, за полёт их набрались бы сотни
  if (ring && drawn() === 9) { ring = false; worker.postMessage({ map: false }); /* карта загрузки больше не нужна */ } const hx = Math.floor(home[0] / CH), hz = Math.floor(home[1] / CH);
  while (reading < 8) { const old = busy >= ahead; /* потоки заняты новой землёй — готовую с устройства берём всё равно: раньше она ждала вместе с новой */ let best = -1, cost = Infinity; const later: [number, number][] = [];
    for (let x = Math.floor((at[0] - L) / CH); x <= Math.floor((at[0] + L) / CH); x++) for (let z = Math.floor((at[1] - L) / CH); z <= Math.floor((at[1] + L) / CH); z++) { const k = ck(x, z); if (asked.has(k) || (bench.fed || still) && !kept.has(k) || ring && (Math.abs(x - hx) > 1 || Math.abs(z - hz) > 1)) continue; const d = near(k, at[0], at[1]); if (d > R && !isle(x, z, at)) continue;
      const c = price(x, z, at, look, v); if (old && !kept.has(k)) { later.push([k, c]); continue; } if (c < cost) { cost = c; best = k; } }
    if (best < 0) { const l = first2(later), s = l.join(); if (s && s !== hinted) { hinted = s; worker.postMessage({ soon: l.map(ckXZ) }); } return; } asked.add(best); ask(best); } // с устройства — по 8 разом: потоки генерации не заняты
}
/** всё вокруг игрока на месте — ядро считает только куски с восемью соседями */
const wanted = () => { const R = dist() + CH * 1.5; let n = 0; for (let x = Math.floor((home[0] - R) / CH); x <= Math.floor((home[0] + R) / CH); x++) for (let z = Math.floor((home[1] - R) / CH); z <= Math.floor((home[1] + R) / CH); z++) if (near(ck(x, z), home[0], home[1]) <= R) n++; return n; };
const settled = () => { const cx = Math.floor(home[0] / CH), cz = Math.floor(home[1] / CH); let n = 0; for (let i = 0; i < 9; i++) if (world.chunks.has(ck(cx - 1 + i % 3, cz - 1 + Math.floor(i / 3)))) n++; return n; };

/** сколько кусков вокруг ещё не готово */ export const landLeft = () => Math.max(0, wanted() - world.chunks.size);
/** открыть мир: step — ход работы, от 0 до 1 */
/** у мира есть непринятые гости из портала */ let guests = false;
export async function openEndless(step: (done: number) => void, carry?: Partial<Live>) { const mine = era;
  const raw = await dGet(WKEY + '/s'), saved: { live?: Live, i?: number[], d?: [number, string][] } = JSON.parse(raw || '{}');
  // уже сохранялся, а записи нет. Хранилище молчит — не открываем: новым миром прежний не затираем. Ответило, что её нет (закрыли раньше, чем она легла) — постройки лежат отдельно, по кускам: какие — в списке mfb-edits, а у миров до него собираем по именам записей
  const had = !raw && store.get('mfb-made') && store.get('mfb-edits'); if (had) { if (!await dNone(WKEY + '/s')) throw Error('storage'); saved.i = JSON.parse(had); pieced = true; }
  else if (!raw && store.get('mfb-made')) { const at = WKEY + '/d/', l = await dKeys(WKEY + '/'); if (!l || l.includes(WKEY + '/s')) throw Error('storage'); saved.i = l.filter(u => u.startsWith(at)).map(u => +u.slice(at.length)); } edits = new Set(saved.i ?? []); late = new Map(saved.d ?? []);
  { const l = (JSON.parse(await dGet(WKEY + '/q') || '[]') as Guest[]).filter(g => g.n > (saved.live?.seen ?? 0)); guests = l.length > 0; if (guests) saved.live = { sim: [], ...saved.live, guests: [...saved.live?.guests ?? [], ...l] } as unknown as Live; } // пришли через портал, пока мир был закрыт (server/passage.ts); номера уже принятых — в seen
  try { kept = new Set(JSON.parse(store.get('mfb-gen') || '[]')); } catch { kept = new Set(); } view.cap = DESK.matches ? 160 : 128; applyGfx(); /* дальность стала известна — включить дымку: без неё край мира резкий, а новые куски выскакивали квадратами (заметил пользователь 2026-12-25) */ world.endless = true; world.edits = new Map(); const H = DIMS[DIM]; world.load({ pal: [], c: [], h: [H.min, H.min + H.height - 1] }); world.unsaved.clear(); bes.clear(); loadCore(carry ? { sim: [], ...saved.live, ...carry } as Live : saved.live, [], DIM);
  const n = threads(DESK.matches ? navigator.hardwareConcurrency : Math.min(4, navigator.hardwareConcurrency)); /* на телефоне — не больше двух: быстрых ядер там два, и земля отнимала их у картинки (Helio G99, полёт: четыре потока — 19 и 20 FPS, два — 24 и 29) */ ahead = n > 1 ? 2 : 1; made.lines = n; worker = new Worker(new URL('./tileWorker.ts', import.meta.url), { type: 'module' }); let fail: (e: Error) => void = () => { }; const spot = store.get('mfb-spawn');
  const start = new Promise<void>((ok, no) => { fail = no; waiting = () => { const n = settled(); step(n / 9); if (n === 9) { waiting = null; ok(); } }; }); // девять кусков вокруг игрока; дальние приходят, пока готовятся блоки и иконки, и уже в игре. Раньше ждали всю видимую землю (просил пользователь 2026-12-27: вход долгий)
  worker.onerror = e => fail(Error(e.message || 'worker'));
  worker.onmessage = async ({ data: m }) => { if (mine !== era) return;
    if (giveFile(worker!, m, file)) return; if (m.at) return loadChunk(m.at[0], m.at[1], m.at[2]);
    if ('find' in m) { const f = seeks.shift(); if (m.error) f?.[1](Error(m.error)); else f?.[0](m.find); return; }
    if (m.spawn) { home = m.spawn; placed = true; loadFocus(home[0], home[1]); store.set('mfb-spawn', JSON.stringify(m.spawn)); pump(); return; }
    const was = opened.get(m.k); if (was) { opened.delete(m.k); if (m.error) was[1](Error(m.error)); else was[0](m.t); return; }
    busy--; try { if (m.error) throw Error(m.error); made.n++; made.ms += m.ms; for (const [q, v] of Object.entries(m.cost as Record<string, number>)) made.by[q] = (made.by[q] ?? 0) + v; await arrive(m.k, m.t); if (mine !== era) return; waiting?.(); keep(m.k, m.s); }
    catch (e) { if (mine !== era) return; const n = (tries.get(m.k) ?? 0) + 1; tries.set(m.k, n); mc.noteErr(e); rest = n > 2 && waiting ? Infinity /* мир не открылся — дальше незачем, дверь одна: ↻ */ : Date.now() + 1000 * Math.min(n, 3); if (n > 2 && waiting) fail(e as Error); else setTimeout(() => asked.delete(m.k), 1000 * Math.min(20, 2 ** n)); /* в игре пробуем, пока не выйдет: раньше после трёх неудач (сеть, 429) кусок не создавался до перезагрузки, и в земле оставалась дыра (замер 2026-12-29) */ }
    pump();
  };
  const mesh = openLines(n); worker.postMessage({ seed: SOLO!.seed, gen: SOLO!.gen, opts: SOLO!.opts, threads: n, blocks: BLOCKS, mesh, dim: DIM }, mesh); let p: number[] | null = null; try { p = JSON.parse(store.get('mfb-pos') || 'null'); } catch { }
  if (p) { home = [p[0], p[2]]; eyeY = p[1] + 1.62; cam.position.set(p[0], p[1], p[2]); } if (spot) { if (!p) home = JSON.parse(spot); } else worker.postMessage({ spawn: true }); if (p || spot) { placed = true; loadFocus(home[0], home[1]); pump(); }
  timer = setInterval(pump, 200); await start;
}
/** закрыть мир, чтобы открыть другое измерение: всё уже записано (flushWorld), куски уходят обычным путём — ядро, свет и картинка забывают их сами */
export function closeEndless() {
  era++; clearInterval(timer); worker?.terminate(); worker = null; closeLines(); if (keepT) { clearTimeout(keepT); keepT = undefined; store.set('mfb-gen', JSON.stringify([...kept])); }
  for (const k of [...world.chunks.keys()]) leave(k); clearLand(); for (const m of [asked, tries, born, wrote, opened]) m.clear(); edits = new Set(); late = new Map(); kept = new Set(); busy = reading = rest = twoAt = 0; placed = pieced = one = false; ring = true; waiting = null; hinted = ''; for (const s of seeks.splice(0)) s[1](Error('closed'));
}
if ((import.meta as any).env?.DEV) (globalThis as any).mfbTiles = { genSpeed, made, pair, world, edits: () => edits, asked }; // для замера в браузере (только npm run dev)
/** замер: чанков в секунду при таком числе потоков (первый кусок не в счёт — разгон) */
export async function genSpeed(threads: number) {
  const w = new Worker(new URL('./tileWorker.ts', import.meta.url), { type: 'module' }), N = 6; let left = 0, t0 = 0;
  try { return await new Promise<number>((ok, no) => {
    w.onerror = e => no(Error(e.message || 'worker')); w.onmessage = ({ data: m }) => { if (giveFile(w, m, file)) return; if (m.error) return no(Error(m.error));
      if (!t0) { t0 = performance.now(); left = N; for (let x = 0; x < N; x++) w.postMessage({ k: x, x: x + 9, z: 0 }); } else if (!--left) ok(N * 16 * 1000 / (performance.now() - t0)); };
    w.postMessage({ seed: '20261225', gen: GEN, threads, blocks: BLOCKS }); w.postMessage({ k: 0, x: 0, z: 0 }); }); } finally { w.terminate(); }
}
/** /locate: ищет поток земли — у него и числа мира. ponytail: ответы — по порядку просьб; две сразу — вторая может обогнать, поэтому шлём по одной */ const seeks: [(v: any) => void, (e: Error) => void][] = []; let turn: Promise<unknown> = Promise.resolve();
const inquire = (m: object) => { if (!worker) return Promise.resolve(null); const p = turn.then(() => new Promise<any>((ok, no) => { seeks.push([ok, no]); worker!.postMessage(m); })); turn = p.catch(() => { }); return p; };
export const seek = (q: { kinds?: string[], biome?: string, at: number[] }): Promise<{ kind: string, at: number[] } | null> => inquire({ find: q });
/** в каких из этих построек стоит игрок (StructureManager.getStructureWithPieceAt: в коробке одной из её частей) */ export const within = async (kinds: string[], at: number[]): Promise<string[]> => await inquire({ inside: { kinds, at } }) ?? [];
/** куда ведут врата Края */ export const seekRift = (at: number[]): Promise<Rift | null> => inquire({ rift: at });
/** точка появления: x, z */ export const spawnAt = () => JSON.parse(store.get('mfb-spawn') || '[0,0]') as number[];

/** правки куска — в late */
function jot(k: number, have: ReturnType<typeof inside>) {
  if (!world.chunks.has(k)) return; const m = world.edits!.get(k), p: string[] = [], num = new Map<number, number>(), c: number[] = []; for (const [cell, id] of m ?? []) { let n = num.get(id); if (n === undefined) num.set(id, n = p.push(world.pal[id]) - 1); c.push(cell, n); }
    const b = have.get(k) ?? {}, rec: Rec = { p, c, ...(JSON.stringify(b) !== (born.get(k) ?? '{}') ? { b } : {}) }; const s = JSON.stringify(rec); wrote.set(k, JSON.stringify(b)); late.set(k, s); edits.add(k); // late — пока не записано: кусок мог уйти и вернуться раньше
}
/** что изменилось с прошлого раза: в late — кусками, наружу — хвост записи «/s» (начало её — живое состояние, `{"live":…,`) */
function journal(besDirty: boolean) {
  const now = new Set(world.unsaved); world.unsaved.clear(); const have = inside(); if (besDirty) for (const k of world.chunks.keys()) if (JSON.stringify(have.get(k) ?? {}) !== (born.get(k) ?? '{}')) now.add(k);
  for (const k of now) jot(k, have);
  return JSON.stringify({ i: [...edits], d: [...late] }).slice(1);
}
/** страница вот-вот пропадёт (вопрос «закрыть сайт?» её замораживает): ядро отдаст запись прямо потоку диска, без неё. false — так нельзя */
export function flushFast(besDirty: boolean) { if (!directDisk()) return false; liveToDisk(WKEY + '/s', journal(besDirty)); store.set('mfb-made', '1'); return true; }
/** записать изменённое: живое состояние и правки — одним снимком (журнал), потом каждый кусок отдельно */
export async function flushEndless(/** готовый JSON (liveText) */ live: string, besDirty: boolean) {
  let ok = await dPut(WKEY + '/s', `{"live":${live},` + journal(besDirty)); if (ok) { store.set('mfb-made', '1'); if (guests) { guests = false; (await dataBox)?.delete(WKEY + '/q'); } } // гости теперь в записи мира
  store.set('mfb-edits', JSON.stringify([...edits])); for (const [k, s] of [...late]) if (!await dPut(WKEY + '/d/' + k, s)) ok = false; else if (late.get(k) === s) late.delete(k);
  if (!ok) saveWorld();
}
