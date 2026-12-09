import './images.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../core/assets/mc.ts';
import { KINDS, generate, preview } from './terrain.ts';
import { Runner } from './runner.ts';
import { type Dump } from '../core/world/world.ts';
import { loadArea, openWorld, pathsOf, worldInfo, type Area } from '../formats/anvil.ts';
import { openStream } from './stream.ts';
import { st, store } from '../client/state.ts';
import { $, t } from '../client/text.ts';
import { world } from './edit.ts';
import { queued } from '../render/chunks.ts';
import { replaceWorld } from '../client/save.ts';
import { frameAll } from '../client/input.ts';
import { esc, menu, toast } from './tools.ts';
import { showSel } from './selection.ts';
import { beData, dGet, dPut, dataBox, proj, readSchem, setProj, thumb } from '../client/ui/projects.ts';
import { exitWalk, walker } from '../client/walk.ts';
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
      <button class="card add" data-add="schem">＋ .schem / .litematic</button><button class="card add" data-add="scene">＋ ${esc(t('tplFromScene'))}</button><button class="card add" data-add="map">＋ ${esc(t('tplMap'))} (.zip)</button><button class="card add" data-add="mapdir">＋ ${esc(t('tplMapDir'))}</button></div></div>`;
  tplEl.hidden = false;
  const cards = [...tplEl.querySelectorAll<HTMLElement>('[data-kind]')]; let i = 0;
  const step = () => { const c = cards[i++]; if (!c || tplEl.hidden) return; drawPrev(c); setTimeout(step, 0); }; step(); // превью по одному — окно не подвисает
}
export function drawPrev(card: HTMLElement) { const k = card.dataset.kind as any; card.querySelector('canvas').replaceWith(preview(k, tplSize, seedOf(k), 96)); }
tplEl.onclick = async e => {
  const el = e.target as HTMLElement, c = el.closest<HTMLElement>('[data-size],[data-reroll],[data-tdel],[data-kind],[data-tpl],[data-add],[data-x],[data-msize],[data-mapgo],[data-mapall]');
  if (el === tplEl || c?.hasAttribute('data-x')) { tplEl.hidden = true; return; }
  if (!c) return;
  if (c.dataset.size) { tplSize = +c.dataset.size; store.set('mfb-tsize', String(tplSize)); return showTpl(); }
  if (c.dataset.reroll) { tplSeeds.set(c.dataset.reroll, Math.floor(Math.random() * 1e9)); return drawPrev(c.closest<HTMLElement>('[data-kind]')); }
  if (c.dataset.tdel) { const p = tplList().find(x => x.id === c.dataset.tdel); if (p && confirm(t('tplDelQ').replace('%', p.name))) { tplSave(tplList().filter(x => x.id !== p.id)); dataBox.then(b => b?.delete(tkey(p.id))); showTpl(); } return; }
  if (c.dataset.add === 'schem') return $<HTMLInputElement>('tplFile').click();
  if (c.dataset.add === 'map') return $<HTMLInputElement>('mapFile').click();
  if (c.dataset.add === 'mapdir') return $<HTMLInputElement>('mapDir').click();
  if (c.dataset.msize) { map.size = +c.dataset.msize; return showMap(); }
  if (c.hasAttribute('data-mapgo')) return mapGo();
  if (c.hasAttribute('data-mapall')) { readMapFields(); if (world.size && !st.stream && !confirm(t('sure'))) return; tplEl.hidden = true; menu.hidden = true; return openStream(map.files, map.name, map.y, [map.x, map.sy, map.z]); }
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
      const w = new Worker(new URL('./genWorker.ts', import.meta.url), { type: 'module' });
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
  replaceWorld(blocks, [], blocks?.bes ? Object.fromEntries(blocks.bes) : {}); // мир Minecraft — с предметами в контейнерах, книгами…
  setProj(null); setImages([]); st.sel = null; showSel();
  stage('genTex'); await worldReady(); frameAll(); await nextFrame();
  await after?.();
  ready = true; stage('genReady');
  if (!runner.played || runner.dead) return genFinish?.();
  $('genReady').hidden = false;
}

// ─── МИР MINECRAFT ───────────────────────────────────────────────────────
// .zip с папкой мира (или файлы region/*.mca + level.dat) → участок вокруг точки появления (или своих X/Z)
const map = { files: [] as File[], name: '', regions: [] as number[][], x: 0, y: 48, z: 0, sy: 64, size: 128 };
$<HTMLInputElement>('mapDir').onchange = $<HTMLInputElement>('mapFile').onchange = async e => { // .zip / .mca или вся папка мира
  const files = [...(e.target as HTMLInputElement).files]; (e.target as HTMLInputElement).value = ''; if (!files.length) return;
  try {
    const src = await openWorld(files); if (!src.regions.size) return toast(t('mapNone'));
    const info = await worldInfo(src);
    Object.assign(map, { files, name: info.name || ((files[0] as any).webkitRelativePath || files[0].name).split('/')[0].replace(/\.zip$/i, ''), regions: [...src.regions.keys()].map(k => k.split(',').map(Number)), x: Math.round(info.x), z: Math.round(info.z), y: Math.round(info.y) - 16, sy: Math.round(info.y) });
    showMap();
  } catch (err) { console.error(err); toast(t('bad')); }
};
function showMap() {
  const rx = map.regions.map(r => r[0]), rz = map.regions.map(r => r[1]), span = (a: number[]) => `${Math.min(...a) * 512}…${Math.max(...a) * 512 + 511}`;
  tplEl.innerHTML = `<div id="tplBox"><div class="ph"><b>${esc(map.name)}</b><button data-x aria-label="close">✕</button></div>
    <p class="hint">${esc(t('mapRegions').replace('%n', String(map.regions.length)).replace('%x', span(rx)).replace('%z', span(rz)))}</p>
    <div class="mapf"><label>X<input id="mapX" type="number" value="${map.x}"></label><label>Z<input id="mapZ" type="number" value="${map.z}"></label><label>${esc(t('mapY'))}<input id="mapY" type="number" value="${map.y}"></label></div>
    <div class="sizes s3">${[64, 128, 256].map(n => `<button data-msize="${n}"${n === map.size ? ' class="on"' : ''}>${n}×${n}</button>`).join('')}</div>
    <p class="hint">${esc(t('mapHint'))}</p><button class="go" data-mapgo>${esc(t('mapLoad'))}</button>
    <button class="go alt" data-mapall>${esc(t('mapAll'))}</button><p class="hint">${esc(t('mapAllH'))}</p></div>`;
  tplEl.hidden = false;
}
const readMapFields = () => { map.x = +($<HTMLInputElement>('mapX').value) || 0; map.z = +($<HTMLInputElement>('mapZ').value) || 0; map.y = Math.round(+($<HTMLInputElement>('mapY').value) || 0); };
function mapGo() {
  readMapFields();
  if (world.size && !confirm(t('sure'))) return;
  const h = map.size / 2, area: Area = { x0: map.x - h, z0: map.z - h, x1: map.x + h - 1, z1: map.z + h - 1, y0: map.y };
  newWorld(() => mapAsync(map.files, area), `${map.name} · ${map.size}×${map.size}`);
}
// в отдельном потоке; состояния блоков — в каноническом виде (свойства по порядку, недостающие — по умолчанию)
function mapAsync(files: File[], area: Area): Promise<Dump & { bes?: [string, any][] }> {
  const fin = (d: Dump, bes: [string, any][] = []) => { (d as any).bes = bes.map(([k, v]) => [k, beData(v)]); d.pal = d.pal.map(s => { if (!s) return ''; const p = mc.parse(s); return mc.BLOCKS[p.name] ? mc.str(p.name, p.props) : ''; }); if (!d.c.length) toast(t('mapEmpty')); return d; };
  const here = () => { const bes = new Map(); return openWorld(files).then(src => loadArea(src, area, undefined, undefined, bes)).then(w => fin(w.dump(), [...bes]), err => { console.error(err); toast(t('bad')); return { pal: [''], c: [] } as Dump; }); };
  return new Promise(ok => {
    try {
      const w = new Worker(new URL('../formats/mapWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = e => { w.terminate(); if (e.data.dump) ok(fin(e.data.dump, e.data.bes)); else { console.error(e.data.error); here().then(ok); } };
      w.onerror = () => { w.terminate(); here().then(ok); };
      w.postMessage({ files, paths: pathsOf(files), area });
    } catch { here().then(ok); }
  });
}
