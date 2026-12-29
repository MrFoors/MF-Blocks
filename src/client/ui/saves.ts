// «Выбор мира», «Создать новый мир», «Настройка мира» и вопрос перед удалением — экраны главного меню, как в Minecraft (SelectWorldScreen, CreateWorldScreen, EditWorldScreen, 26.3). Чего у нас нет — серым.
// Миры открываются перезагрузкой на свой адрес (worlds.ts), здесь — только список
import * as mc from '../../core/assets/mc.ts';
import { soloKey, soloList, st } from '../state.ts';
import { T, t } from '../text.ts';
import { gfx } from '../../render/gfx.ts';
import { dropWorld, makeWorld, renameWorld } from '../worlds.ts';
import { G } from './dark.ts';
import { N, esc, fit, skinVars } from './options.ts';

export type Saves = { /** ['worlds'], ['worlds','create'], ['create'], ['worlds','edit'], ['worlds','delete'] */ path(): string[], go(p: string): void, back(): void, open(id: string): void };
export const savesEl = document.createElement('div'); savesEl.id = 'sv'; savesEl.hidden = true; const el = savesEl;
let H: Saves, sel = '', find = '', tab = 0, form = { name: '', mode: 'survival', diff: 2, seed: '' }, fresh = true, two = true;
/** следующее «Создать» — с чистого листа */ export const blank = () => { fresh = true; };
const now = () => soloList().find(w => w.id === sel);

const btn = (at: string, text: string, w = '', off = false) => `<button class="mcB" ${off ? 'disabled' : at}${w ? ` style="grid-column:span ${w}"` : ''}><span>${esc(text)}</span></button>`;
const field = (id: string, v: string, hint = '', label = '') => `<input class="mcIn" type="search" id="${id}" value="${esc(v)}" placeholder="${esc(hint)}" aria-label="${esc(label || hint)}" maxlength="${id === 'svName' ? 64 : 128}" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="${id === 'svFind' ? 'search' : 'done'}">`; // search — без полоски «пароли, карты» над клавиатурой (style.css)
const modeName = (m?: string) => N('selectWorld.gameMode.' + (m || gfx.mode), T[st.lang][(m || gfx.mode) === 'survival' ? 'gmS' : 'gmC']);
const diffName = (d: number) => N('options.difficulty.' + ['peaceful', 'easy', 'normal', 'hard'][d], t('dif' + d));
const icon = (id: string) => { try { return localStorage.getItem(soloKey('mfb-icon', id)); } catch { return null; } };

// ─── СПИСОК ──────────────────────────────────────────────────────────────
function rows() {
  const q = find.trim().toLowerCase(), l = soloList().sort((a, b) => b.t - a.t), hit = l.filter(w => !q || w.name.toLowerCase().includes(q) || w.seed.includes(q)); if (!hit.some(w => w.id === sel)) sel = '';
  return hit.map(w => `<div class="wr${w.id === sel ? ' sel' : ''}" role="button" tabindex="0" data-w="${esc(w.id)}"><div class="wi" style="background-image:url(${icon(w.id) || mc.texUrl('block/grass_block_side')})"></div>
    <div><p>${esc(w.name)}</p><p>${new Date(w.t).toLocaleString(st.lang, { dateStyle: 'short', timeStyle: 'short' })}${w.size ? ` · ${w.size}×${w.size}` : ''}</p><p>${esc(modeName(w.mode))}, ${esc(t('svSeed'))}: ${esc(w.seed)}</p></div></div>`).join('') || `<p style="text-align:center;margin:12px 0">${esc(t(l.length ? 'svSearch' : 'svNone'))}</p>`;
}
const foot = () => btn('data-a="play"', N('selectWorld.select', t('soloGo')), two ? '2' : '4', !sel) + btn('data-a="create"', N('selectWorld.create', t('soloGo')), two ? '2' : '4') + (['edit', 'delete', 'recreate'] as const).map((k, i) => btn(`data-a="${k}"`, N('selectWorld.' + k, ['✎', '✕', '↻'][i]), two ? '' : '2', !sel)).join('') + btn('data-a="back"', N('gui.back', t('back')), two ? '' : '2');
function pick(id: string) { sel = id; for (const r of el.querySelectorAll<HTMLElement>('.wr')) r.classList.toggle('sel', r.dataset.w === id); el.querySelector('.ft')!.innerHTML = foot(); fit(el); }

