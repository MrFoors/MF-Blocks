import './orientation.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../engine/mc.ts';
import { st, store } from '../app/state.ts';
import { $, T, t, version } from '../app/text.ts';
import { Gfx, applyGfx, gfx } from '../app/scene.ts';
import { esc, menu, ui } from './tools.ts';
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
  if (b.dataset.pre) Object.assign(gfx, PRESETS[b.dataset.pre]);
  else { const [, key, opts] = ROWS[+b.dataset.r], v = opts[+b.dataset.i][0];
    if (key === 'theme') { st.dark = v; store.set('mfb-theme', st.dark ? 'dark' : 'light'); document.documentElement.classList.toggle('light', !st.dark); ui(); }
    else gfx[key] = v; }
  store.set('mfb-gfx', JSON.stringify(gfx)); applyGfx(); showSet();
};
applyGfx();

$('verB').onclick = () => { store.set('mfb-ver', mc.VERSIONS[(mc.VERSIONS.indexOf(version) + 1) % mc.VERSIONS.length]); location.reload(); };
$('newB').onclick = () => { menu.hidden = true; showTpl(); };
