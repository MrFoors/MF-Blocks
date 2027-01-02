// Окно достижений (AdvancementsScreen, AdvancementTab, AdvancementWidget) и карточка справа вверху (AdvancementToast, ToastManager). Места и размеры — в точках интерфейса игры.
// На телефоне: вести пальцем — двигать дерево, тронуть — прочитать. Открывается из паузы и клавишей L
import { layout, groups, roots, byId, type Feat } from '../../core/player/feats.ts';
import * as mc from '../../core/assets/mc.ts';
import { rule } from '../../render/gfx.ts';
import { setIcon } from '../../render/icons.ts';
import { feats, mine } from '../feats.ts';
import { me } from '../item/item.ts';
import { sound } from '../sound.ts';
import { SOLO } from '../state.ts';
import { t } from '../text.ts';
import { guiS, hold } from '../walk.ts';
import { N, tell } from './chat.ts';
import { G } from './hotbar.ts';
import { frame } from './grid.ts';
import { pauseEl, pauseHooks } from './pause.ts';

const el = document.createElement('div'), toasts = document.createElement('div'); el.id = 'featW'; toasts.id = 'toasts'; el.hidden = true; document.body.append(el, toasts);
const esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), W = 252, H = 140, IW = 234, IH = 113, spr = (n: string) => `url('${G('sprites/advancements/' + n)}')`;
const key = (f: Feat) => 'advancements.' + f.id.replace('/', '.'), title = (f: Feat) => N(key(f) + '.title', f.id), about = (f: Feat) => N(key(f) + '.description', ''), kind = (f: Feat) => f.frame ?? 'task';
const iconOf = (f: Feat) => mc.fromComp(f.icon.id, f.icon.components ? Object.fromEntries(Object.entries(f.icon.components).map(([k, v]) => ['minecraft:' + k, v])) : null);
let pen: CanvasRenderingContext2D | null = null; const wide = (s: string) => { pen ??= document.createElement('canvas').getContext('2d')!; pen.font = "8px 'MF Minecraft', 'Pixelify Sans', monospace"; return pen.measureText(s).width; };
function wrap(s: string, w: number) { const out: string[] = []; let l = ''; for (const q of s.split(' ')) if (!l || wide(l + ' ' + q) <= w) l = l ? l + ' ' + q : q; else { out.push(l); l = q; } if (l) out.push(l); return out; }
/** findOptimalLines: чтобы строки были близки к нужной ширине */
function fitLines(s: string, w: number) { let best: string[] = [], far = Infinity; for (const d of [0, 10, -10, 25, -25]) { const l = wrap(s, w - d), q = Math.abs(Math.max(0, ...l.map(wide)) - w); if (q <= 10) return l; if (q < far) { far = q; best = l; } } return best; }

