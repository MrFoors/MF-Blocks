import '../render/chunks.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../core/assets/mc.ts';
import { World, type Dump } from '../core/world/world.ts';
import { st, store } from './state.ts';
import { flowDump, loadCore, world } from '../editor/edit.ts';
import { dirty } from '../render/chunks.ts';
import { dGet, dPut, dataBox } from './ui/projects.ts';
import { cam, controls } from '../render/scene.ts';
import { dumpEnts, hooks, loadEnts } from '../render/ents.ts';
import { beHooks, dumpBes, loadBes } from '../core/world/bes.ts';
let entsDirty = false; hooks.change = () => { entsDirty = true; saveWorld(); }; // рамки, картины — отдельной записью
let besDirty = false; beHooks.change = () => { besDirty = true; saveWorld(); }; // содержимое горшков — тоже

// постройка — в большом хранилище браузера, по кускам: правка одного блока переписывает один кусок, а не весь мир
export let wSaveT: ReturnType<typeof setTimeout>;
export const WKEY = 'https://mfb.local/world';
export function saveWorld() { clearTimeout(wSaveT); wSaveT = setTimeout(flushWorld, 500); }
// свернул или закрыл приложение — пишем сразу, не дожидаясь паузы (иначе последние блоки могли не сохраниться)
addEventListener('pagehide', () => (world.unsaved.size || entsDirty || besDirty || world.bioDirty) && flushWorld());
document.addEventListener('visibilitychange', () => document.hidden && (world.unsaved.size || entsDirty || besDirty || world.bioDirty) && flushWorld());
export async function flushWorld() {
  clearTimeout(wSaveT);
  if (entsDirty) { entsDirty = false; if (!await dPut(WKEY + '/e', JSON.stringify(dumpEnts()))) entsDirty = true; }
  if (besDirty) { besDirty = false; if (!await dPut(WKEY + '/b', JSON.stringify(dumpBes()))) besDirty = true; }
  if (world.bioDirty) { world.bioDirty = false; if (!await dPut(WKEY + '/v', JSON.stringify({ v: [...world.bio], vd: world.bioDef }))) world.bioDirty = true; } // биомы — отдельной записью
  const fl = await flowDump(); store.set('mfb-flow', fl.length ? JSON.stringify(fl) : ''); // течение, которое ещё идёт
  const cs = [...world.unsaved]; world.unsaved.clear();
  if (st.stream) for (const c of cs) if (!st.stream.edited.includes(c)) st.stream.edited.push(c); // весь мир: храним только правленые куски
  for (const c of cs) { const d = world.chunkData(c); if (d && !await dPut(WKEY + '/' + c, JSON.stringify(d))) world.unsaved.add(c); } // не записалось — попробуем в следующий раз
  const idx = st.stream ? { pal: world.pal, c: st.stream.edited, stream: st.stream } : { pal: world.pal, c: [...world.chunks.keys()] };
  if (await dPut(WKEY + '/i', JSON.stringify(idx))) { store.set('mfb-world', ''); dataBox.then(b => b?.delete(WKEY)); } // старая запись одним списком больше не нужна
  else store.set('mfb-world', JSON.stringify(world.dump()));
}
// камера: где была при выходе — там и откроется (позиция + точка, вокруг которой крутится)
const camNow = () => JSON.stringify([...cam.position.toArray(), ...controls.target.toArray()].map(v => Math.round(v * 100) / 100));
let camLast = '';
export function saveCam() { if (document.body.classList.contains('walking')) return; const c = camNow(); if (c !== camLast) { camLast = c; store.set('mfb-cam', c); } } // на прогулке камера — у игрока, не сохраняем
export function loadCam() { try { const c = JSON.parse(store.get('mfb-cam')); if (c?.length === 6) { cam.position.fromArray(c); controls.target.fromArray(c, 3); controls.update(); camLast = camNow(); } } catch {} }
addEventListener('pagehide', saveCam); document.addEventListener('visibilitychange', () => document.hidden && saveCam()); setInterval(saveCam, 3000); // телефон может убить вкладку и без событий
export async function loadWorld() { await loadWorld0(); let fl = []; try { fl = JSON.parse(store.get('mfb-flow') || '[]'); } catch {} loadCore(fl); } // мир — ядру; течение — с того же места, лава может поджигать
async function loadWorld0() {
  try { loadEnts(JSON.parse(await dGet(WKEY + '/e') || '[]')); } catch { loadEnts([]); }
  try { loadBes(JSON.parse(await dGet(WKEY + '/b') || '{}')); } catch { loadBes({}); }
  const old = store.get('mfb-world') || '', i = await dGet(WKEY + '/i'); // в localStorage — если хранилища не было (или старая версия)
  if (old) return world.load(toDump(JSON.parse(old)));
  if (i) { const { pal, c, stream } = JSON.parse(i); st.stream = stream || null; const cs = await Promise.all(c.map((k: number) => dGet(WKEY + '/' + k))); let bv: any = {}; try { bv = JSON.parse(await dGet(WKEY + '/v') || '{}'); } catch {}
    world.load({ pal, c: cs.filter(Boolean).map(s => JSON.parse(s)), v: bv.v, vd: bv.vd }); world.unsaved.clear(); world.bioDirty = false; return; }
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
export function replaceWorld(d: any, es: any[] = [], bs: any = {}) { st.stream = null; loadEnts(es); entsDirty = true; loadBes(bs); besDirty = true; world.load(toDump(d)); world.bioDirty = true; loadCore(); st.allDirty = true; dirty(); } // история — с нуля (ядро)
