import './images.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../engine/mc.ts';
import { KINDS, generate, preview } from '../engine/terrain.ts';
import { Runner } from '../ui/runner.ts';
import { type Dump } from '../engine/world.ts';
import { st, store } from '../app/state.ts';
import { $, t } from '../app/text.ts';
import { world } from '../app/edit.ts';
import { queued } from '../app/chunks.ts';
import { replaceWorld } from '../app/save.ts';
import { frameAll } from '../app/input.ts';
import { esc, menu, toast } from '../ui/tools.ts';
import { showSel } from '../ui/selection.ts';
import { dGet, dPut, dataBox, proj, readSchem, setProj, thumb } from '../ui/projects.ts';
import { exitWalk, walker } from './walk.ts';
import { editImg, imgEdit, setImages } from './images.ts';

// ─── ШАБЛОНЫ МИРА ────────────────────────────────────────────────────────
// «Новая постройка» — галерея: встроенные (рельеф из шума, размер 32…256, 🎲 — другой вариант) и свои (из .schem или текущей сцены)
export const SIZES = [32, 64, 128, 256];
export let tplSize = SIZES.includes(+store.get('mfb-tsize')) ? +store.get('mfb-tsize') : 64;
export const tplSeeds = new Map<string, number>(), seedOf = (k: string) => { if (!tplSeeds.has(k)) tplSeeds.set(k, Math.floor(Math.random() * 1e9)); return tplSeeds.get(k); };
export type Tpl = { id: string, name: string, img: string, n: number };
export const tplList = (): Tpl[] => { try { return JSON.parse(store.get('mfb-tpls')) || []; } catch { return []; } };
export const tplSave = (l: Tpl[]) => store.set('mfb-tpls', JSON.stringify(l));
export const tkey = (id: string) => 'https://mfb.local/tpl/' + id;
export const tplEl = $('tpl');
export function showTpl() {
  tplEl.innerHTML = `<div id="tplBox"><div class="ph"><b>${esc(t('tplTitle'))}</b><button data-x aria-label="close">✕</button></div>
    <div class="sizes">${SIZES.map(n => `<button data-size="${n}"${n === tplSize ? ' class="on"' : ''}>${n}×${n}</button>`).join('')}</div>
    ${tplSize === 256 ? `<p class="warn">${esc(t('tplHeavy'))}</p>` : ''}
    <div class="cards">${KINDS.map(k => `<div class="card" data-kind="${k}"><canvas></canvas><b>${esc(t('k_' + k))}</b>${k !== 'empty' ? `<button class="dice" data-reroll="${k}" aria-label="${esc(t('reroll'))}">🎲</button>` : ''}</div>`).join('')}</div>
    <div class="sec">${esc(t('tplMine'))}</div>
    <div class="cards">${tplList().map(p => `<div class="card" data-tpl="${p.id}"><img src="${p.img}" alt=""><b>${esc(p.name)}</b><small>${p.n} ${t('n')}</small><button class="dice" data-tdel="${p.id}" aria-label="delete">🗑</button></div>`).join('')}
      <button class="card add" data-add="schem">＋ .schem / .litematic</button><button class="card add" data-add="scene">＋ ${esc(t('tplFromScene'))}</button></div></div>`;
  tplEl.hidden = false;
  const cards = [...tplEl.querySelectorAll<HTMLElement>('[data-kind]')]; let i = 0;
  const step = () => { const c = cards[i++]; if (!c || tplEl.hidden) return; drawPrev(c); setTimeout(step, 0); }; step(); // превью по одному — окно не подвисает
}
export function drawPrev(card: HTMLElement) { const k = card.dataset.kind as any; card.querySelector('canvas').replaceWith(preview(k, tplSize, seedOf(k), 96)); }
tplEl.onclick = async e => {
  const el = e.target as HTMLElement, c = el.closest<HTMLElement>('[data-size],[data-reroll],[data-tdel],[data-kind],[data-tpl],[data-add],[data-x]');
  if (el === tplEl || c?.hasAttribute('data-x')) { tplEl.hidden = true; return; }
  if (!c) return;
  if (c.dataset.size) { tplSize = +c.dataset.size; store.set('mfb-tsize', String(tplSize)); return showTpl(); }
  if (c.dataset.reroll) { tplSeeds.set(c.dataset.reroll, Math.floor(Math.random() * 1e9)); return drawPrev(c.closest<HTMLElement>('[data-kind]')); }
  if (c.dataset.tdel) { const p = tplList().find(x => x.id === c.dataset.tdel); if (p && confirm(t('tplDelQ').replace('%', p.name))) { tplSave(tplList().filter(x => x.id !== p.id)); dataBox.then(b => b?.delete(tkey(p.id))); showTpl(); } return; }
  if (c.dataset.add === 'schem') return $<HTMLInputElement>('tplFile').click();
  if (c.dataset.add === 'scene') {
    if (!world.size) return; const name = prompt(t('tplName'), proj?.name || t('untitled'))?.trim(); if (!name) return;
    await saveTpl(name, world.dump(), world.size); return showTpl();
  }
  if (world.size && !confirm(t('sure'))) return;
  if (c.dataset.kind) { const k = c.dataset.kind as any, N = tplSize, seed = seedOf(k); return newWorld(() => genAsync(k, N, seed), `${t('k_' + k)} · ${N}×${N}`); }
  if (c.dataset.tpl) { const p = tplList().find(x => x.id === c.dataset.tpl); return newWorld(async () => JSON.parse(await dGet(tkey(p.id)) || '[]'), p.name); }
};
export async function saveTpl(name: string, data: any, n: number) {
  const id = Date.now().toString(36); await dPut(tkey(id), JSON.stringify(data));
  tplSave([{ id, name, img: thumb(), n }, ...tplList()]);
}
$<HTMLInputElement>('tplFile').onchange = async e => {
  const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try {
    const { list } = await readSchem(f), name = prompt(t('tplName'), f.name.replace(/\.(schem|schematic|litematic|nbt)$/i, ''))?.trim() || f.name;
    if (world.size && !confirm(t('sure'))) return;
    newWorld(async () => list, name, () => saveTpl(name, list, list.length)); // показываем — и сразу снимаем миниатюру для галереи
  } catch (err) { console.error(err); toast(t('bad')); }
};
export function genAsync(kind: any, N: number, seed: number): Promise<Dump> { // в отдельном потоке — мини-игра не подвисает
  return new Promise(ok => {
    try {
      const w = new Worker(new URL('../engine/genWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = e => { ok(e.data); w.terminate(); }; w.onerror = () => { ok(generate(kind, N, seed).dump()); w.terminate(); };
      w.postMessage({ kind, N, seed });
    } catch { ok(generate(kind, N, seed).dump()); }
  });
}
export const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
export async function worldReady() { // все модели загружены и сцена перестроена
  for (;;) { await new Promise(r => setTimeout(r, 120)); if (!queued && world.states().every(s => mc.READY.has(s))) break; }
  await nextFrame();
}
// экран загрузки с мини-игрой: мир готов — сверху уведомление; если не играл или проиграл — сразу в мир
export const runner = new Runner($<HTMLCanvasElement>('runner'));
export let genFinish: (() => void) | null = null;
$('genGo').onclick = () => genFinish?.();
export async function newWorld(get: () => Promise<any>, label: string, after?: () => any) {
  tplEl.hidden = true; menu.hidden = true; if (walker) exitWalk(); if (imgEdit) editImg(null);
  const gen = $('gen'), stage = (k: string) => $('genStage').textContent = t(k);
  $('genTitle').textContent = label; $('genReady').hidden = true; gen.hidden = false; stage('genTerrain');
  let ready = false;
  genFinish = () => { genFinish = null; runner.stop(); runner.onDeath = null; gen.hidden = true; };
  runner.onDeath = () => { if (ready) setTimeout(() => genFinish?.(), 700); };
  runner.start();
  const blocks = await get();
  stage('genPlace'); await nextFrame();
  replaceWorld(blocks);
  setProj(null); setImages([]); st.sel = null; showSel();
  stage('genTex'); await worldReady(); frameAll(); await nextFrame();
  await after?.();
  ready = true; stage('genReady');
  if (!runner.played || runner.dead) return genFinish?.();
  $('genReady').hidden = false;
}
