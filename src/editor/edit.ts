import '../render/scene.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../core/assets/mc.ts';
import { World } from '../core/world/world.ts';
import { st, store } from '../client/state.ts';
import { dirty, pending, queued } from '../render/chunks.ts';
import { ui } from './tools.ts';
import * as THREE from 'three';
import { scene, wake, gfx } from '../render/scene.ts';
import { free, type Move } from '../core/world/gravity.ts';
import { collisionOf } from '../core/world/collision.ts';
import { dumpEnts, setEnt, vmap } from '../render/ents.ts';
import { bes, setBe, type BlockData } from '../core/world/bes.ts';
import type { Ent } from '../core/world/entities.ts';
import { Core, SIDES } from '../server/core.ts';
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
// формы блоков для ядра: пока из моделей, уже собранных клиентом (шаг 3 темы — ядро прочитает их из файлов игры само).
// Целая ли форма (проводит ли сигнал). Нового состояния (провод с другой силой) в моделях ещё может не быть —
// тогда по любому уже готовому состоянию того же блока: форма от силы сигнала не зависит (иначе провод на миг «проводил», как камень)
const shapeByName = new Map<string, boolean>();
const fullShape = (s: string) => {
  const isFull = (bs: number[][]) => bs.some(b => b[0] <= -.4999 && b[1] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[4] >= .4999 && b[5] >= .4999);
  const own: number[][] | null = collisionOf(s) ?? (mc.READY.get(s) as any)?.boxes ?? null; if (own) return isFull(own);
  const n = s.replace(/\[.*$/, ''); if (shapeByName.has(n)) return shapeByName.get(n)!;
  for (const [k, t] of mc.READY as Map<string, any>) if ((k === n || k.startsWith(n + '[')) && t?.boxes) { const f = isFull(t.boxes); shapeByName.set(n, f); return f; }
  return !/^minecraft:(redstone_wire|lever|repeater|comparator|.*_(button|door|trapdoor|fence_gate|torch|pressure_plate))\b/.test(s); // совсем неизвестный — целый, кроме редстоуна и тонкого
};
// формы блоков — как столкновения в игре (забор и стена — 1.5): сквозь ступеньку и плиту вода идёт только через открытую грань
export const core = new Core({ boxes: s => collisionOf(s) ?? (mc.READY.get(s) as any)?.boxes ?? null, full: fullShape, variants: vmap }, e => onEvent(e));
const send = (a: Action) => { syncRules(a); core.handle(a); };
// правила мира — из настроек (вода, огонь, падение); поменялись — ядру
let rulesKey = '';
function syncRules(a?: Action) {
  if (a?.t === 'rules') return;
  const rules = { flow: gfx.flow !== false, fire: gfx.fire !== false, gravity: gfx.grav !== false, redstone: true }, k = JSON.stringify(rules);
  if (k !== rulesKey) { rulesKey = k; core.handle({ t: 'rules', rules }); }
}
setInterval(syncRules, 500); // выключил течение в настройках — ядро узнает и без правки
let flowWait: ((d: [string, number][]) => void)[] = [];
/** течение, которое ещё идёт (для сохранения) */
export const flowDump = () => new Promise<[string, number][]>(r => { flowWait.push(r); send({ t: 'flowDump' }); });
// ответы ядра
function onEvent(e: Event) {
  switch (e.t) {
    case 'cells': // правка задевает клетку, куда что-то летит, — тот сразу на место (в ядре он уже лежит)
      if (!steer && e.cells.some(([k]) => aimed(k))) land();
      for (const [k, v] of e.cells) v ? world.set(k, v) : world.delete(k);
      dirty(); break;
    case 'data': for (const [k, v] of e.changes) { if (k.startsWith('e:')) setEnt(+k.slice(2), v ? JSON.parse(v) : null); else setBe(k.slice(2), v ? JSON.parse(v) : null); } break;
    case 'moves': animate(e.moves); break;
    case 'hist': st.undoN = e.undo; st.redoN = e.redo; break;
    case 'busy': if (e.busy) wake(); break;
    case 'flow': flowWait.splice(0).forEach(f => f(e.dump)); break;
  }
}
/** мир целиком — ядру (открыли проект, шаблон, импорт): копия для картинки уже загружена. Течение — с того же места */
export function loadCore(flow: [string, number][] = []) { send({ t: 'load', world: world.dump(), bes: [...bes], ents: dumpEnts(), flow }); }
/** кусок всего мира Minecraft подгрузился / выгрузился (stream.ts) */
export const chunkCore = (pal: string[], data: any) => send({ t: 'chunk', pal, data });
export const dropCore = (k: number) => send({ t: 'drop', k });

// ─── ПРАВКА И ОТМЕНА (считает ядро) ──────────────────────────────────────
export function apply(ch: Change[]) { if (ch.length) send({ t: 'apply', changes: ch }); }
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
let steer = false; // во время такой правки run() не ставит летящих на место — они летят дальше, к новому месту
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
export function edit(list: any[], raw?: boolean) { // raw — без пересчёта соединений (палочка отладки)
  const busy = flyBusy(); if (busy.size) { list = list.filter(([k, v]) => !v || !busy.has(k)); if (!list.length) return; } // как в игре: в падающий блок не поставить
  const turns = flying.length ? reroute(list = [...list]) : [];
  steer = turns.length > 0; try { send({ t: 'edit', cells: list, raw }); } finally { steer = false; }
  for (const r of turns) { r.f.key = r.key; r.f.to = r.to; world.delete(r.key); } // летят дальше — к новому месту (пока летят, клетка пустая)
  if (turns.length) dirty();
}
if ((import.meta as any).env?.DEV) { const g = globalThis as any; g.mfbEdit = { world, edit, undo, apply, red: core.red, core }; g.mfbSt = st; g.mfbBes = bes; } // для проверки в браузере (только npm run dev)
