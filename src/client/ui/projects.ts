import { keepList } from '../../core/world/leaves.ts';
import './settings.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { buildSchem, readNBT, parseAny } from '../../formats/nbt.ts';
import * as mc from '../../core/assets/mc.ts';
import { $, t } from '../text.ts';
import { store } from '../state.ts';
import { cam, controls, ghost, renderer, scene } from '../../render/scene.ts';
import { P, linkDisk, liveDump, world } from '../../editor/edit.ts';
import { replaceWorld } from '../save.ts';
import { frameAll } from '../input.ts';
import { esc, menu, toast, ui } from '../../editor/tools.ts';
import { images, projData, setImages } from '../../editor/images.ts';
import { dumpEnts, ents, vmap } from '../../render/ents.ts';
import { cells, fromNBT, toNBT } from '../../core/world/entities.ts';
import { cull } from '../../render/cull.ts';
import { sortTranslucent } from '../../render/chunks.ts';

// ─── ПРОЕКТЫ ─────────────────────────────────────────────────────────────
// список (название, дата, блоки, миниатюра) — в localStorage, сами блоки — в хранилище браузера (Cache API)
export type Proj = { id: string, name: string, t: number, n: number, img: string, cam?: number[] }; // cam — где стояла камера при сохранении: позиция + точка взгляда
export const projList = (): Proj[] => { try { return JSON.parse(store.get('mfb-projects')) || []; } catch { return []; } };
export const projSave = (l: Proj[]) => store.set('mfb-projects', JSON.stringify(l));
export const pkey = (id: string) => 'https://mfb.local/project/' + id;
// проекты и картинки — в своём хранилище браузера, общем для всех версий игры (раньше проекты лежали в кэше версии и «пропадали» при её смене)
import { dataBox } from '../worlds.ts';
import { textOf, zipped } from '../zipText.ts';
import type { Tile } from '../../core/worldgen/endless.ts';
export { dataBox };
const putHere = async (k: string, v: string, zip = false) => { const c = await dataBox; return !!c && !!await mc.timed(c.put(k, zip ? await zipped(v) : new Response(v)).then(() => true), 10000); };
/** пишет отдельный поток (storeWorker.ts); страницу сворачивают или закрывают — пишем сами: поток могут остановить раньше. Поток не поднялся — тоже сами */
let writer: Worker | null | undefined, putN = 0; const puts = new Map<number, (ok: any) => void>();
function storing() {
  if (writer !== undefined) return writer; try { writer = new Worker(new URL('../storeWorker.ts', import.meta.url), { type: 'module' }); } catch { return writer = null; }
  writer.onmessage = ({ data: [id, ok] }: MessageEvent<[number, unknown]>) => { puts.get(id)?.(ok); puts.delete(id); };
  writer.onerror = e => { mc.noteErr(e); writer = null; for (const f of puts.values()) f(null); puts.clear(); }; return writer;
}
/** связать ядро с потоком записи напрямую (tiles.ts, flushFast); false — некого */
let linked = false; export function directDisk() { const w = storing(); if (!w || linked) return !!w && linked; const { port1, port2 } = new MessageChannel(); if (!linkDisk(port1)) return false; w.postMessage(port2, [port2]); return linked = true; }
export async function dPut(k: string, v: string, /** сжать */ zip = false) { // false — не записалось (нет места, зависло…)
  const w = document.hidden || !await dataBox ? null : storing(); if (!w) return putHere(k, v, zip);
  const id = ++putN, ok = await mc.timed(new Promise<boolean | null>(r => { puts.set(id, r); w.postMessage([id, k, v, zip]); }).then(q => q ?? putHere(k, v, zip)), 15000); puts.delete(id); return !!ok;
}
/** Ждём до 20 с: хранилище бывает занято (скачались файлы игры, пишется земля). Раньше ждали 3 — и мир не открывался, хотя был цел (пользователь, 2026-12-30), а мобы могли пропасть: нет ответа считалось пустой записью */
export const dGet = async (k: string) => { const c = await dataBox, r = c && await mc.timed(c.match(k), 20000); return r ? textOf(r) : null; };
/** записи точно нет: хранилище ответило, и ответило «нет». Молчит — false */
export const dNone = async (k: string) => { const c = await dataBox; return !!c && await mc.timed(c.match(k).then(r => r ? 1 : 2), 20000) === 2; };
/** имена записей с таким началом; null — хранилище молчит. ДОРОГО: браузер открывает каждую запись всех миров — на Redmi 1–3 мс на штуку (3000 — 9,3 с, 4000 — 4,4 с, замер 2026-12-31), и остальные чтения ждут. Только когда иначе не узнать */
export const dKeys = async (from: string): Promise<string[] | null> => { const c = await dataBox, l = c && await mc.timed(c.keys(), 60000); return l ? l.map(r => r.url).filter(u => u.startsWith(from)) : null; };
/** созданный кусок земли, уже разобранный потоком хранилища; undefined — потока нет, читать самим; null — записи нет */
export async function dOpen(k: string): Promise<Tile | null | undefined> { const w = await dataBox ? storing() : null; if (!w) return undefined; const id = ++putN, t = await mc.timed(new Promise<Tile | null>(r => { puts.set(id, r); w.postMessage({ open: id, key: k }); }), 15000); puts.delete(id); return t; }
export const pPut = async (id: string, s: string) => { if (!await dPut(pkey(id), s)) store.set('mfb-p-' + id, s); };
export const pGet = async (id: string) => (await dGet(pkey(id))) ?? (await mc.cacheGet(pkey(id))) ?? store.get('mfb-p-' + id); // старые — в кэше версии
export let proj: Proj | null = projList().find(p => p.id === store.get('mfb-proj')) || null;
export function setProj(p: Proj | null) { proj = p; store.set('mfb-proj', p?.id || ''); ui(); }
export function thumb() { // снимок всей постройки 160×100, камера потом возвращается
  const cp = cam.position.clone(), tg = controls.target.clone(), gv = ghost.visible;
  frameAll(); ghost.visible = false; cull(true); sortTranslucent(); renderer.render(scene, cam);
  cam.position.copy(cp); controls.target.copy(tg); controls.update(); ghost.visible = gv;
  const c = document.createElement('canvas'); c.width = 160; c.height = 100;
  const s = renderer.domElement, k = Math.min(s.width / 160, s.height / 100);
  c.getContext('2d').drawImage(s, (s.width - 160 * k) / 2, (s.height - 100 * k) / 2, 160 * k, 100 * k, 0, 0, 160, 100);
  return c.toDataURL('image/jpeg', .7);
}
$('saveB').onclick = async () => {
  menu.hidden = true;
  const name = prompt(t('pname'), proj?.name || t('untitled') + ' ' + new Date().toLocaleDateString())?.trim(); if (!name) return;
  const l = projList(), old = proj && proj.name === name ? l.find(p => p.id === proj.id) : null; // другое название — новый проект
  const p: Proj = { id: old?.id || Date.now().toString(36), name, t: Date.now(), n: world.size, img: thumb(), cam: [...cam.position.toArray(), ...controls.target.toArray()].map(v => Math.round(v * 1000) / 1000) };
  const live = await liveDump(), data = projData(); // от одного момента
  await pPut(p.id, data); await dPut(pkey(p.id) + '/s', JSON.stringify(live)); // вагонетки, редстоун в пути — рядом: они всё время меняются, а по projData видно, есть ли несохранённое
  projSave([p, ...l.filter(x => x.id !== p.id)]); setProj(p); toast(t('psaved'));
};
$('projB').onclick = () => { menu.hidden = true; showProjs(); };
$('proj').onclick = async e => {
  const el = e.target as HTMLElement, row = el.closest<HTMLElement>('[data-id]');
  if (el === $('proj') || el.closest('#projX')) { $('proj').hidden = true; return; }
  if (!row) return;
  const p = projList().find(x => x.id === row.dataset.id); if (!p) return;
  if (el.closest('.del')) {
    if (!confirm(t('delq').replace('%', p.name))) return;
    projSave(projList().filter(x => x.id !== p.id)); store.set('mfb-p-' + p.id, ''); dataBox.then(c => { c?.delete(pkey(p.id)); c?.delete(pkey(p.id) + '/s'); }); if (proj?.id === p.id) setProj(null);
    return showProjs();
  }
  if ((world.size || images.length) && projData() !== (proj ? await pGet(proj.id) : '[]') && !confirm(t('lose'))) return;
  let data: any = [], imgs = [], es = [], bs = {}; try { const d = JSON.parse(await pGet(p.id) || '[]'); if (Array.isArray(d) || d.pal) data = d; else { data = d.w; imgs = d.img || []; es = d.e || []; bs = d.b || {}; } } catch {} // старые проекты — просто список блоков
  let live; try { live = JSON.parse(await dGet(pkey(p.id) + '/s') || 'null') ?? undefined; } catch {}
  setImages(imgs); replaceWorld(data, es, bs, live);
  setProj(p); $('proj').hidden = true;
  if (p.cam) { cam.position.fromArray(p.cam); controls.target.fromArray(p.cam, 3); controls.update(); } else frameAll(); // камера — как была при сохранении
};
export function showProjs() {
  const l = projList();
  $('proj').innerHTML = `<div id="projBox"><div class="ph"><b>${esc(t('projs'))}</b><button id="projX">✕</button></div>` +
    (l.length ? l.map(p => `<div class="pr${p.id === proj?.id ? ' on' : ''}" data-id="${p.id}"><img src="${p.img}" alt=""><div><b>${esc(p.name)}</b><small>${p.n} ${t('n')} · ${new Date(p.t).toLocaleString()}</small></div><button class="del" aria-label="delete">🗑</button></div>`).join('')
      : `<p>${esc(t('none'))}</p>`) + '</div>';
  $('proj').hidden = false;
}
/** данные блока из файла (beOf) → данные редактора: у горшка — предмет по имени палитры, у остальных — как есть */
export const beData = (d: any) => d.pot ? { item: mc.fromComp(mc.baseOf(d.pot.id), d.pot.components ?? null), count: d.pot.count } : d;
export async function readSchem(f: Blob) { // .schem / .litematic / .nbt / старый .schematic → блоки с центром в (0,0)
  let buf = await f.arrayBuffer(); const u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { W, H, L, blocks, entities, bio, bes } = parseAny(readNBT(buf)) as any;
  // данные блоков (предметы в сундуках, воронках…; что в горшке) — пятым элементом у своего блока
  const data = new Map<string, any>(); for (const [x, y, z, d] of bes || []) data.set(x + ',' + y + ',' + z, beData(d));
  const list: ([number, number, number, string] | [number, number, number, string, any])[] = blocks.map(([x, y, z, s]) => { const { name, props } = mc.parse(s), d = data.get(x + ',' + y + ',' + z);
    const b: [number, number, number, string] = [x - (W >> 1), y, z - (L >> 1), mc.str(name, props)]; return d ? [...b, d] : b; }); keepList(list);
  if (entities?.length) await mc.loadPaintings().catch(() => {});
  const vs = vmap(), ents = (entities || []).map((n: any) => fromNBT(n, vs, [-(W >> 1), 0, -(L >> 1)], mc.fromComp)).filter(Boolean).map((e: any, i: number) => ({ ...e, id: i + 1 })); // рамки, картины
  const bioList: [number, number, number, string][] = (bio || []).map(([x, y, z, b]: any) => [x - (W >> 1), y, z - (L >> 1), b]); // биомы — тем же сдвигом
  return { W, H, L, list, ents, bio: bioList };
}
// импорт и экспорт — инструменты (client/ui/impexp.ts)
