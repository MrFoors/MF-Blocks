import './orientation.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../engine/mc.ts';
import { st, store } from '../app/state.ts';
import { $, T, t, version } from '../app/text.ts';
import { Gfx, applyGfx, gfx } from '../app/scene.ts';
import { esc, menu, toast, ui } from './tools.ts';
import { PRESETS as BRUSHES, fixBrush, type Brush } from '../engine/brush.ts';
import { dGet, dPut, readSchem } from './projects.ts';
import { showTpl } from '../modes/templates.ts';

// ─── НАСТРОЙКИ ───────────────────────────────────────────────────────────
// тема и графика: каждый подстраивает под своё устройство (слабый телефон — быстрее, ПК — качество)
export const PRESETS: Record<string, Partial<Gfx>> = { pFast: { dist: 128, res: .75, shadow: 'off', deco: 'near' }, pBal: { dist: 0, res: 0, shadow: 'auto', deco: 'near' }, pHi: { dist: 0, res: 1, shadow: 'on', deco: 'all' } };
export const ROWS: [string, string, [any, string][]][] = [ // [название, что меняет, [значение, подпись][]]
  ['sTheme', 'theme', [[true, 'dark'], [false, 'light']]],
  ['sDist', 'dist', [[64, '64'], [128, '128'], [256, '256'], [0, 'all2']]],
  ['sRes', 'res', [[0, 'auto'], [1, '100%'], [.75, '75%'], [.5, '50%']]],
  ['sShadow', 'shadow', [['auto', 'auto'], ['on', 'on'], ['off', 'off']]],
  ['sDeco', 'deco', [['near', 'hide'], ['all', 'show']]],
  ['sFps', 'fps', [[true, 'on'], [false, 'off']]],
];
export function showSet() {
  const pre = Object.entries(PRESETS).find(([, p]) => Object.entries(p).every(([k, v]) => gfx[k] === v))?.[0];
  $('setBox').innerHTML = `<div class="ph"><b>${esc(t('set'))}</b><button data-x aria-label="close">✕</button></div>
    <div class="row"><span>${esc(t('sPack'))}</span><div class="seg"><button data-pk="off"${mc.packName ? '' : ' class="on"'}>${esc(t('packOff'))}</button><button data-pk="load"${mc.packName ? ' class="on"' : ''}>${esc(mc.packName || t('packLoad'))}</button></div><small>${esc(t('packH'))}</small></div>
    <div class="row"><span>${esc(t('sPreset'))}</span><div class="seg">${Object.keys(PRESETS).map(k => `<button data-pre="${k}"${k === pre ? ' class="on"' : ''}>${esc(t(k))}</button>`).join('')}</div></div>` +
    ROWS.map(([name, key, opts], r) => `<div class="row"><span>${esc(t(name))}</span><div class="seg">${opts.map(([v, l], i) =>
      `<button data-r="${r}" data-i="${i}"${(key === 'theme' ? st.dark : gfx[key]) === v ? ' class="on"' : ''}>${esc(T[st.lang][l] ?? l)}</button>`).join('')}</div>${key === 'dist' ? `<small>${esc(t('sDistH'))}</small>` : ''}</div>`).join('');
  $('set').hidden = false;
}
$('setB').onclick = () => { menu.hidden = true; showSet(); };
$('set').onclick = e => {
  const el = e.target as HTMLElement, b = el.closest<HTMLElement>('button');
  if (el === $('set') || b?.hasAttribute('data-x')) { $('set').hidden = true; return; }
  if (!b) return;
  if (b.dataset.bk) return brushClick(b);
  if (b.dataset.pk === 'load') return $('packFile').click();
  if (b.dataset.pk === 'off') { if (mc.packName) mc.setPack(null).then(() => location.reload()); return; }
  if (b.dataset.pre) Object.assign(gfx, PRESETS[b.dataset.pre]);
  else { const [, key, opts] = ROWS[+b.dataset.r], v = opts[+b.dataset.i][0];
    if (key === 'theme') { st.dark = v; store.set('mfb-theme', st.dark ? 'dark' : 'light'); document.documentElement.classList.toggle('light', !st.dark); ui(); }
    else gfx[key] = v; }
  store.set('mfb-gfx', JSON.stringify(gfx)); applyGfx(); showSet();
};
applyGfx();
$('packFile').onchange = async e => { // ресурспак: сохраняется в браузере, страница перезапускается с ним
  const f = (e.target as HTMLInputElement).files[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try { await mc.setPack(f); location.reload(); } catch (err) { console.error(err); toast(t('packBad')); }
};

// ─── КИСТЬ ───────────────────────────────────────────────────────────────
// готовые кисти (engine/brush.ts) + свои: подкрутил режим/форму/размер/смесь — «Сохранить как свою»
export let myBrushes: Brush[] = (() => { try { return (JSON.parse(store.get('mfb-brushes')) || []).map(fixBrush); } catch { return []; } })();
export const brushName = (b: Brush) => b.name || t('b_' + b.id);
const MODES = ['add', 'erase', 'paint', 'raise', 'lower', 'smooth', 'flatten', 'path', 'stamp'];
const SHAPED = /add|erase|paint/, TERR = /raise|lower|smooth|flatten/;
// штампы — постройки из .schem (дерево, камень…): список в localStorage, блоки — в хранилище браузера
type Stamp = { id: string, name: string, n: number };
const stamps = (): Stamp[] => { try { return JSON.parse(store.get('mfb-stamps')) || []; } catch { return []; } };
const skey = (id: string) => 'https://mfb.local/stamp/' + id, scache = new Map<string, any[]>();
export async function stampBlocks(id: string) {
  if (!id) return null; if (!scache.has(id)) { const d = await dGet(skey(id)); if (!d) return null; scache.set(id, JSON.parse(d)); }
  return scache.get(id);
}
$('stampFile').onchange = async e => {
  const f = (e.target as HTMLInputElement).files[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try {
    const { list } = await readSchem(f), id = Date.now().toString(36);
    if (!await dPut(skey(id), JSON.stringify(list))) throw new Error('storage');
    store.set('mfb-stamps', JSON.stringify([...stamps(), { id, name: f.name.replace(/\.(schem|schematic|litematic|nbt)$/i, ''), n: list.length }]));
    st.brush.stamp = id; saveBrush();
  } catch (err) { console.error(err); toast(t('bad')); }
};
const rng = (k: keyof Brush, label: string, min: number, max: number, step = 1, show = (v: number) => String(v)) =>
  `<div class="row"><span>${esc(t(label))}: <b data-out="${k}">${show(st.brush[k] as number)}</b></span><input type="range" data-rk="${k}" min="${min}" max="${max}" step="${step}" value="${st.brush[k]}"></div>`;
const segRow = (label: string, k: keyof Brush, opts: [any, string][]) =>
  `<div class="row"><span>${esc(t(label))}</span><div class="seg">${opts.map(([v, l]) => `<button data-bk="set" data-k="${k}" data-v="${v}"${st.brush[k] === v ? ' class="on"' : ''}>${esc(t(l))}</button>`).join('')}</div></div>`;
export function showBrush() {
  const b = st.brush, all = [...BRUSHES, ...myBrushes], mine = myBrushes.some(m => m.id === b.id), m = b.mode, box = $('setBox'), top = box.scrollTop;
  const usesBlocks = /add|paint/.test(m) || (m === 'path' && b.style !== 'river');
  box.innerHTML = `<div class="ph"><b>${esc(t('brush'))}</b><button data-x aria-label="close">✕</button></div>
    <div class="row"><div class="seg wrap">${all.map((x, i) => `<button data-bk="pick" data-i="${i}"${x.id === b.id ? ' class="on"' : ''}>${esc(brushName(x))}</button>`).join('')}</div></div>
    <div class="row"><span>${esc(t('bMode'))}</span><div class="seg wrap g3">${MODES.map(v => `<button data-bk="set" data-k="mode" data-v="${v}"${m === v ? ' class="on"' : ''}>${esc(t('m_' + v))}</button>`).join('')}</div></div>` +
    (SHAPED.test(m) ? segRow('bShape', 'shape', [['sphere', 'sh_sphere'], ['cube', 'sh_cube'], ['cylinder', 'sh_cylinder']]) : '') +
    (m === 'path' ? segRow('bStyle', 'style', [['line', 'b_plain'], ['wave', 'b_wave'], ['bolt', 'b_bolt'], ['river', 'b_river']]) : '') +
    (m !== 'stamp' ? rng('size', 'bSize', 1, 31, m === 'path' ? 1 : 2) : '') +
    ((SHAPED.test(m) && b.shape === 'cylinder') || m === 'path' ? rng('height', m === 'path' && b.style === 'river' ? 'bDepth' : 'bHeight', 1, 16) : '') +
    (SHAPED.test(m) ? rng('noise', 'bNoise', 0, 1, .1, v => Math.round(v * 100) + '%') : '') +
    (TERR.test(m) ? rng('strength', 'bStrength', 1, 10) : '') +
    (m === 'path' && b.style !== 'line' ? rng('amp', 'bAmp', 0, 12) + rng('period', 'bPeriod', 4, 48, 2) : '') +
    (m === 'stamp' ? `<div class="row"><span>${esc(t('bStamps'))}</span><div class="seg wrap">${stamps().map(x => `<button data-bk="stamp" data-id="${x.id}"${b.stamp === x.id ? ' class="on"' : ''}>${esc(x.name)}</button>`).join('')}<button data-bk="load">${esc(t('bLoad'))}</button></div></div>`
      + segRow('bRot', 'rot', [[true, 'on'], [false, 'off']]) + rng('gap', 'bGap', 2, 32) : '') +
    (usesBlocks ? `<div class="row"><span>${esc(t('bMix'))}</span><div class="seg wrap">${b.mix.map(([n, w], i) => `<button data-bk="w" data-i="${i}">${esc(mc.nameOf(n))} ×${w}</button><button data-bk="rm" data-i="${i}" aria-label="remove">✕</button>`).join('')}<button data-bk="addmix"${st.cur ? '' : ' disabled'}>＋ ${esc(st.cur ? mc.nameOf(st.cur) : t('bHand'))}</button></div><small>${esc(t('bMixH'))}</small></div>` : '') +
    `<div class="row"><div class="seg"><button data-bk="save">${esc(t('bSave'))}</button>${mine ? `<button data-bk="del">${esc(t('bDel'))}</button>` : ''}</div><small>${esc(t('bH'))}</small></div>`;
  box.scrollTop = top; $('set').hidden = false;
}
function saveBrush() {
  myBrushes = myBrushes.map(m => m.id === st.brush.id ? { ...st.brush, mix: [...st.brush.mix] } : m); // своя кисть запоминает правки сразу
  store.set('mfb-brushes', JSON.stringify(myBrushes)); store.set('mfb-brush', JSON.stringify(st.brush));
  showBrush(); ui();
}
function brushClick(el: HTMLElement) {
  const k = el.dataset.bk, b = st.brush;
  if (k === 'pick') st.brush = { ...[...BRUSHES, ...myBrushes][+el.dataset.i] }, st.brush.mix = [...st.brush.mix];
  if (k === 'set') { const v = el.dataset.v; (b as any)[el.dataset.k] = v === 'true' ? true : v === 'false' ? false : v; }
  if (k === 'stamp') b.stamp = el.dataset.id;
  if (k === 'load') return $('stampFile').click();
  if (k === 'addmix' && st.cur) { const i = b.mix.findIndex(m => m[0] === st.cur); if (i < 0) b.mix = [...b.mix, [st.cur, 1]]; else b.mix[i] = [st.cur, b.mix[i][1] + 1]; }
  if (k === 'w') { const i = +el.dataset.i, ws = [1, 2, 3, 5, 10]; b.mix[i] = [b.mix[i][0], ws[(ws.indexOf(b.mix[i][1]) + 1) % ws.length]]; } // доля: 1→2→3→5→10→1
  if (k === 'rm') b.mix = b.mix.filter((_, i) => i !== +el.dataset.i);
  if (k === 'save') { const name = prompt(t('bName'), brushName(b))?.trim(); if (!name) return; st.brush = { ...b, mix: [...b.mix], id: 'my' + Date.now(), name }; myBrushes.push({ ...st.brush, mix: [...st.brush.mix] }); }
  if (k === 'del') { myBrushes = myBrushes.filter(m => m.id !== b.id); st.brush = { ...BRUSHES[0], mix: [] }; }
  saveBrush();
}
// ползунки: число меняется сразу, кисть запоминается, когда отпустил
$('setBox').addEventListener('input', e => { const r = e.target as HTMLInputElement; if (!r.dataset.rk) return; (st.brush as any)[r.dataset.rk] = +r.value; const o = $('setBox').querySelector(`[data-out="${r.dataset.rk}"]`); if (o) o.textContent = r.dataset.rk === 'noise' ? Math.round(+r.value * 100) + '%' : r.value; });
$('setBox').addEventListener('change', e => { if ((e.target as HTMLInputElement).dataset.rk) saveBrush(); });

$('verB').onclick = () => { store.set('mfb-ver', mc.VERSIONS[(mc.VERSIONS.indexOf(version) + 1) % mc.VERSIONS.length]); location.reload(); };
$('newB').onclick = () => { menu.hidden = true; showTpl(); };
