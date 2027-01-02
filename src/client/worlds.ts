// Список одиночных миров: создать, удалить, открыть. Без отрисовки и ядра — этим пользуется и главное меню
import { timed } from '../core/assets/mc.ts';
import { openBox } from './box.ts';
import { END_GEN, GEN, HELL_GEN } from '../core/worldgen/gen.ts';
import { parseSeed } from '../core/worldgen/seed.ts';
import { DIMENSIONS, dimKey, soloKey, soloKeys, soloList, soloSave, type Dim, type SoloWorld } from './state.ts';

/** хранилище миров, построек и картинок — общее для всех версий игры. Ждём дольше, чем файлы игры: их можно взять из сети, а мир — только здесь */
export const dataBox = timed(openBox(), 20000);
/** где лежит мир с таким номером (у редактора свой адрес — старый) */
export const soloUrl = (id: string) => 'https://mfb.local/single/' + id;
/** записи измерения: у обычного мира — прямо у мира, как раньше */ export const dimUrl = (id: string, d: Dim) => soloUrl(id) + (d === 'overworld' ? '' : '/' + d);
/** созданная земля измерения */ export const landUrl = (id: string, gen: number, d: Dim) => dimUrl(id, d) + '/g' + gen + (d === 'overworld' ? '' : d === 'the_end' ? 'e' + END_GEN : 'n' + HELL_GEN) + '/';
/** новый мир — первым в списке; без краёв (решил пользователь 2026-12-25). Земля создастся, когда его откроют */
export function makeWorld(name: string, seed: string, how: Pick<SoloWorld, 'mode' | 'diff' | 'hard' | 'cmds' | 'rules' | 'opts'>): SoloWorld {
  const w: SoloWorld = { id: Date.now().toString(36), name, seed: parseSeed(seed) ?? String(crypto.getRandomValues(new BigInt64Array(1))[0]), size: 0, t: Date.now(), gen: GEN, ...how }; localStorage.setItem(soloKey('mfb-recipes', w.id), '{}'); /* рецепты открываются по мере находок; у прежних миров записи нет — там известны все */ soloSave([w, ...soloList()]); return w;
}
export const renameWorld = (id: string, name: string) => soloSave(soloList().map(w => w.id === id ? { ...w, name } : w));
export async function dropWorld(w: SoloWorld) {
  soloSave(soloList().filter(x => x.id !== w.id)); let own: string[] | null = null;
  // какие у мира записи, известно и так; перебор всего хранилища на телефоне — секунды, и соседний мир в это время не открыть (projects.ts, dKeys)
  try { const list = (k: string) => JSON.parse(localStorage.getItem(soloKey(k, w.id)) || 'null') as number[] | null, d = list('mfb-edits'); if (w.gen && d) own = DIMENSIONS.flatMap(q => { const at = dimUrl(w.id, q); return [...['/s', '/e', '/b', '/i', '/v', '/q'].map(q => at + q), ...(list(dimKey('mfb-edits', q)) ?? []).map(k => at + '/d/' + k), ...(list(dimKey('mfb-gen', q)) ?? []).map(k => landUrl(w.id, w.gen!, q) + k)]; }); for (const k of soloKeys(w.id)) localStorage.removeItem(k); } catch { }
  if (own) { const box = await dataBox; for (const u of own) await box?.delete(u); return; }
  // мир прежней версии, без списка правок: по именам; заодно записи миров, которых в списке уже нет — прошлое удаление могли прервать
  const box = await dataBox, all = soloUrl(''), left = new Set(soloList().map(x => x.id)); for (const u of await box?.keys() ?? []) if (u.startsWith(all) && !left.has(u.slice(all.length).split('/')[0])) await box!.delete(u);
}
/** уже уходим на другой адрес: кнопка «Назад» и касания ничего не делают */
export const going = { on: false };
/** главное меню ('') , редактор ('?edit'), мир ('?world=…'). Не переходом, а перезагрузкой на новом адресе: страницу, с которой перешли, Chrome целиком держит в памяти на случай «Назад» (bfcache) — вместе с потоками, видеопамятью и миром.
 *  Каждый заход в мир прибавлял по игре: на компьютере после пяти переходов вкладка падала (замер 2026-12-27). Заодно «сторожа» прежнего места (ui/back.ts) уходят из истории. Записать мир — дело того, кто зовёт */
export async function goTo(query: string) { if (await moveTo(query)) location.reload(); }
/** только сменить адрес: записи истории прежнего места снимаются */
export async function moveTo(query: string) {
  if (going.on) return false; going.on = true; const n = history.state?.mfb;
  if (n) await new Promise<void>(ok => { addEventListener('popstate', e => { e.stopImmediatePropagation(); ok(); }, { capture: true, once: true }); history.go(-n); setTimeout(ok, 1000); });
  history.replaceState(null, '', location.pathname + query); return true;
}
