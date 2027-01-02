// Экранная клавиатура: выбрать клавишу там, где настоящей нет. Ею назначают клавишу действию (options.ts) и кнопке на экране (padEdit.ts; просил пользователь 2027-01-02, как в MojoLauncher)
import { gfx } from '../../render/gfx.ts';
import { KEYS, boundTo, keyName } from '../keys.ts';
import { t } from '../text.ts';
import { N, esc, fit, skinVars } from './options.ts';

const row = (s: string) => s.split(' '), L = (s: string) => [...s].map(c => 'Key' + c), F = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => 'F' + (a + i));
const ROWS = [['Escape', ...F(1, 12)], ['Backquote', ...[...'1234567890'].map(c => 'Digit' + c), ...row('Minus Equal Backspace')], ['Tab', ...L('QWERTYUIOP'), ...row('BracketLeft BracketRight Backslash')], ['CapsLock', ...L('ASDFGHJKL'), ...row('Semicolon Quote Enter')],
  ['ShiftLeft', ...L('ZXCVBNM'), ...row('Comma Period Slash ShiftRight')], row('ControlLeft AltLeft Space AltRight ControlRight ArrowLeft ArrowUp ArrowDown ArrowRight'), ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4', ...row('Insert Delete Home End PageUp PageDown')]];
/** коротко, чтобы влезло на клавишу */
const SHORT: Record<string, string> = { Escape: 'Esc', Backspace: '⌫', Tab: 'Tab', CapsLock: 'Caps', Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift R', ControlLeft: 'Ctrl', ControlRight: 'Ctrl R', AltLeft: 'Alt', AltRight: 'Alt R', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', ArrowRight: '→', Mouse3: 'M4', Mouse4: 'M5', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn' };
export const shortKey = (c: string) => SHORT[c] ?? keyName(c);
/** что сейчас висит на клавише */ export const uses = (c: string) => c === 'Escape' ? [N('menu.game', 'Game Menu')] : c === 'F3' ? [N('key.debug.overlay', 'F3')] : [...KEYS.keys()].filter(id => boundTo(id, gfx.keys ?? {}) === c).map(id => N('key.' + id, id));

const el = document.createElement('div'); el.id = 'keyW'; el.hidden = true; document.body.append(el); let pick: ((c: string) => void) | null = null, on: () => string[] = () => [], shut: () => void = () => { }, bare = false, head = '';
/** now — выбранные; one — что нажали ('' — снять); many — выбирают несколько, окно закрывает «Готово» */
export function openKeys(title: string, now: () => string[], one: (c: string) => void, many: boolean, close = () => { }) { head = title; on = now; bare = !many; shut = close; pick = c => { one(c); if (many) draw(); else closeKeys(); }; draw(); el.hidden = false; fit(el); }
export function closeKeys() { if (el.hidden) return; el.hidden = true; pick = null; shut(); }
function draw() {
  const D = devicePixelRatio || 1, wide = innerWidth > innerHeight, S = Math.max(1, Math.floor(Math.min(3, innerWidth / (wide ? 396 : 206), innerHeight / (wide ? 198 : 330)) * D * 4) / 4) / D; el.style.setProperty('--s', String(S)); skinVars(el); const sel = on();
  el.innerHTML = `<div class="kp${wide ? '' : ' up'}"><h1>${esc(head)}</h1><p>${esc(sel.map(c => `${shortKey(c)} — ${uses(c).join(', ') || t('kpFree')}`).join('; ') || t('kpHint'))}</p>${ROWS.map(r => `<div>${r.filter(c => !bare || c !== 'Escape').map(c => `<button class="mcB${sel.includes(c) ? ' sel' : uses(c).length ? ' busy' : ''}" data-c="${c}"${c === 'Space' ? ' style="flex-grow:4"' : /^(Enter|Shift|Caps|Back.pace)/.test(c) ? ' style="flex-grow:1.6"' : ''}><span>${esc(shortKey(c))}</span></button>`).join('')}</div>`).join('')}
    <div class="ft">${bare ? `<button class="mcB" data-c=""><span>${esc(t('kpNone'))}</span></button>` : ''}<button class="mcB" data-x><span>${esc(bare ? N('gui.cancel', 'Cancel') : N('gui.done', 'Done'))}</span></button></div></div>`;
}
el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; if (b.dataset.x !== undefined) closeKeys(); else { navigator.vibrate?.(10); pick?.(b.dataset.c!); } });
addEventListener('keydown', e => { if (el.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'Escape') closeKeys(); else if (!e.repeat && e.code) pick?.(e.code); }, true); // подключена настоящая — тоже годится
addEventListener('resize', () => { if (!el.hidden) draw(); }); el.addEventListener('contextmenu', e => e.preventDefault());