// ─── ЭКРАНЫ ──────────────────────────────────────────────────────────────
const TABS = [['createWorld.tab.game.title', 'Game'], ['createWorld.tab.world.title', 'World'], ['createWorld.tab.more.title', 'More']];
function create() {
  const on = N('options.on', t('on')), off = N('options.off', t('off')), pair = (k: string, d: string, v: string) => btn('', `${N(k, d)}: ${v}`, '', true);
  return tab === 0 ? `<label>${esc(N('selectWorld.enterName', 'Name'))}${field('svName', form.name, '', N('selectWorld.enterName', 'Name'))}</label>` + btn('data-a="mode"', `${N('selectWorld.gameMode', t('sMode'))}: ${modeName(form.mode)}`) + `<p>${esc(N(`selectWorld.gameMode.${form.mode}.info`, ''))}</p>`
      + btn('data-a="diff"', `${N('options.difficulty', t('sDiff'))}: ${diffName(form.diff)}`) + pair('selectWorld.allowCommands.new', 'Commands', on)
    : tab === 1 ? pair('selectWorld.mapType', 'World Type', N('generator.minecraft.normal', '')) + `<label>${esc(N('selectWorld.enterSeed', t('svSeed')))}${field('svSeed', form.seed, N('selectWorld.seedInfo', ''), t('svSeed'))}</label><p>${esc(t('svSeedH'))}</p>` + pair('selectWorld.mapFeatures', 'Structures', on) + pair('selectWorld.bonusItems', 'Bonus Chest', off)
    : ['gameRules', 'experiments', 'dataPacks'].map(k => btn('', N('selectWorld.' + k, k), '', true)).join('');
}
const pageOf = () => H.path().at(-1) ?? 'worlds';
export function drawSaves(host: Saves) {
  H = host; el.hidden = false; let p = pageOf(); if ((p === 'edit' || p === 'delete') && !now()) p = 'worlds'; // страницу обновили — кого меняли, уже не знаем
  if (p === 'create') { if (fresh) { const n = N('selectWorld.newWorld', 'New World'), used = new Set(soloList().map(w => w.name)); let i = 1; while (used.has(i > 1 ? `${n} (${i})` : n)) i++; form = { name: i > 1 ? `${n} (${i})` : n, mode: 'survival', diff: 2, seed: '' }; tab = 0; } fresh = false; } else fresh = true;
  two = innerWidth > innerHeight; const w = two ? 308 : 200, W = `width:${w}px`, top = el.querySelector('.ls')?.scrollTop ?? 0, same = el.dataset.p === p + tab; el.dataset.p = p + tab;
  const cols = (n: number) => `grid-template-columns:repeat(${n},${(w - 8 * (n - 1)) / n}px)`, name = now()?.name ?? '', pack = (hd: string, body: string, ft: string, n: number) => `<div class="hd">${hd}</div><div class="ls">${body}</div><div class="ft" style="${cols(n)}">${ft}</div>`, h = (k: string, d: string) => `<h1>${esc(N(k, d))}</h1>`;
  skinVars(el); for (const [v, n] of [['tb', 'tab'], ['tb_s', 'tab_selected']]) el.style.setProperty('--' + v, `url("${G('sprites/widget/' + n)}")`);
  el.innerHTML = '<div class="op">' + (p === 'worlds' ? pack(h('selectWorld.title', t('tiOne')) + field('svFind', find, N('gui.selectWorld.search', '…')), `<div class="wl" style="width:${two ? 270 : 204}px">${rows()}</div>`, foot(), 4)
    : p === 'create' ? pack(`<div class="tabs" style="grid-auto-columns:${two ? 110 : 68}px">${TABS.map(([k, d], i) => `<button class="tab${i === tab ? ' sel' : ''}" data-tab="${i}"><span>${esc(N(k, d))}</span></button>`).join('')}</div>`, `<div class="form" style="${two && tab === 1 ? W : `width:${two ? 210 : 200}px`}">${create()}</div>`, btn('data-a="make"', N('selectWorld.create', t('soloGo'))) + btn('data-a="back"', N('gui.cancel', t('back'))), two ? 2 : 1)
    : p === 'edit' ? pack(h('selectWorld.edit.title', 'Edit World'), `<div class="form" style="width:200px"><label>${esc(N('selectWorld.enterName', 'Name'))}${field('svName', form.name, '', N('selectWorld.enterName', 'Name'))}</label>${btn('data-a="icon"', N('selectWorld.edit.resetIcon', 'Reset Icon'), '', !icon(sel))}${['openFolder', 'backup', 'backupFolder', 'optimize'].map(k => btn('', N('selectWorld.edit.' + k, k), '', true)).join('')}</div>`, btn('data-a="save"', N('selectWorld.edit.save', 'Save')) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)
    : pack('', `<div class="form mid" style="${W}"><p>${esc(N('selectWorld.deleteQuestion', '?'))}</p><p>${esc(N('selectWorld.deleteWarning', '%s').replace('%s', name))}</p></div>`, btn('data-a="drop"', N('selectWorld.deleteButton', '✕')) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)) + '</div>';
  size(); if (same) el.querySelector('.ls')!.scrollTop = top; fit(el);
}
/** масштаб и размер — отдельно от рисования: клавиатура телефона меняет размер окна, а поле, в котором печатают, трогать нельзя */
function size() {
  const op = el.querySelector<HTMLElement>('.op')!, D = devicePixelRatio || 1, typing = (document.activeElement as HTMLElement)?.matches?.('#sv input'), S = typing && el.style.getPropertyValue('--s') ? +el.style.getPropertyValue('--s') : Math.max(1, Math.floor(Math.min(gfx.gui || 3, innerWidth / (two ? 330 : 212), innerHeight / 180) * D)) / D;
  el.style.setProperty('--s', String(S)); op.style.width = innerWidth / S + 'px'; op.style.height = innerHeight / S + 'px'; op.style.paddingTop = `calc(env(safe-area-inset-top) / ${S})`; op.style.paddingBottom = `calc(env(safe-area-inset-bottom) / ${S})`; op.style.boxSizing = 'border-box';
}
addEventListener('resize', () => { if (el.hidden || !H) return; if ((document.activeElement as HTMLElement)?.matches?.('#sv input') || innerWidth > innerHeight === two) size(); else drawSaves(H); });

