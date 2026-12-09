import '../render/scene.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../core/assets/mc.ts';
import { BIOMES } from '../core/world/biomes.ts';
import { World } from '../core/world/world.ts';
import { st, store } from '../client/state.ts';
import { dirty, pending, queued } from '../render/chunks.ts';
import { toast, ui } from './tools.ts';
import * as THREE from 'three';
import { scene, wake, gfx } from '../render/scene.ts';
import { free, type Move } from '../core/world/gravity.ts';
import { collisionOf } from '../core/world/collision.ts';
import { dumpEnts, setEnt, vmap } from '../render/ents.ts';
import { bes, cellListeners, setBe, type BlockData } from '../core/world/bes.ts';
import type { Ent } from '../core/world/entities.ts';
import { Core, SIDES } from '../server/core.ts';
import { makeEnv } from '../server/env.ts';
import type { Action, Cell, Change, Event } from '../server/protocol.ts';

// ─── КОПИЯ МИРА ДЛЯ КАРТИНКИ ─────────────────────────────────────────────
// Мир, историю и правила игры считает ядро (src/server/core.ts — «встроенный сервер», как в Minecraft). Здесь — его копия для рисования:
// куски 64×64 (world.ts), после правки пересобираются только задетые. Меняют её только ответы ядра (onEvent) и анимация падения
export const world = new World(); // "x,y,z" -> "minecraft:oak_stairs[facing=east,...]"
export const K = (x,y,z) => x+','+y+','+z;
export const P = k => k.split(',').map(Number);
 // rep — режим «Заменить» вместе с другими инструментами


// модели блоков хотбара — заранее (warm запоминает): первая постановка сразу, без ожидания загрузки модели
export function saveBar() { store.set('mfb-hotbar', JSON.stringify(st.hotbar)); st.cur = st.hotbar[st.slot]; for (const n of st.hotbar) { const b = mc.blockOf(n); if (b && !warmed.has(b)) { warmed.add(b); mc.warm(b); } } ui(); }
const warmed = new Set<string>();
export function choose(n) { const i = st.hotbar.indexOf(n); if (i >= 0) st.slot = i; else st.hotbar[st.slot] = n; saveBar(); }


