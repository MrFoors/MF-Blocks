import './settings.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { buildSchem, readNBT, parseAny } from '../engine/nbt.ts';
import * as mc from '../engine/mc.ts';
import { $, t } from '../app/text.ts';
import { store } from '../app/state.ts';
import { cam, controls, ghost, renderer, scene } from '../app/scene.ts';
import { P, world } from '../app/edit.ts';
import { replaceWorld } from '../app/save.ts';
import { frameAll } from '../app/input.ts';
import { esc, menu, toast, ui } from './tools.ts';
import { images, projData, setImages } from '../modes/images.ts';
import { dumpEnts, ents, vmap } from '../app/ents.ts';
import { cells, fromNBT, toNBT } from '../engine/entities.ts';

// ─── ПРОЕКТЫ ─────────────────────────────────────────────────────────────
// список (название, дата, блоки, миниатюра) — в localStorage, сами блоки — в хранилище браузера (Cache API)
export type Proj = { id: string, name: string, t: number, n: number, img: string, cam?: number[] }; // cam — где стояла камера при сохранении: позиция + точка взгляда
export const projList = (): Proj[] => { try { return JSON.parse(store.get('mfb-projects')) || []; } catch { return []; } };
export const projSave = (l: Proj[]) => store.set('mfb-projects', JSON.stringify(l));
export const pkey = (id: string) => 'https://mfb.local/project/' + id;
// проекты и картинки — в своём хранилище браузера, общем для всех версий игры (раньше проекты лежали в кэше версии и «пропадали» при её смене)
export const dataBox = mc.cacheOpen('mfb-data');
export const dPut = async (k: string, v: string) => { const c = await dataBox; return !!c && !!await mc.timed(c.put(k, new Response(v)).then(() => true), 10000); }; // false — не записалось (нет места, зависло…)
export const dGet = async (k: string) => { const c = await dataBox, r = c && await mc.timed(c.match(k)); return r ? r.text() : null; };
export const pPut = async (id: string, s: string) => { if (!await dPut(pkey(id), s)) store.set('mfb-p-' + id, s); };
export const pGet = async (id: string) => (await dGet(pkey(id))) ?? (await mc.cacheGet(pkey(id))) ?? store.get('mfb-p-' + id); // старые — в кэше версии
export let proj: Proj | null = projList().find(p => p.id === store.get('mfb-proj')) || null;
export function setProj(p: Proj | null) { proj = p; store.set('mfb-proj', p?.id || ''); ui(); }
export function thumb() { // снимок всей постройки 160×100, камера потом возвращается
  const cp = cam.position.clone(), tg = controls.target.clone(), gv = ghost.visible;
  frameAll(); ghost.visible = false; renderer.render(scene, cam);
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
  await pPut(p.id, projData());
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
    projSave(projList().filter(x => x.id !== p.id)); store.set('mfb-p-' + p.id, ''); dataBox.then(c => c?.delete(pkey(p.id))); if (proj?.id === p.id) setProj(null);
    return showProjs();
  }
  if ((world.size || images.length) && projData() !== (proj ? await pGet(proj.id) : '[]') && !confirm(t('lose'))) return;
  let data: any = [], imgs = [], es = []; try { const d = JSON.parse(await pGet(p.id) || '[]'); if (Array.isArray(d) || d.pal) data = d; else { data = d.w; imgs = d.img || []; es = d.e || []; } } catch {} // старые проекты — просто список блоков
  setImages(imgs); replaceWorld(data, es);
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
export async function readSchem(f: Blob) { // .schem / .litematic / .nbt / старый .schematic → блоки с центром в (0,0)
  let buf = await f.arrayBuffer(); const u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { W, H, L, blocks, entities } = parseAny(readNBT(buf)) as any;
  const list: [number, number, number, string][] = blocks.map(([x, y, z, s]) => { const { name, props } = mc.parse(s); return [x - (W >> 1), y, z - (L >> 1), mc.str(name, props)]; });
  if (entities?.length) await mc.loadPaintings().catch(() => {});
  const vs = vmap(), ents = (entities || []).map((n: any) => fromNBT(n, vs, [-(W >> 1), 0, -(L >> 1)], mc.fromComp)).filter(Boolean).map((e: any, i: number) => ({ ...e, id: i + 1 })); // рамки, картины
  return { W, H, L, list, ents };
}
$('impB').onclick = () => { menu.hidden = true; $('file').click(); };
$('file').onchange = async e => {
  const f = (e.target as HTMLInputElement).files[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try {
    const { W, H, L, list: blocks, ents } = await readSchem(f);
    replaceWorld(blocks, ents);
    controls.target.set(0, H/3, 0); cam.position.set(W*.9 + 6, H*.9 + 6, L*.9 + 6);
    toast(t('loaded') + blocks.length);
  } catch (err) { console.error(err); toast(t('bad')); }
};
$('expB').onclick = async () => {
  menu.hidden = true; if (!world.size && !ents.size) return;
  if (ents.size) await mc.loadPaintings().catch(() => {});
  const vs = vmap(), es = dumpEnts();
  const nbt = buildSchem([...world].map(([k,s]) => [...P(k), s]), mc.DATA_VERSION, o => es.map(e => toNBT(e, vs, o, mc.compOf)), es.flatMap(e => cells(e, vs))); // + рамки, картины
  const gz = await new Response(new Blob([nbt]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const a = document.createElement('a'); a.href = URL.createObjectURL(gz); a.download = 'mf-build.schem';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(t('saved'));
};