let tab = roots[0], hover = '', S = 2, left = 0, scroll: Record<string, [number, number]> = {}, from: 'pause' | 'game' = 'game';
type Spot = { f: Feat, x: number, y: number }; let spots: Spot[] = [], size = [0, 0, 0, 0];
const at = new Map(roots.map(r => [r.id, layout(r)]));
function draw() {
  const F = mine(), D = devicePixelRatio || 1; S = Math.max(1, Math.floor(Math.min(guiS(), innerWidth / (W + 4), innerHeight / 196) * D)) / D; const { W: w, H: h, x: ox } = frame(S), top = Math.floor((h - H) / 2); left = Math.floor((w - W) / 2);
  const tabs = roots.filter(r => F.shown(r).size); if (!tabs.includes(tab) && tabs.length) tab = tabs[0]; const seen = tabs.length ? F.shown(tab) : new Set<string>();
  spots = [...seen].map(id => { const [x, y] = at.get(tab.id)!.get(id)!; return { f: byId.get(id)!, x: Math.floor(x * 28), y: Math.floor(y * 27) }; }); const xs = spots.map(s => s.x), ys = spots.map(s => s.y); size = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 28, Math.max(...ys) + 27];
  scroll[tab.id] ??= [117 - Math.trunc((size[2] + size[0]) / 2), 56 - Math.trunc((size[3] + size[1]) / 2)];
  el.style.setProperty('--s', String(S)); el.style.setProperty('--bg', `url("${G('inworld_menu_background')}")`); for (const n of ['', '_highlighted']) el.style.setProperty('--b' + n, `url("${G('sprites/widget/button' + n)}")`);
  const line = (x0: number, y0: number, x1: number, y1: number, c: string) => `<i style="left:${Math.min(x0, x1)}px;top:${Math.min(y0, y1)}px;width:${Math.abs(x1 - x0) + 1}px;height:${Math.abs(y1 - y0) + 1}px;background:${c}"></i>`;
  const links = (black: boolean) => spots.map(s => { let u = s.f.up && spots.find(o => o.f.id === s.f.up); if (!u) return ''; const ax = u.x + 13, bx = u.x + 30, ay = u.y + 13, x = s.x + 13, y = s.y + 13; return black ? line(ax, ay - 1, bx + 1, ay + 1, '#000') + line(bx - 1, y - 1, x, y + 1, '#000') + line(bx - 1, y, bx + 1, ay, '#000') : line(ax, ay, bx, ay, '#fff') + line(bx, y, x, y, '#fff') + line(bx, y, bx, ay, '#fff'); }).join('');
  el.innerHTML = `<div class="fs" style="left:${ox}px"><h1 style="left:0;width:${w}px;top:12px">${esc(N('gui.advancements', 'Advancements'))}</h1><div class="fw" style="left:${left}px;top:${top}px">`
    + (tabs.length ? `<div class="fin" style="background-image:url('${G('advancements/backgrounds/' + tab.bg)}')"><div class="pan">${links(true)}${links(false)}${spots.map(s => `<b data-f="${s.f.id}" style="left:${s.x + 3}px;top:${s.y}px;background-image:${spr(`${kind(s.f)}_frame_${F.has(s.f) ? '' : 'un'}obtained`)}"><img alt="" data-i="${esc(iconOf(s.f))}"></b>`).join('')}</div></div>`
      : `<div class="fin none"><p style="top:52px">${esc(N('advancements.empty', "There doesn't seem to be anything here..."))}</p><p style="top:104px">${esc(N('advancements.sad_label', ':('))}</p></div>`)
    + `<div class="win" style="background-image:url('${G('advancements/window')}')"></div>` + (tabs.length > 1 ? tabs.map((r, i) => `<button class="tab" data-tab="${r.id}" aria-label="${esc(title(r))}" title="${esc(title(r))}" style="left:${i * 32}px;background-image:${spr(`tab_above_${i ? 'middle' : 'left'}${r === tab ? '_selected' : ''}`)}"><img alt="" data-i="${esc(iconOf(r))}"></button>`).join('') : '')
    + `<h2>${esc(tabs.length ? title(tab) : N('gui.advancements', 'Advancements'))}</h2><div class="tipF"></div></div><button class="mcB" data-done style="left:${w / 2 - 100}px;top:${h - 27}px"><span>${esc(N('gui.done', 'Done'))}</span></button></div>`;
  for (const im of el.querySelectorAll<HTMLImageElement>('[data-i]')) setIcon(im, im.dataset.i); pan(0, 0); tip(hover);
}
/** подвинуть дерево; помещается — стоит */
function pan(dx: number, dy: number) {
  const p = scroll[tab.id], box = el.querySelector<HTMLElement>('.pan'); if (!p || !box) return; if (size[2] - size[0] > IW) p[0] = Math.max(-(size[2] - IW), Math.min(0, p[0] + dx)); if (size[3] - size[1] > IH) p[1] = Math.max(-(size[3] - IH), Math.min(0, p[1] + dy));
  const [x, y] = p.map(Math.floor); box.style.transform = `translate(${x}px,${y}px)`; box.parentElement!.style.backgroundPosition = `${x % 16}px ${y % 16}px`;
}
/** карточка достижения под мышью или пальцем (extractHover) */
function tip(id: string) {
  const box = el.querySelector<HTMLElement>('.tipF'), s = spots.find(o => o.f.id === id); hover = s ? id : ''; if (!box) return; el.querySelector('.fin')?.classList.toggle('dim', !!s); if (!s) { box.innerHTML = ''; return; }
  const F = mine(), { f } = s, [px, py] = scroll[tab.id].map(Math.floor), all = groups(f).length, n = F.count(f), prog = all > 1 ? N('advancements.progress', '%s/%s', n, all) : '', lines = wrap(title(f), 163), tw = Math.max(80, ...lines.map(wide)), pw = all > 1 ? wide(N('advancements.progress', '%s/%s', all, all)) + 8 : 0, desc = fitLines(about(f), 29 + tw + pw), w = Math.ceil(Math.max(29 + tw + pw, ...desc.map(wide)) + 8);
  const bar = 9 * lines.length + 17, y = py + s.y + Math.trunc((26 - bar) / 2), dh = 6 + desc.length * 9, back = left + px + s.x + w + 26 >= frame(S).W, up = y + bar + dh >= IH, x = Math.max(-left - 7, back ? px + s.x - w + 32 : px + s.x), k = n / all, part = Math.floor(k * w), whole = k >= 1 || part > w - 2, none = part < 2;
  const text = (l: string[], x0: number, y0: number, c: string) => l.map((q, i) => `<span style="left:${x0}px;top:${y0 + i * 9}px;color:${c}">${esc(q)}</span>`).join(''), piece = (on: boolean, a: number, b: number) => `<u style="left:${x}px;top:${y}px;width:${w}px;height:${bar}px;border-image-source:${spr(on ? 'box_obtained' : 'box_unobtained')};clip-path:inset(0 ${w - b}px 0 ${a}px)"></u>`;
  box.innerHTML = (desc.length ? `<u style="left:${x}px;top:${up ? y - dh : y}px;width:${w}px;height:${bar + dh}px;border-image-source:${spr('title_box')}"></u>` : '') + (whole || none ? piece(whole, 0, w) : piece(true, 0, part) + piece(false, part, w))
    + `<b style="left:${px + s.x + 3}px;top:${py + s.y}px;background-image:${spr(`${kind(f)}_frame_${F.has(f) ? '' : 'un'}obtained`)}"><img alt=""></b>` + text(lines, back ? x + 5 : px + s.x + 32, y + 9, '#fff') + (prog ? text([prog], back ? px + s.x - wide(prog) : px + s.x + w - wide(prog) - 5, y + 9, '#fff') : '') + text(desc, x + 5, up ? y - desc.length * 9 + 1 : y + bar, f.frame === 'challenge' ? '#a0a' : '#5f5');
  setIcon(box.querySelector('img')!, iconOf(f));
}
export function openFeats(where: typeof from = 'game') { if (!SOLO || !el.hidden) return; from = where; if (where === 'game') { hold(true); document.exitPointerLock?.(); } mc.loadTips?.(); el.hidden = false; hover = ''; scroll = {}; draw(); }
function close() { if (el.hidden) return; el.hidden = true; el.innerHTML = ''; if (from === 'game') hold(false); }
pauseHooks.feats = () => openFeats('pause');
let drag: { id: number, x: number, y: number, moved: boolean } | null = null;
const spotAt = (e: PointerEvent | MouseEvent) => (document.elementsFromPoint(e.clientX, e.clientY).map(q => q.closest<HTMLElement>('.pan [data-f]')).find(q => q && el.querySelector('.fin')!.getBoundingClientRect().right > e.clientX))?.dataset.f ?? '';
el.addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest('button')) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }; });
el.addEventListener('pointermove', e => {
  if (drag?.id === e.pointerId && (e.buttons || e.pointerType !== 'mouse')) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.moved && Math.hypot(dx, dy) < 5) return; drag.moved = true; drag.x = e.clientX; drag.y = e.clientY; if (hover) tip(''); return pan(dx / S, dy / S); }
  if (e.pointerType === 'mouse') { const id = spotAt(e); if (id !== hover) tip(id); }
});
el.addEventListener('pointerup', e => { if (drag && !drag.moved && e.pointerType !== 'mouse') { const id = spotAt(e); tip(id === hover ? '' : id); } drag = null; }); el.addEventListener('pointercancel', () => { drag = null; });
el.addEventListener('wheel', e => { e.preventDefault(); tip(''); pan(-Math.sign(e.deltaX || (e.shiftKey ? e.deltaY : 0)) * 16, e.shiftKey ? 0 : -Math.sign(e.deltaY) * 16); }, { passive: false });
el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; if (b.dataset.tab) { tab = byId.get(b.dataset.tab)!; hover = ''; draw(); } else { sound('ui.button.click', .25); close(); } });
addEventListener('keydown', e => { if (el.hidden) { if (e.code === 'KeyL' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && me.w && !me.w.life?.dead && free()) { e.preventDefault(); e.stopImmediatePropagation(); openFeats(); } return; } e.stopImmediatePropagation(); if (e.code !== 'F12') e.preventDefault(); if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyL')) close(); }, { capture: true });
/** ни окна, ни чата, ни паузы — клавиша игре */ const free = () => !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '') && ['chat', 'cont', 'inv', 'set'].every(i => document.getElementById(i)?.hidden !== false) && pauseEl.hidden;
addEventListener('resize', () => { if (!el.hidden) { scroll = {}; draw(); } });

// ─── КАРТОЧКА ───
const line: Feat[] = [], slots: (HTMLElement | null)[] = Array(5).fill(null), wait = (ms: number) => new Promise(r => setTimeout(r, ms)); export const cards = { wait };
/** место для карточки: пять друг под другом, заняты — подождёт; картинка — sprites/toast */
export async function place(pic: string) {
  let i; while ((i = slots.indexOf(null)) < 0) await wait(200); const box = slots[i] = document.createElement('div'); toasts.style.setProperty('--s', String(guiS())); box.className = 'toast'; box.style.cssText = `top:${i * 32}px;background-image:url('${G('sprites/toast/' + pic)}')`;
  return { box, on: async () => { toasts.append(box); sound('ui.toast.in'); await wait(30); box.classList.add('on'); }, off: async () => { box.classList.remove('on'); sound('ui.toast.out'); await wait(600); box.remove(); slots[i] = null; } };
}
async function show() {
  const f = line.shift()!, c0 = await place('advancement'), { box } = c0, big = f.frame === 'challenge', rows = wrap(title(f), 125), head = N('advancements.toast.' + kind(f), 'Advancement Made!'), c = big ? '#f8f' : '#ff0';
  const two = rows.length > 1;
  box.innerHTML = `<img alt=""><span class="h" style="top:${two ? 11 : 7}px;color:${c}">${esc(head)}</span>` + (two ? rows.map((r, n) => `<span class="late" style="top:${Math.trunc(16 - rows.length * 4.5) + n * 9}px">${esc(r)}</span>`).join('') : `<span style="top:18px">${esc(rows[0])}</span>`); if (two) box.classList.add('two'); setIcon(box.querySelector('img')!, iconOf(f));
  if (big) sound('ui.toast.challenge_complete'); await c0.on(); await wait(5600); await c0.off();
}
feats.earned = f => {
  if (f.xp) me.w?.life?.giveXp(f.xp); if (!f.mute && rule('show_advancement_messages')) { const [a, b = ''] = N('chat.type.advancement.' + kind(f), '%s has made the advancement %s', t('chatMe'), '\x01').split('\x01'); tell([[a], ['[' + title(f) + ']', f.frame === 'challenge' ? 'featC' : 'featT'], [b]]); }
  if (!f.quiet) { line.push(f); void show(); } if (!el.hidden) draw();
};