// ─── ЯДРО ────────────────────────────────────────────────────────────────
// Ядро (src/server/core.ts) — в фоновом потоке браузера (server/worker.ts): правки, вода, редстоун, тики не мешают рисовать.
// Нет потоков (или ?core=main в адресе — для проверки) — в этом же потоке. Говорим с ним только сообщениями (protocol.ts)
const inThread = typeof Worker === 'undefined' || /[?&]core=main\b/.test(location.search);
let worker: Worker | null = null;
if (!inThread) try { worker = new Worker(new URL('../server/worker.ts', import.meta.url), { type: 'module' }); worker.onmessage = e => onEvent(e.data); worker.onerror = e => console.error('ядро', e); } catch (e) { console.error(e); worker = null; }
/** ядро в этом же потоке (без фонового — нет потоков или ?core=main) */
export const core: Core | null = worker ? null : new Core(makeEnv(s => mc.READY.get(s), () => mc.READY, vmap), e => onEvent(e));
// данные игры — ядру в фоновом потоке: свойства блоков, размеры картин и форма каждой модели, как только её собрали (до действий)
let sentBlocks: unknown = null, sentVar: unknown = null, sentBio = 0, shapeQ: [string, number[][], boolean][] = [];
if (worker) { mc.readyHook.fn = (st, t) => shapeQ.push([st, t?.boxes || [], !!t?.full]); for (const [k, t] of mc.READY as Map<string, any>) shapeQ.push([k, t?.boxes || [], !!t?.full]); }
function flushAssets() {
  if (!worker) return;
  const a: Extract<Action, { t: 'assets' }> = { t: 'assets' };
  if (mc.BLOCKS !== sentBlocks && Object.keys(mc.BLOCKS).length) { sentBlocks = mc.BLOCKS; a.blocks = mc.BLOCKS; a.palette = mc.PALETTE; a.dataVersion = mc.DATA_VERSION; }
  if (mc.PAINTINGS && mc.PAINTINGS !== sentVar) { sentVar = mc.PAINTINGS; a.variants = mc.PAINTINGS; }
  if (shapeQ.length) { a.shapes = shapeQ; shapeQ = []; }
  if (BIOMES.size !== sentBio) { sentBio = BIOMES.size; a.biomes = [...BIOMES]; } // биомы: холодный ли (лёд, снег)
  if (a.blocks || a.variants || a.shapes || a.biomes) worker.postMessage(a);
}
if (worker) setInterval(flushAssets, 250);
const post = (a: Action) => { flushAssets(); if (worker) worker.postMessage(a); else core!.handle(a); };
const send = (a: Action) => { syncRules(a); post(a); };
// правила мира — из настроек (вода, огонь, падение); поменялись — ядру
let rulesKey = '';
function syncRules(a?: Action) {
  if (a?.t === 'rules') return;
  const rules = { flow: gfx.flow !== false, fire: gfx.fire !== false, gravity: gfx.grav !== false, redstone: true, grow: gfx.grow ?? 3, weather: !!gfx.weather }, k = JSON.stringify(rules);
  if (k !== rulesKey) { rulesKey = k; post({ t: 'rules', rules }); }
}
setInterval(syncRules, 500); // выключил течение в настройках — ядро узнает и без правки
let flowWait: ((d: [string, number][]) => void)[] = [];
/** течение, которое ещё идёт (для сохранения) */
export const flowDump = () => new Promise<[string, number][]>(r => { flowWait.push(r); send({ t: 'flowDump' }); });
// ответы ядра
function onEvent(e: Event) {
  switch (e.t) {
    case 'cells':
      for (const [k, v] of e.cells) {
        const f = flying.find(f => !f.done && f.key === k);
        if (f) { if (v === f.state) continue; put(f); } // туда летит этот же блок — пусть летит (клетка пустая, пока летит); правка задела — сразу на место
        v ? world.set(k, v) : world.delete(k);
      }
      dirty(); for (const f of cellListeners) f(); break;
    case 'data': for (const [k, v] of e.changes) { if (k.startsWith('e:')) setEnt(+k.slice(2), v ? JSON.parse(v) : null); else if (k === 'v:*') world.setBiomeDef(v || 'plains'); else if (k.startsWith('v:')) world.setBiome(k.slice(2), v); else setBe(k.slice(2), v ? JSON.parse(v) : null); } if (world.bioDirty) dirty(); break;
    case 'moves': animate(e.moves); break;
    case 'hist': st.undoN = e.undo; st.redoN = e.redo; break;
    case 'busy': if (e.busy) wake(); break;
    case 'error': console.error('ядро:', e.msg); toast('⚠ ' + e.msg); break;
    case 'ack': editAck = e.id; break;
    case 'flow': flowWait.splice(0).forEach(f => f(e.dump)); break;
  }
}
/** мир целиком — ядру (открыли проект, шаблон, импорт): копия для картинки уже загружена. Течение — с того же места */
export function loadCore(flow: [string, number][] = []) { send({ t: 'load', world: world.dump(), bes: [...bes], ents: dumpEnts(), flow }); }
/** кусок всего мира Minecraft подгрузился / выгрузился (stream.ts) */
export const chunkCore = (pal: string[], data: any, b: [string, BlockData][] = []) => send({ t: 'chunk', pal, data, bes: b });
export const dropCore = (k: number) => send({ t: 'drop', k });

