// Щелчки по слотам окна (правила — core/player/inventory.ts: Menu) и показ. Слот — элемент с data-m="номер".
// Мышь — как в игре (AbstractContainerScreen): левая — взять / положить, правая — половина / один, Shift — перекинуть, провёл взятым — разложить
// поровну (правой — по одному, колесиком в творческом — по полной стопке), двойной щелчок — собрать такие же, цифры — в слот хотбара, Q — выбросить (Ctrl — всё), мимо окна — выбросить.
// Телефон: тап — взять / положить; держать — подсказка о предмете, дальше влево-вправо — выбрать, сколько взять (count.ts), вверх-вниз — потащить (выбранное или половину; результат крафта — скрафтить всё); со взятым держать —
// положить один; двойной тап — перекинуть (как Shift);
// мешок: держать — что внутри, влево-вправо — выбрать предмет, отпустил — достал (мышь — колесо и правая кнопка);
// крестик творческого окна (решено пользователем 2026-12-22): двойной тап — удалить всё; держать его и вторым пальцем отметить вещи (ещё раз — снять) —
// отпустил крестик — отмеченные удалены;
// потащил предмет — отпустил над слотом — положил; повёл пальцем со взятым — разложил поровну.
import * as mc from '../../core/assets/mc.ts';
import { $ } from '../text.ts';
import { setIcon } from '../../render/icons.ts';
import { decor } from './hotbar.ts';
import { nameOf, own } from '../inv.ts';
import { chosen, inBundle, isBundle, shown } from '../../core/world/bundle.ts';
import { maxStack } from '../../core/world/containers.ts';
import { Count } from './count.ts';
import { shines, type It, type Menu } from '../../core/player/inventory.ts';

type Opt = { menu: () => Menu | null, S: () => number, changed: () => void, /** нажал мимо с пустыми руками */ close?: () => void, /** пустой рукой по пустому слоту (крафтер) — true: съедено */ poke?: (i: number) => boolean, tip?: (it: It | null, el: HTMLElement | null, x?: number, y?: number) => void };
let at = { x: 0, y: 0 };
const dragEl = () => $('ownDrag');
/** слоты и взятое — как сейчас */
export const handAt = (x: number, y: number) => { at = { x, y }; };
/** взятое — у пальца или мыши */
export function drawHand(h: It | null, S: number) { const d = dragEl(); if (!h) { d.hidden = true; return; }
  setIcon(d.querySelector('.ic'), nameOf(h), shines(h)); d.querySelector('b')!.innerHTML = decor(h); Object.assign(d.style, { transform: `translate(-50%,-50%) scale(${S})`, left: at.x + 'px', top: at.y + 'px' }); d.hidden = false; }