// ─── НАЖАТИЯ ─────────────────────────────────────────────────────────────
const DO: Record<string, () => void> = {
  back: () => H.back(), play: () => sel && H.open(sel), create: () => { fresh = true; H.go('create'); }, delete: () => H.go('delete'),
  edit: () => { form.name = now()!.name; H.go('edit'); }, recreate: () => { const w = now()!; form = { name: w.name, mode: w.mode || gfx.mode, diff: w.diff ?? gfx.diff, seed: w.seed }; tab = 0; fresh = false; H.go('create'); },
  mode: () => { form.mode = form.mode === 'survival' ? 'creative' : 'survival'; drawSaves(H); }, diff: () => { form.diff = (form.diff + 1) % 4; drawSaves(H); },
  make: () => H.open(makeWorld(form.name.trim() || N('selectWorld.newWorld', 'New World'), form.seed, form.mode, form.diff).id),
  save: () => { const n = form.name.trim(); if (n) renameWorld(sel, n); H.back(); }, icon: () => { try { localStorage.removeItem(soloKey('mfb-icon', sel)); } catch { } drawSaves(H); },
  drop: () => { const w = now(); sel = ''; if (w) dropWorld(w); H.back(); },
};
el.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-tab],[data-w]'); if (!b) return; const { a, tab: n, w } = b.dataset;
  if (n) { tab = +n; drawSaves(H); } else if (w) { if (w === sel) H.open(w); else pick(w); } else if (a) DO[a](); // второе нажатие на выбранный мир — играть (в игре — двойной щелчок)
});
el.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.id === 'svFind') { find = i.value; el.querySelector('.wl')!.innerHTML = rows(); el.querySelector('.ft')!.innerHTML = foot(); fit(el); } else if (i.id === 'svName') form.name = i.value; else form.seed = i.value; });
el.addEventListener('keydown', e => {
  const i = e.target as HTMLElement; if (e.key === 'Enter') { if (i.id === 'svFind') i.blur(); else if (i.matches('input')) DO[pageOf() === 'edit' ? 'save' : 'make'](); else if (i.dataset.w) { sel = i.dataset.w; DO.play(); } else return; e.preventDefault(); }
  else if (/^Arrow(Up|Down)$/.test(e.key) && pageOf() === 'worlds') { const l = [...el.querySelectorAll<HTMLElement>('.wr')]; if (!l.length) return; const k = l.findIndex(r => r.dataset.w === sel), r = l[Math.max(0, Math.min(l.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))]; e.preventDefault(); pick(r.dataset.w!); r.focus(); }
});