// ─── ПРАВКА И ОТМЕНА (считает ядро) ──────────────────────────────────────
export function apply(ch: Change[]) { if (ch.length) send({ t: 'apply', changes: ch }); }
export const boneMeal = (k: string) => send({ t: 'bonemeal', k }); // костная мука — рост считает ядро
export function undo() { land(); send({ t: 'undo' }); }
export function redo() { land(); send({ t: 'redo' }); }
// сущность: было → стало (null — нет) одним шагом истории
export const entEdit = (id: number, b: Ent | null, a: Ent | null) => apply([['e:' + id, b && JSON.stringify(b), a && JSON.stringify(a)]]);
// данные блока (содержимое горшка): было → стало одним шагом истории
export const beEdit = (k: string, b: BlockData | null, a: BlockData | null) => apply([['b:' + k, b && JSON.stringify(b), a && JSON.stringify(a)]]);
// ─── АНИМАЦИЯ ПАДЕНИЯ ───────────────────────────────────────────────────
// что упало, считает ядро (gravity.ts) и сообщает moves; в мире ядра блок уже лежит
// падение видно: блок летит отдельной моделью с ускорением как в игре (0.04 за тик, сопротивление 0.98),
// в мир встаёт, когда долетел. Пока летит, клетка приземления пустая (в истории он уже лежит)
// Чтобы не мигало при касании: долетевший блок сразу встаёт в мир, а модель остаётся на месте, пока кусок мира не перестроится
// (перестройка — в следующих кадрах), и только потом убирается. Модель чуть меньше блока — не спорит с ним за глубину
type Fly = { key: string, state: string, obj: THREE.Object3D, y: number, to: number, v: number, done?: boolean, wait?: number };
const flying: Fly[] = [];
let fallT = 0; const sent = new WeakSet<THREE.Texture>();
function animate(moves: Move[]) {
  if (!moves.length || moves.length > 400) return; // огромная кисть — без анимации
  for (const m of moves) {
    const tpl = mc.READY.get(m.state) as any; if (!tpl?.parts) continue;
    const obj = new THREE.Group(); for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } obj.add(new THREE.Mesh(p.geo, p.mat)); } // текстура модели в основной сцене ещё не была (куски — из массива текстур): загрузить
    obj.position.set(m.from[0], m.from[1], m.from[2]); obj.scale.setScalar(.998); scene.add(obj);
    const key = K(m.to[0], m.to[1], m.to[2]); world.delete(key);
    flying.push({ key, state: m.state, obj, y: m.from[1], to: m.to[1], v: 0 });
  }
  dirty(); loop();
}
const loop = () => { if (!fallT) { fallT = performance.now(); requestAnimationFrame(step); } };
function step(now: number) {
  const dt = Math.min(5, (now - fallT) / 50); fallT = now; // в тиках
  const built = !queued && !pending.size && !world.touched.size; // куски уже перестроены
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i];
    if (f.done) { if (built && --f.wait! <= 0) { scene.remove(f.obj); flying.splice(i, 1); } continue; } // ждём перестройку
    f.v = (f.v + .04 * dt) * Math.pow(.98, dt); f.y -= f.v * dt;
    if (f.y <= f.to) put(f); else f.obj.position.y = f.y;
  }
  wake(); if (flying.length) requestAnimationFrame(step); else fallT = 0;
}
function put(f: Fly) { f.done = true; f.wait = 2; f.obj.position.y = f.to; if (!world.get(f.key)) world.set(f.key, f.state); dirty(); }
// клетки, куда сейчас ставить нельзя (как в игре — там сущность падающего блока): те, что задевает летящая модель (две по высоте)
function flyBusy() {
  const b = new Set<string>();
  for (const f of flying) if (!f.done) { const [x, , z] = P(f.key); b.add(K(x, Math.floor(f.y), z)); b.add(K(x, Math.ceil(f.y), z)); }
  return b;
}
// правка в полосе, где что-то летит: поставили блок ниже летящего — он ляжет на него; убрали опору — полетит дальше.
// Летящие этой полосы снизу вверх: каждый ложится на первое занятое под ним (с учётом правки и тех, кто ниже). Возвращает
// перенаправления и дописывает в list: старое место — пусто (если правка его не занимает), новое — блок
function reroute(list: any[]) {
  const over = new Map<string, any>(list), out: { f: Fly, key: string, to: number }[] = [], claimed = new Set<string>();
  const occ = (k: string) => claimed.has(k) || (over.has(k) ? !!over.get(k) && !free(over.get(k)) : !free(world.get(k)));
  for (const f of flying.filter(f => !f.done).sort((a, b) => a.y - b.y)) {
    const [x, , z] = P(f.key); let y = Math.floor(f.y - .5);
    while (y >= 0 && !occ(K(x, y, z))) y--;
    const to = y + 1, key = K(x, to, z); claimed.add(key);
    if (key === f.key) continue;
    out.push({ f, key, to });
    if (!over.has(f.key)) { list.push([f.key, null]); over.set(f.key, null); }
    list.push([key, f.state]); over.set(key, f.state);
  }
  return out;
}
const aimed = (k: string) => flying.find(f => !f.done && f.key === k)?.state; // в клетку k летит блок (ещё не долетел)
export function land() { let any = false; for (const f of flying) if (!f.done) { put(f); any = true; } if (any) loop(); } // все — на место (модели уберутся после перестройки)

export { SIDES };
// list: [[key, state|null]] — ядро само соединит заборы и стены, сундуки в пару, уронит песок, проверит опору
// номер правки: ядро отвечает ack с ним, когда посчитало (0 — правки не было)
let editSeq = 0; export let editAck = 0;
export function edit(list: any[], raw?: boolean, quiet?: boolean): number { // raw — без пересчёта соединений (палочка отладки); quiet — вставка постройки без обновлений (как Litematica)
  const busy = flyBusy(); if (busy.size) { list = list.filter(([k, v]) => !v || !busy.has(k)); if (!list.length) return 0; } // как в игре: в падающий блок не поставить
  const turns = flying.length ? reroute(list = [...list]) : [];
  for (const r of turns) { r.f.key = r.key; r.f.to = r.to; world.delete(r.key); } // летят дальше — к новому месту (пока летят, клетка пустая; ответ ядра её не займёт)
  const id = ++editSeq; send({ t: 'edit', cells: list, raw, quiet, id });
  if (turns.length) dirty();
  return id;
}
if ((import.meta as any).env?.DEV) { const g = globalThis as any; g.mfbEdit = { world, edit, undo, apply, red: core?.red, core }; g.mfbSt = st; g.mfbBes = bes; } // для проверки в браузере (только npm run dev)
