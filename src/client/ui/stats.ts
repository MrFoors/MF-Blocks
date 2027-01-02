// Окно статистики (StatsScreen): «Общая», «Предметы», «Существа». Открывается из паузы. Места и размеры — в точках интерфейса игры
import '../stats.css';
import * as mc from '../../core/assets/mc.ts';
import { PALETTE, blockOf, itemOf } from '../../core/world/blocks.ts';
import { COLUMNS, CUSTOM, format } from '../../core/player/stats.ts';
import { setIcon } from '../../render/icons.ts';
import { sound } from '../sound.ts';
import { SOLO } from '../state.ts';
import { stats } from '../stats.ts';
import { guiS } from '../walk.ts';
import { N } from './chat.ts';
import { frame } from './grid.ts';
import { G } from './hotbar.ts';
import { pauseHooks } from './pause.ts';

const el = document.createElement('div'); el.id = 'statW'; el.hidden = true; document.body.append(el);
const esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), TABS = [['stat.generalButton', 'General'], ['stat.itemsButton', 'Items'], ['stat.mobsButton', 'Mobs']], PIC = ['block_mined', 'item_broken', 'item_crafted', 'item_used', 'item_picked_up', 'item_dropped'];
let tab = 0, col = -1, up = false;
/** вещи, у которых что-то накопилось: блок — его предметом (BlockItem), у кого предмета нет — мимо */
function items() {
  const has = new Map(PALETTE.map((n, i) => [n, i])), s = stats(), l = new Set([...s.names(COLUMNS.slice(1)), ...[...s.names(['mined'])].map(b => itemOf(b.replace(/(^|_)wall_/, '$1')))]);
  return [...l].filter(n => has.has(n)).sort((a, b) => { const d = col < 0 ? 0 : value(a, col) - value(b, col); return (d || has.get(a)! - has.get(b)!) * (col < 0 || up ? 1 : -1); });
}
/** −1 — не бывает: предмет не блок */
const value = (n: string, c: number) => { if (c) return stats().get(`${COLUMNS[c]}:${n}`); const b = /^(water|lava)_bucket$/.test(n) ? null : blockOf(n); return b ? stats().get('mined:' + b) : -1; };
const X = (c: number) => 77 + 40 * c;
const BODY = [
  () => Object.keys(CUSTOM).map(k => [N('stat.minecraft.' + k, k.replace(/_/g, ' ')), k]).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([name, k]) => `<div class="g"><span>${esc(name)}</span><b style="font-weight:inherit">${format(CUSTOM[k], stats().get('custom:' + k))}</b></div>`).join(''),
  () => { const l = items(); return l.length ? `<div class="h">${COLUMNS.map((c, i) => { const t = esc(N('stat_type.minecraft.' + c, c)); return `<button data-c="${i}" data-tip="${t}" aria-label="${t}" style="left:${X(i) - 18}px;--ic:url('${G('sprites/statistics/' + PIC[i])}')"></button>`; }).join('')}${col < 0 ? '' : `<i style="left:${X(col) - 36}px;background-image:url('${G('sprites/statistics/sort_' + (up ? 'up' : 'down'))}')"></i>`}</div>`
    + l.map(n => `<div class="i"><div class="ic" data-tip="${esc(mc.nameOf(n))}"><img alt="" data-i="${esc(n)}"></div>${COLUMNS.map((_, i) => { const v = value(n, i); return `<span style="left:${X(i)}px">${v < 0 ? esc(N('stats.none', '-')) : format('n', v)}</span>`; }).join('')}</div>`).join('') : ''; },
  () => [...stats().names(['killed', 'killed_by'])].sort().map(t => { const s = stats(), name = N('entity.minecraft.' + t, t), a = s.get('killed:' + t), b = s.get('killed_by:' + t), p = (on: number, text: string) => `<p${on ? ' class="on"' : ''}>${esc(text)}</p>`;
    return `<div class="m">${esc(name)}${p(a, a ? N('stat_type.minecraft.killed', 'You killed %s %s', format('n', a), name) : N('stat_type.minecraft.killed.none', 'You have never killed %s', name))}${p(b, b ? N('stat_type.minecraft.killed_by', '%s killed you %s time(s)', name, format('n', b)) : N('stat_type.minecraft.killed_by.none', 'You have never been killed by %s', name))}</div>`; }).join(''),
];
function draw(keep = false) {
  const top = keep ? el.querySelector('.ls')?.scrollTop ?? 0 : 0, D = devicePixelRatio || 1, S = Math.max(1, Math.floor(Math.min(guiS(), innerWidth / 300, innerHeight / 170) * D)) / D, F = frame(S), body = BODY[tab](), full = [true, !!items().length, !!stats().names(['killed', 'killed_by']).size];
  el.style.setProperty('--s', String(S)); const pic = (v: string, p: string) => el.style.setProperty('--' + v, `url("${G(p)}")`); pic('bg', 'inworld_menu_background'); pic('th', 'tab_header_background'); pic('sl', 'sprites/container/slot'); pic('hd', 'sprites/statistics/header');
  for (const [v, n] of [['tb', 'tab'], ['tb_s', 'tab_selected'], ['tb_h', 'tab_highlighted'], ['tb_sh', 'tab_selected_highlighted'], ['b', 'button'], ['b_highlighted', 'button_highlighted']]) pic(v, 'sprites/widget/' + n);
  el.innerHTML = `<div class="op" style="left:${F.x}px;width:${F.W}px;height:${F.H}px;--tw:${Math.ceil(Math.floor((Math.min(400, F.W) - 28) / 3) / 2) * 2}px"><div class="tabs">${TABS.map(([k, d], i) => `<button class="tab${i === tab ? ' sel' : ''}" data-tab="${i}"${full[i] ? '' : ` disabled title="${esc(N('gui.stats.none_found', 'No stats found'))}"`}><span>${esc(N(k, d))}</span></button>`).join('')}</div>`
    + `<div class="ls"><div class="in">${body}</div></div><div class="ft"><button class="mcB" data-done><span>${esc(N('gui.done', 'Done'))}</span></button></div><div class="tip" hidden></div></div>`;
  for (const im of el.querySelectorAll<HTMLImageElement>('[data-i]')) setIcon(im, im.dataset.i!); el.querySelector('.ls')!.scrollTop = top;
}
function close() { el.hidden = true; el.innerHTML = ''; }
pauseHooks.stats = () => { if (!SOLO) return; tab = 0; col = -1; el.hidden = false; draw(); };
/** название столбца или вещи — рядом; у мыши — под курсором, на телефоне — после касания */
function tip(t: HTMLElement | null) {
  const e = el.querySelector<HTMLElement>('.tip'); if (!e) return; e.hidden = !t; if (!t) return; e.textContent = t.dataset.tip!; const op = e.parentElement!, S = +el.style.getPropertyValue('--s'), o = op.getBoundingClientRect(), r = t.getBoundingClientRect();
  e.style.left = Math.max(2, Math.min((r.right - o.left) / S + 4, op.clientWidth - e.offsetWidth - 2)) + 'px'; e.style.top = Math.min((r.bottom - o.top) / S + 2, op.clientHeight - e.offsetHeight - 2) + 'px';
}
const tipOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') tip(tipOf(e)); }); el.addEventListener('scroll', () => tip(null), true);
el.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button'), c = b?.dataset.c; if (!b) return tip(tipOf(e)); sound('ui.button.click', .25);
  if (b.dataset.tab) { tab = +b.dataset.tab; draw(); } else if (c) { if (col !== +c) { col = +c; up = false; } else if (!up) up = true; else col = -1; draw(true); tip(el.querySelector<HTMLElement>(`[data-c="${c}"]`)); } else close();
});
el.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => { if (el.hidden) return; e.stopImmediatePropagation(); if (/^(Tab|Enter|Space|Arrow\w+|Page\w+|Home|End|F12)$/.test(e.code)) return; e.preventDefault(); if (e.code === 'Escape' && !e.repeat) close(); }, { capture: true });
addEventListener('resize', () => { if (!el.hidden) draw(true); });
