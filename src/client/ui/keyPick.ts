// Экранная клавиатура: выбрать клавишу там, где настоящей нет. Ею назначают клавишу действию (options.ts) и кнопке на экране (padEdit.ts; просил пользователь 2027-01-02, как в MojoLauncher)
import { gfx } from '../../render/gfx.ts';
import { KEYS, boundTo, chord, shortKey } from '../keys.ts';
import { t } from '../text.ts';
import { N, esc, fit, skinVars } from './options.ts';

const row = (s: string) => s.split(' '), L = (s: string) => [...s].map(c => 'Key' + c), F = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => 'F' + (a + i));
const ROWS = [['Escape', ...F(1, 12)], ['Backquote', ...[...'1234567890'].map(c => 'Digit' + c), ...row('Minus Equal Backspace')], ['Tab', ...L('QWERTYUIOP'), ...row('BracketLeft BracketRight Backslash')], ['CapsLock', ...L('ASDFGHJKL'), ...row('Semicolon Quote Enter')],
  ['ShiftLeft', ...L('ZXCVBNM'), ...row('Comma Period Slash ShiftRight')], row('ControlLeft AltLeft Space AltRight ControlRight ArrowLeft ArrowUp ArrowDown ArrowRight'), ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4', ...row('Insert Delete Home End PageUp PageDown')]];
/** что сейчас висит на клавише */ export const uses = (c: string) => c === 'Escape' ? [N('menu.game', 'Game Menu')] : c === 'F3' ? [N('key.debug.overlay', 'F3')] : [...KEYS.keys()].filter(id => boundTo(id, gfx.keys ?? {}) === c).map(id => N('key.' + id, id));

const el = document.createElement('div'); el.id = 'keyW'; el.hidden = true; document.body.append(el); let pick: ((c: string) => void) | null = null, on: () => string[] = () => [], shut: () => void = () => { }, bare = false, head = '';
/** now — выбранные; one — что нажали ('' — снять); many — выбирают несколько, окно закрывает «Готово» */
export function openKeys(title: string, now: () => string[], one: (c: string) => void, many: boolean, close = () => { }) { head = title; on = now; bare = !many; shut = close; pick = c => { one(c); if (many) draw(); else closeKeys(); }; draw(); el.hidden = false; fit(el); }
export function closeKeys() { if (el.hidden) return; el.hidden = true; pick = null; shut(); }
/** выбраны обе клавиши сочетания — что оно делает */
export const many2 = (sel: string[]) => [...KEYS.keys()].filter(id => { const p = boundTo(id, gfx.keys ?? {}).split('+'); return p.length === 2 && p.every(c => sel.includes(c)); }).map(id => `${shortKey(boundTo(id, gfx.keys ?? {}))} — ${N('key.' + id, id)}`).join('; ');
function draw() {
  const D = devicePixelRatio || 1, wide = innerWidth > innerHeight, S = Math.max(1, Math.floor(Math.min(3, innerWidth / (wide ? 396 : 206), innerHeight / (wide ? 198 : 330)) * D * 4) / 4) / D; el.style.setProperty('--s', String(S)); skinVars(el); const sel = on();
  const two = many2(sel);
  el.innerHTML = `<div class="kp${wide ? '' : ' up'}"><h1>${esc(head)}</h1><p>${esc(bare ? t('kpTwo') : two || sel.map(c => `${shortKey(c)} — ${uses(c).join(', ') || t('kpFree')}`).join('; ') || t('kpHint'))}</p>${ROWS.map(r => `<div>${r.filter(c => !bare || c !== 'F3').map(c => `<button class="mcB${sel.includes(c) ? ' sel' : uses(c).length ? ' busy' : ''}" data-c="${c}"${c === 'Space' ? ' style="flex-grow:4"' : /^(Enter|Shift|Caps|Back.pace)/.test(c) ? ' style="flex-grow:1.6"' : ''}><span>${esc(shortKey(c))}</span></button>`).join('')}</div>`).join('')}
    <div class="ft">${bare ? `<button class="mcB" data-c=""><span>${esc(t('kpNone'))}</span></button>` : ''}<button class="mcB" data-x><span>${esc(bare ? N('gui.cancel', 'Cancel') : N('gui.done', 'Done'))}</span></button></div></div>`;
}
el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; if (b.dataset.x !== undefined) closeKeys(); else if (!bare || !b.dataset.c) { navigator.vibrate?.(10); pick?.(b.dataset.c!); } });
// назначение: отпустил — одна клавиша, зажал её и нажал другую — сочетание
let held: [string, HTMLElement] | null = null; const drop = () => { held?.[1].classList.remove('sel'); held = null; };
function hold(c: string, b: HTMLElement) { navigator.vibrate?.(10); if (c === 'Escape') return drop(); /* сотрёт, когда отпустят */ if (held && held[0] !== c) { const k = chord(held[0], c); drop(); pick?.(k); } else { held = [c, b]; b.classList.add('sel'); } }
const let1 = (c: string) => { if (c === 'Escape') return pick?.(''); /* как на компьютере — стирает (просил пользователь 2027-01-02) */ if (held?.[0] === c) { drop(); pick?.(c); } };
el.addEventListener('pointerdown', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-c]'); if (bare && b?.dataset.c) hold(b.dataset.c, b); });
el.addEventListener('pointerup', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-c]'); if (bare && b?.dataset.c) let1(b.dataset.c); }); el.addEventListener('pointercancel', drop);
el.addEventListener('touchend', e => { if (bare && (e.target as HTMLElement).closest('[data-c]:not([data-c=""])')) e.preventDefault(); }, { passive: false }); // окно уже закрыто — щелчок не должен достаться настройкам под ним
// подключена настоящая клавиатура — тоже годится
for (const t of ['keydown', 'keyup'] as const) addEventListener(t, e => { if (el.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat || !e.code) return; if (t === 'keydown' && e.code === 'Escape') return closeKeys(); if (!bare) { if (t === 'keydown') pick?.(e.code); return; } if (e.code === 'F3' || e.code === 'Escape') return; if (t === 'keydown') hold(e.code, el); else let1(e.code); }, true);
addEventListener('resize', () => { if (!el.hidden) draw(); }); el.addEventListener('contextmenu', e => e.preventDefault());
