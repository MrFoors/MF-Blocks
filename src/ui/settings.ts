import './orientation.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../engine/mc.ts';
import { st, store } from '../app/state.ts';
import { $, T, t, version } from '../app/text.ts';
import { Gfx, applyGfx, gfx } from '../app/scene.ts';
import { esc, menu, toast, ui } from './tools.ts';
import { PRESETS as BRUSHES, type Brush } from '../engine/brush.ts';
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
// готовые формы (engine/brush.ts) + свои: подкрутил размер/размах/шаг/высоту — «Сохранить как свою»
export let myBrushes: Brush[] = (() => { try { return JSON.parse(store.get('mfb-brushes')) || []; } catch { return []; } })();
export const brushName = (b: Brush) => b.name || t('b_' + b.id);
const BROWS: [string, keyof Brush, any[]][] = [
  ['bShape', 'shape', ['line', 'wave', 'bolt', 'river']], ['bSize', 'size', [1, 3, 5, 7, 9]], ['bAmp', 'amp', [0, 2, 3, 5, 8]],
  ['bPeriod', 'period', [6, 12, 24, 40]], ['bHeight', 'height', [1, 2, 3, 5, 8]],
];
const SHAPE_L = { line: 'b_plain', wave: 'b_wave', bolt: 'b_bolt', river: 'b_river' };
export function showBrush() {
  const b = st.brush, all = [...BRUSHES, ...myBrushes], mine = myBrushes.some(m => m.id === b.id);
  $('setBox').innerHTML = `<div class="ph"><b>${esc(t('brush'))}</b><button data-x aria-label="close">✕</button></div>
    <div class="row"><div class="seg wrap">${all.map((x, i) => `<button data-bk="pick" data-i="${i}"${x.id === b.id ? ' class="on"' : ''}>${esc(brushName(x))}</button>`).join('')}</div></div>` +
    BROWS.filter(([, k]) => !(k === 'amp' || k === 'period') || b.shape !== 'line').map(([name, k, vals], r) => `<div class="row"><span>${esc(t(k === 'height' && b.shape === 'river' ? 'bDepth' : name))}</span><div class="seg">${vals.map(v =>
      `<button data-bk="set" data-r="${r}" data-v="${v}"${b[k] === v ? ' class="on"' : ''}>${esc(k === 'shape' ? t(SHAPE_L[v]) : String(v))}</button>`).join('')}</div></div>`).join('') +
    `<div class="row"><div class="seg"><button data-bk="save">${esc(t('bSave'))}</button>${mine ? `<button data-bk="del">${esc(t('bDel'))}</button>` : ''}</div><small>${esc(t('bH'))}</small></div>`;
  $('set').hidden = false;
}
function brushClick(el: HTMLElement) {
  const k = el.dataset.bk;
  if (k === 'pick') st.brush = { ...[...BRUSHES, ...myBrushes][+el.dataset.i] };
  if (k === 'set') { const [, key, vals] = BROWS[+el.dataset.r]; (st.brush as any)[key] = vals.find(v => String(v) === el.dataset.v); }
  if (k === 'save') { const name = prompt(t('bName'), brushName(st.brush))?.trim(); if (!name) return; st.brush = { ...st.brush, id: 'my' + Date.now(), name }; myBrushes.push({ ...st.brush }); }
  if (k === 'del') { myBrushes = myBrushes.filter(m => m.id !== st.brush.id); st.brush = { ...BRUSHES[0] }; }
  if (k === 'set') myBrushes = myBrushes.map(m => m.id === st.brush.id ? { ...st.brush } : m); // своя кисть запоминает правки сразу
  store.set('mfb-brushes', JSON.stringify(myBrushes)); store.set('mfb-brush', JSON.stringify(st.brush));
  showBrush(); ui();
}

$('verB').onclick = () => { store.set('mfb-ver', mc.VERSIONS[(mc.VERSIONS.indexOf(version) + 1) % mc.VERSIONS.length]); location.reload(); };
$('newB').onclick = () => { menu.hidden = true; showTpl(); };
