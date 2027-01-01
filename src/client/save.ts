import '../render/chunks.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../core/assets/mc.ts';
import { World, type Dump } from '../core/world/world.ts';
import { DIM, SOLO, setDim, st, store, type Dim } from './state.ts';
import { closeEndless, flushEndless, flushFast, openEndless } from './tiles.ts';
import { liveDump, liveText, loadCore, simHooks, world } from '../editor/edit.ts';
import type { Live } from '../server/protocol.ts';
import { dirty } from '../render/chunks.ts';
import { dGet, dPut, dataBox } from './ui/projects.ts';
import { dimUrl } from './worlds.ts';
import { cam, controls } from '../render/scene.ts';
import { dumpEnts, hooks, loadEnts } from '../render/ents.ts';
import { beHooks, dumpBes, loadBes } from '../core/world/bes.ts';
let entsDirty = false; hooks.change = () => { entsDirty = true; saveWorld(); }; // рамки, картины — отдельной записью
let besDirty = false; beHooks.change = () => { besDirty = true; saveWorld(); }; // содержимое горшков — тоже

simHooks.change = () => saveWorld(); // вагонетки, предметы на земле… сдвинулись

// постройка — в большом хранилище браузера, по кускам: правка одного блока переписывает один кусок, а не весь мир
export let wSaveT: ReturnType<typeof setTimeout> | undefined;
export let WKEY = SOLO ? dimUrl(SOLO.id, DIM) : 'https://mfb.local/world';
let since = 0, own = 0, saving: Promise<void> | null = null;
/** через 0,5 с тишины; мир меняется без остановки (часы на редстоуне, вагонетка по кругу) — не реже раза в 3 с.
 *  Одиночный мир меняется всегда (мобы, вода, рост), и так выходила запись почти в мегабайт каждые 3 с. Быстро пишем только то, что сделал игрок; остальное — раз в 5 минут, как в игре (просил пользователь 2026-12-29), на паузе и когда игру свернули */