export function drawSlots(root: HTMLElement, m: Menu | null, S: number) {
  if (m) for (const el of root.querySelectorAll<HTMLElement>('[data-m]')) { const it = m.slots[+el.dataset.m!]?.get() ?? null; setIcon(el.querySelector('.ic'), it ? nameOf(it) : '', shines(it)); el.querySelector('b')!.innerHTML = decor(it); el.classList.toggle('full', !!it); }
  drawHand(m?.carried ?? null, S);
}
export function bindSlots(root: HTMLElement, o: Opt) {
  /** сколько предметов мешка можно выбрать */ const sees = (it: It | null) => isBundle(it) ? shown(inBundle(it!).length) : 0;
  type G = { x: number, y: number, el: HTMLElement | null, i: number, win: boolean, right: boolean, /** колесиком в творческом */ clone: boolean, mouse: boolean, mode: '' | 'done' | 'tip' | 'bag' | 'count' | 'spread' | 'carry', list: number[], timer?: any, cnt?: Count };
  let g: G | null = null, last = { i: -1, t: 0, took: false }, hover: HTMLElement | null = null;
  let trash: { id: number, t: number, marks: Set<number> } | null = null, wipe = 0; // палец на крестике и что отмечено; когда был первый тап
  const paint = () => { for (const el of root.querySelectorAll<HTMLElement>('[data-m]')) el.classList.toggle('del', !!trash && trash.marks.has(num(el))); };
  const slotAt = (x: number, y: number) => { const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-m]') ?? null; return el && root.contains(el) ? el : null; }, num = (el: HTMLElement | null) => el ? +el.dataset.m! : -1;
  const mark = (l: number[]) => { for (const el of root.querySelectorAll<HTMLElement>('[data-m]')) el.classList.toggle('hl', l.includes(+el.dataset.m!)); };
  const poke = (i: number) => { const m = o.menu()!; return !m.carried && !m.slots[i].get() && !!o.poke?.(i); };
  const addSpread = (x: number, y: number) => { const m = o.menu()!, i = num(slotAt(x, y)); if (i >= 0 && !g!.list.includes(i) && m.canDrag(i, g!.list.length, g!.clone)) { g!.list.push(i); mark(g!.list); } };
  root.addEventListener('pointerdown', e => {
    const m = o.menu(); if (!m) return; at = { x: e.clientX, y: e.clientY }; const el = (e.target as HTMLElement).closest<HTMLElement>('[data-m]'), i = num(el), mouse = e.pointerType === 'mouse', right = mouse && e.button === 2;
    if (trash) { e.preventDefault(); e.stopPropagation(); if (i >= 0 && (trash.marks.has(i) || !m.slots[i].clear && m.slots[i].get())) { if (!trash.marks.delete(i)) trash.marks.add(i); navigator.vibrate?.(10); paint(); } return; }
    if (!mouse && i >= 0 && m.slots[i].clear && !m.carried) { e.preventDefault(); e.stopPropagation(); if (g) { clearTimeout(g.timer); g = null; mark([]); } o.tip?.(null, null); root.setPointerCapture(e.pointerId); trash = { id: e.pointerId, t: e.timeStamp, marks: new Set() }; return; }
    if ((e.target as HTMLElement).closest('[data-act]')) return; if (g) { clearTimeout(g.timer); g.cnt?.end(); mark([]); }
    o.tip?.(null, null); e.preventDefault(); e.stopPropagation(); root.setPointerCapture(e.pointerId); const now = e.timeStamp; // время касания, а не обработки: на слабом телефоне кадр долгий
    g = { x: e.clientX, y: e.clientY, el, i, win: !!(e.target as HTMLElement).closest('.win'), right, clone: mouse && e.button === 1 && !own.survival, mouse, mode: '', list: [] };
    if (i < 0) return;
    if (mouse) {
      if (e.button === 1) { if (g.clone && m.carried) return; g.mode = 'done'; const it = m.slots[i].get(); if (it && g.clone) m.carried = { ...it, count: maxStack(it.id) }; } // CLONE: творческий, средняя кнопка — копия полной стопкой
      else if (e.shiftKey) { g.mode = 'done'; if (m.slots[i].clear) m.slots[i].clear!(); else m.quick(i); }
      else if (!m.carried) { g.mode = 'done'; if (!poke(i)) m.click(i, right); last = { i, t: now, took: true }; }
      else if (last.i === i && now - last.t < 250 && last.took && !right) { g.mode = 'done'; m.all(); last.i = -1; }
      if (g.mode) o.changed();
    } else if (last.i === i && now - last.t < 300 && !m.slots[i].result) { // второй тап: вернуть на место и перекинуть
      if (m.carried && last.took) m.click(i); g.mode = 'done'; m.quick(i); last.i = -1; o.changed();
    } else g.timer = setTimeout(() => { if (!g || g.mode) return; const it = m.slots[i].get(); if (it && !m.carried) { g.mode = 'tip'; last.i = -1; navigator.vibrate?.(10); o.tip?.(it, el); return; } g.mode = 'done'; navigator.vibrate?.(10); if (m.slots[i].result) m.quick(i); else if (!poke(i)) m.click(i, true); last.i = -1; o.changed(); }, 350);
  });
  root.addEventListener('pointermove', e => {
    at = { x: e.clientX, y: e.clientY }; const m = o.menu(); if (!m) return;
    if (m.carried) { const d = dragEl(); d.style.left = at.x + 'px'; d.style.top = at.y + 'px'; }
    if (e.pointerType === 'mouse') { const over = slotAt(e.clientX, e.clientY); if (over !== hover) chosen.i = -1; hover = over; const it = hover && !m.carried ? m.slots[num(hover)].get() : null; if (!g || g.mode === 'done') { mark(hover ? [num(hover)] : []); o.tip?.(it, hover, e.clientX, e.clientY - 8); } }
    if (!g || g.i < 0 || g.mode === 'done') return;
    if (g.mode === 'tip') { if (Math.hypot(e.clientX - g.x, e.clientY - g.y) <= 12) return; o.tip?.(null, null); const it = m.slots[g.i].get(); if (!it) { g.mode = 'done'; return; }
      if (m.slots[g.i].result) { g.mode = 'done'; m.quick(g.i); } else if (sees(it)) g.mode = 'bag'; else if (it.count > 1 && Math.abs(e.clientX - g.x) > Math.abs(e.clientY - g.y)) { const r = g.el!.getBoundingClientRect(); g.mode = 'count'; g.cnt = new Count(Math.ceil(it.count / 2), it.count, () => [r.left + r.width / 2, r.top - 10]); g.cnt.move(e.clientX); return; } else { m.click(g.i, true); g.mode = 'carry'; } if (g.mode !== 'bag') return o.changed(); }
    if (g.mode === 'bag') { const it = m.slots[g.i].get(); if (Math.abs(e.clientY - g.y) >= 44) { o.tip?.(null, null); m.click(g.i, true); g.mode = 'carry'; return o.changed(); } // увёл от строки — потащил выбранное
      const k = sees(it); chosen.i = ((Math.round((e.clientX - g.x) / 24) % k) + k) % k; return o.tip?.(it, g.el); }
    if (g.mode === 'count') { if (Math.abs(e.clientY - g.y) < 44) return g.cnt!.move(e.clientX); const n = g.cnt!.end(); if (n) m.grab(g.i, n); g.mode = n ? 'carry' : 'done'; return o.changed(); } // увёл от строки — потащил выбранное
    if (!g.mode && Math.hypot(e.clientX - g.x, e.clientY - g.y) > (g.mouse ? 4 : 9)) { clearTimeout(g.timer);
      if (m.carried) { g.mode = 'spread'; addSpread(g.x, g.y); } else if (m.slots[g.i].get()) { m.click(g.i); g.mode = 'carry'; o.changed(); } else g.mode = 'done'; }
    if (g.mode === 'spread') addSpread(e.clientX, e.clientY); else if (g.mode === 'carry') mark([num(slotAt(e.clientX, e.clientY))]);
  });
  const up = (e: PointerEvent) => {
    if (trash) { e.stopPropagation(); if (e.pointerId !== trash.id) return; const { t, marks } = trash, m = o.menu(); trash = null; paint(); if (!m || e.type === 'pointercancel') return;
      if (marks.size) { for (const i of marks) m.slots[i]?.set(null); wipe = 0; navigator.vibrate?.(20); return o.changed(); }
      if (e.timeStamp - t > 300) { wipe = 0; return; } if (wipe && t - wipe < 400) { wipe = 0; m.slots.find(s => s.clear)!.clear!(); navigator.vibrate?.(25); o.changed(); } else wipe = e.timeStamp; return; }
    if (!g) return; clearTimeout(g.timer); const G0 = g, m = o.menu(); g = null; mark([]); if (G0.mode === 'tip') { e.stopPropagation(); return o.tip?.(null, null); } if (!m) return; e.stopPropagation(); if (G0.mode === 'done') return;
    if (G0.mode === 'bag') { o.tip?.(null, null); if (e.type === 'pointercancel') chosen.i = -1; else m.click(G0.i, true); return o.changed(); }
    if (G0.mode === 'count') { const n = G0.cnt!.end(); if (e.type !== 'pointercancel' && n) m.grab(G0.i, n); return o.changed(); }
    if (e.type === 'pointercancel') return o.changed();
    if (G0.i < 0) { if (!G0.win) { if (m.carried) { m.out(G0.right); o.changed(); } else o.close?.(); } return; }
    if (G0.mode === 'spread') { m.drag(G0.list, G0.right, G0.clone); return o.changed(); } if (G0.clone) return; // колесиком щёлкнул на месте — ничего
    if (G0.mode === 'carry') { const el = slotAt(e.clientX, e.clientY), i = num(el); if (i >= 0) { if (i !== G0.i || !m.slots[i].result) m.click(i); if (m.carried && !m.slots[G0.i].get() && i !== G0.i) m.click(G0.i); } // занято другим — поменялись местами
      else if (!document.elementFromPoint(e.clientX, e.clientY)?.closest('.win')) m.out(); return o.changed(); }
    const had = !!m.carried; if (!poke(G0.i)) m.click(G0.i, G0.right); last = { i: G0.i, t: e.timeStamp, took: !had && !!m.carried }; o.changed();
  };
  root.addEventListener('wheel', e => { const m = o.menu(), i = num(hover), it = m && !m.carried && i >= 0 && hover && root.contains(hover) ? m.slots[i].get() : null, k = sees(it); if (!k) return; // BundleMouseActions
    e.preventDefault(); e.stopPropagation(); const c = Math.max(-1, chosen.i + Math.sign(e.deltaY)); chosen.i = c < 0 ? k - 1 : c % k; o.tip?.(it, hover, e.clientX, e.clientY - 8); }, { passive: false });
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up); root.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => { const m = o.menu(); if (!m || document.body.classList.contains('ghost') || !hover || !root.contains(hover) || (e.target as HTMLElement)?.tagName === 'INPUT') return; const i = num(hover);
    if (/^Digit[1-9]$/.test(e.code)) m.swap(i, +e.code[5] - 1); else if (e.code === 'KeyF') m.swap(i, 40); else if (e.code === 'KeyQ') m.toss(i, e.ctrlKey); else return;
    e.preventDefault(); e.stopImmediatePropagation(); o.changed(); }, { capture: true });
}
export const slotHtml = (i: number, x: number, y: number, bg = '') => `<div class="sl" data-m="${i}" style="left:${x}px;top:${y}px">${bg}<img class="ic" alt=""><b class="cnt"></b></div>`;
export const L = (k: string, d: string) => (mc.NAMES as Record<string, string>)[k] || d;