export function saveWorld() { const now = Date.now(); since ||= now; clearTimeout(wSaveT); wSaveT = setTimeout(flushWorld, Math.max(0, !world.endless || own ? Math.min(500, (own || since) + 3000 - now) : since + 300000 - now)); }
simHooks.own = () => { own ||= Date.now(); saveWorld(); };
// свернул или закрыл приложение — пишем сразу, не дожидаясь паузы (иначе последние блоки могли не сохраниться)
const hide = () => { if (st.paused) return; /* записано при входе в паузу (ui/pause.ts), с тех пор мир стоит */ if (since || world.unsaved.size || entsDirty || besDirty || world.bioDirty) flushWorld(); };
/** закрывают вкладку: браузер спрашивает «закрыть?» (walk.ts), и страница замирает — дописать успеют только потоки. Передумал — обычная запись следом */
export function hurry() { if (!world.endless || !loaded) return hide(); if (!saving && (st.paused || !since && !own)) return; if (flushFast(besDirty)) saveWorld(); else hide(); }
addEventListener('beforeunload', hurry); addEventListener('pagehide', hurry); document.addEventListener('visibilitychange', () => document.hidden && hide());
/** по одной записи за раз: следующая ждёт, пока допишется прошлая */
export async function flushWorld() { clearTimeout(wSaveT); const whole = !!since && !own; since = own = 0; while (saving) await saving; saving = flush().finally(() => { saving = null; }); if (whole) saveSeen.f?.(saving); return saving; }
/** мир пишется сам, раз в 5 минут — показать (ui/overlay.ts) */ export const saveSeen: { f?: (p: Promise<unknown>) => void } = {};
/** одиночный мир не прочитался — ничего не пишем: иначе пустой мир лёг бы поверх настоящего */
let loaded = !SOLO;
async function flush() {
  if (!loaded) return;
  if (entsDirty) { entsDirty = false; if (!await dPut(WKEY + '/e', JSON.stringify(dumpEnts()))) entsDirty = true; }
  if (world.endless) { const b = besDirty; besDirty = false; return flushEndless(await liveText(), b); }
  if (besDirty) { besDirty = false; if (!await dPut(WKEY + '/b', JSON.stringify(dumpBes()))) besDirty = true; }
  if (world.bioDirty) { world.bioDirty = false; if (!await dPut(WKEY + '/v', JSON.stringify({ v: [...world.bio], vd: world.bioDef, z: [...world.zones] }))) world.bioDirty = true; } // биомы — отдельной записью
  // Блоки и тики редстоуна — снимок одного момента: повторитель без своего тика застыл бы навсегда. Поэтому до записи кусков — без await,
  // а сами куски сначала целиком в записи «/s» (как журнал): закрыли посреди записи — при открытии возьмутся оттуда
  const live = await liveDump(), cs = [...world.unsaved]; world.unsaved.clear();
  if (st.stream) for (const c of cs) if (!st.stream.edited.includes(c)) st.stream.edited.push(c); // весь мир: храним только правленые куски
  const idx = st.stream ? { pal: world.pal, c: st.stream.edited, stream: st.stream } : { pal: world.pal, c: [...world.chunks.keys()], ...(world.min || world.max !== 1023 ? { h: [world.min, world.max] } : {}) }, index = JSON.stringify(idx);
  const data = cs.flatMap(c => { const d = world.chunkData(c); return d ? [[c, JSON.stringify(d)] as [number, string]] : []; });
  const busy = live.red.sched.length || live.red.moving.length || live.red.events.length; // ничего не тикает — журнал кусков не нужен (большая вставка не пишется дважды)
  store.set('mfb-flow', ''); // раньше течение хранилось тут
  await dPut(WKEY + '/s', JSON.stringify({ live, ...(busy ? { i: index, c: data } : {}) }));
  for (const [c, s] of data) if (!await dPut(WKEY + '/' + c, s)) world.unsaved.add(c); // не записалось — попробуем в следующий раз
  if (await dPut(WKEY + '/i', index)) { if (SOLO) store.set('mfb-made', '1'); store.set('mfb-world', ''); dataBox.then(b => b?.delete(WKEY)); } // старая запись одним списком больше не нужна
  else store.set('mfb-world', JSON.stringify(world.dump()));
}
// камера: где была при выходе — там и откроется (позиция + точка, вокруг которой крутится)
const camNow = () => JSON.stringify([...cam.position.toArray(), ...controls.target.toArray()].map(v => Math.round(v * 100) / 100));
let camLast = '';
export function saveCam() { if (document.body.classList.contains('walking')) return; const c = camNow(); if (c !== camLast) { camLast = c; store.set('mfb-cam', c); } } // на прогулке камера — у игрока, не сохраняем
export function loadCam() { try { const c = JSON.parse(store.get('mfb-cam')); if (c?.length === 6) { cam.position.fromArray(c); controls.target.fromArray(c, 3); controls.update(); camLast = camNow(); } } catch {} }
addEventListener('pagehide', saveCam); document.addEventListener('visibilitychange', () => document.hidden && saveCam()); setInterval(saveCam, 3000); // телефон может убить вкладку и без событий
type Saved = { live?: Live, i?: string, c?: [number, string][] };
/** мир — ядру; вода, огонь, редстоун, вагонетки — с того же места */
export async function loadWorld(step: (done: number) => void = () => { }, /** часы, погода и бессонница — общие у измерений: из прежнего */ carry?: Partial<Live>) {
  if (SOLO?.gen) { try { loadEnts(JSON.parse(await dGet(WKEY + '/e') || '[]')); } catch { loadEnts([]); } entsDirty = false; await openEndless(step, carry); loaded = true; return; }
  let s: Saved = {}, flow = []; try { s = JSON.parse(await dGet(WKEY + '/s') || '{}'); flow = JSON.parse(store.get('mfb-flow') || '[]'); } catch {}
  await loadWorld0(s); loaded = true; loadCore(s.live, flow);
}
/** уйти в другое измерение: прежний мир уже записан — закрыть его, дальше — loadWorld. Пока новый не открылся, не пишем ничего: пустой мир лёг бы поверх настоящего */
export function leaveDim(to: Dim) { loaded = false; clearTimeout(wSaveT); since = own = 0; closeEndless(); entsDirty = besDirty = false; setDim(to); WKEY = dimUrl(SOLO!.id, to); }
async function loadWorld0(s: Saved) {
  try { loadEnts(JSON.parse(await dGet(WKEY + '/e') || '[]')); } catch { loadEnts([]); }
  try { loadBes(JSON.parse(await dGet(WKEY + '/b') || '{}')); } catch { loadBes({}); }
  const old = store.get('mfb-world') || '', i = s.i ?? await dGet(WKEY + '/i'), late = new Map(s.c); // в localStorage — если хранилища не было (или старая версия)
  if (old) return world.load(toDump(JSON.parse(old)));
  if (i) { const { pal, c, stream, h } = JSON.parse(i); st.stream = stream || null; const cs = await Promise.all(c.map((k: number) => late.get(k) ?? dGet(WKEY + '/' + k))); if (SOLO && cs.some(c => !c)) throw Error('world chunk'); let bv: any = {}; try { bv = JSON.parse(await dGet(WKEY + '/v') || '{}'); } catch {}
    world.load({ pal, c: cs.filter(Boolean).map(s => JSON.parse(s)), v: bv.v, vd: bv.vd, z: bv.z, h }); world.unsaved.clear(); world.bioDirty = false; return; }
  if (SOLO) throw Error('storage'); // прежний мир с краями: записи нет — хранилище не ответило
  world.load(toDump(JSON.parse(await dGet(WKEY) || '[]'))); // мир старой версии — одним списком
}
// старый формат (список [ключ, состояние] или [x,y,z,имя]) → Dump; имена без состояния → состояние по умолчанию
export const norm = (n: string) => !n ? '' : n.includes(':') ? n : mc.BLOCKS[n] ? mc.defaultState(n) : '';
export function toDump(d: any): Dump {
  if (!Array.isArray(d)) return { ...d, pal: d.pal.map(norm) };
  const w = new World(); for (const e of d) if (e.length === 4) w.setId(e[0], e[1], e[2], w.id(norm(e[3]))); else w.set(e[0], norm(e[1]));
  return w.dump();
}
// мир целиком заменяется (новый, проект, импорт) — без отмены: история на миллион блоков не влезла бы в память
export function replaceWorld(d: any, es: any[] = [], bs: any = {}, live?: Live) { st.stream = null; loadEnts(es); entsDirty = true; loadBes(bs); besDirty = true; world.load(toDump(d)); world.bioDirty = true; loadCore(live); saveWorld(); st.allDirty = true; dirty(); } // история — с нуля (ядро)
