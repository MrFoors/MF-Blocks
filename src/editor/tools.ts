import '../render/icons.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { own } from '../client/inv.ts';
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { st, store } from '../client/state.ts';
import { $, t, version } from '../client/text.ts';
import { controls, ghost, mark } from '../render/scene.ts';
import { world } from './edit.ts';
import { maxY } from '../render/chunks.ts';
import { hud } from '../client/ui/hotbar.ts';
import { rulerLine } from './ruler.ts';
import { endHolo, holo, selBar, showSel } from './selection.ts';
import { proj } from '../client/ui/projects.ts';
import { closePick, openPick } from './images.ts';

// ─── ИНТЕРФЕЙС ───────────────────────────────────────────────────────────
export const menu = $('menu'), TOOLS = ['brush','line','box','select','ruler','use','tinker','paint','image','struct','imp','exp']; // «Ставить» — это кисть (тап — один блок, провёл — кисть); «Ломать» — большая кнопка: переключение большой кнопкой / ПКМ
export const TI = {
  place:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 9v6M9 12h6"/>',
  brush:'<path d="M4 20c3 0 5-2 5-4.5 0-1.4-1.1-2.5-2.5-2.5S4 14 4 15.5z"/><path d="M8.5 13.5L19 3l2 2-10.5 10.5"/>',
  line:'<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M6.5 17.5l11-11"/>',
  box:'<path d="M4 7.5L12 3l8 4.5v9L12 21l-8-4.5z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  break:'<path d="M4 9a12 12 0 0 1 16 0"/><path d="M12 6.5V21"/>',
  tinker:'<path d="M14 4l6 6-3 3-6-6z"/><path d="M12.5 8.5L4 17l3 3 8.5-8.5"/><path d="M18 15v4M16 17h4"/>', // молоток с «+»: подогнать блок
  ruler:'<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  use:'<path d="M9 11V5a1.5 1.5 0 0 1 3 0v5"/><path d="M12 10V8.5a1.5 1.5 0 0 1 3 0V11"/><path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 15.5a1.5 1.5 0 0 1 2.5-1.7L9 16"/>',
  select:'<rect x="4" y="4" width="16" height="16" stroke-dasharray="3 3"/>',
  pick:'<path d="M14 4l6 6-2 2-6-6z"/><path d="M13 9l-8 8v3h3l8-8"/>',
  paint:'<path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2"/><path d="M20 4v5h-5M4 20v-5h5"/>',
  image:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 3 3 3-4 5 6"/>',
  struct:'<path d="M4 21V9l8-5 8 5v12z"/><path d="M10 21v-6h4v6M4 9h16"/>', // структура игры: хижина, иглу…
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  imp:'<path d="M12 3v11M7.5 9.5L12 14l4.5-4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>', // импорт схемы: в постройку
  exp:'<path d="M12 14V3M7.5 7.5L12 3l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>', // экспорт выделенного
};
$('tools').innerHTML = TOOLS.map((k, i) => `<button data-t="${k}"><svg viewBox="0 0 24 24">${TI[k]}</svg><span></span><kbd>${i < 10 ? (i + 1) % 10 : ''}</kbd></button>`).join('');
export const TOOLS_ICON = '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>'; // гаечный ключ
export let lastBuild = 'brush'; // к чему вернуться из «Ломать»
// окно инструментов растекается из 🔧 волнами и стекает обратно: форма — clip-path polygon, считается каждый кадр
export const toolsEl = $('tools');
export const morphSt = new WeakMap<HTMLElement, { p: number, raf: number }>(); // ход анимации каждого окна
export const clamp01 = x => Math.min(1, Math.max(0, x));
export const back = x => { const c = 1.4; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; }; // с перелётом, как жидкость
export function toolsShape(p: number, W: number, H: number, now: number) {
  const b = 46, hp = back(clamp01(p / .6)), wp = back(clamp01((p - .25) / .75)); // сперва вверх полосой, потом вширь
  const w = Math.min(W, b + (W - b) * wp), h = Math.min(H, b + (H - b) * hp);
  const A = 9 * Math.sin(Math.PI * clamp01(p)) ** 1.5, ph = now / 70, r = Math.min(18 + 5 * (1 - p), w / 2, h / 2);
  const top = H - h, pts: string[] = [], P = (x, y) => pts.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
  const arc = (cx, cy, a0) => { for (let i = 0; i <= 5; i++) { const a = a0 + i * Math.PI / 10; P(cx + r * Math.cos(a), cy + r * Math.sin(a)); } };
  arc(r, top + r, Math.PI);                                                          // левый верхний угол
  for (let x = r; x <= w - r; x += 7) P(x, top + A * Math.sin(x / 16 - ph) * Math.sin(Math.PI * (x - r) / Math.max(1, w - 2 * r))); // верхний край — волна
  arc(w - r, top + r, -Math.PI / 2);                                                 // правый верхний
  for (let y = top + r; y <= H - r; y += 7) P(w + A * Math.sin((H - y) / 16 - ph) * Math.sin(Math.PI * (y - top - r) / Math.max(1, h - 2 * r)), y); // правый край — волна
  arc(w - r, H - r, 0); arc(r, H - r, Math.PI / 2);                                  // нижние углы
  return `polygon(${pts.join(',')})`;
}
export function morph(el: HTMLElement, open: boolean, done?: () => void, from?: number) { // окно растекается из левого нижнего угла волной / стекает обратно
  const st = morphSt.get(el) || { p: 0, raf: 0 }; morphSt.set(el, st); cancelAnimationFrame(st.raf); if (from != null) st.p = from;
  const W = el.offsetWidth, H = el.offsetHeight, T = open ? 700 : 480, p0 = st.p, t0 = performance.now();
  const frame = (now: number) => {
    const k = clamp01((now - t0) / T);
    st.p = open ? p0 + (1 - p0) * k : p0 * (1 - (1 - (1 - k) ** 2)); // закрытие — с разгоном
    el.style.clipPath = toolsShape(st.p, W, H, now);
    if (k < 1) st.raf = requestAnimationFrame(frame);
    else if (!open) { el.classList.remove('closing'); el.style.clipPath = ''; done?.(); }
  };
  el.style.clipPath = toolsShape(st.p, W, H, t0); // сразу, чтобы не мелькнуло целое окно
  st.raf = requestAnimationFrame(frame);
}
export function morphTools(open: boolean) { morph(toolsEl, open, () => { if (chipPending) { chipPending = false; setTimeout(showChips, 80); } }); }
export function openTools() { toolsEl.classList.remove('closing'); toolsEl.classList.add('open'); morphTools(true); }
export function closeTools() {
  if (!toolsEl.classList.contains('open')) return;
  toolsEl.classList.replace('open', 'closing'); morphTools(false);
}
// кружки справа от 🔧: включённый инструмент (кроме «Ставить») и режим «Заменить»; тап — выключить
export let chipKey = '', chipT: ReturnType<typeof setTimeout>, chipPending = false;
export function showChips() {
  if (toolsEl.classList.contains('open') || toolsEl.classList.contains('closing')) { chipPending = true; return; } // сперва окно втянется в 🔧
  const list = [...(lastBuild !== 'brush' ? [['tool', lastBuild]] : []), ...(st.rep ? [['rep', 'paint']] : [])], key = list.map(c => c[1]).join();
  if (key === chipKey) return; chipKey = key;
  const el = $('chips'), want = new Set(list.map(([k, ic]) => k + ':' + ic)); clearTimeout(chipT);
  const gone = [...el.children as HTMLCollectionOf<HTMLElement>].filter(b => !want.has(b.dataset.id));
  gone.forEach(b => b.classList.add('gone'));                     // лишние кружки тают
  el.classList.toggle('on', list.length > 0); el.style.maxWidth = list.length * 41 + 'px'; // таблетка плавно тянется / сжимается
  const build = () => {
    const have = new Set([...el.children as HTMLCollectionOf<HTMLElement>].filter(b => !b.classList.contains('gone')).map(b => b.dataset.id));
    el.innerHTML = list.map(([k, ic]) => `<button data-c="${k}" data-id="${k}:${ic}"${have.has(k + ':' + ic) ? ' class="stay"' : ''} aria-label="${esc(t(ic))}"><svg viewBox="0 0 24 24">${TI[ic]}</svg></button>`).join('');
  };
  if (gone.length) chipT = setTimeout(build, 280); else build();  // оставшиеся не появляются заново (.stay)
}
$('chips').onclick = e => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('[data-c]'); if (!c) return;
  if (c.dataset.c === 'tool') setTool('brush'); else { st.rep = false; toast(t('paint') + ' ✗'); ui(); }
};
$('toolB').onclick = () => toolsEl.classList.contains('open') ? closeTools() : openTools();
// любое касание вне окна только закрывает его — блок не ставится, кнопка не нажимается
addEventListener('pointerdown', e => {
  const pick = $('imgPick'), on = toolsEl.classList.contains('open') || pick.classList.contains('open'), tg = e.target as Node;
  if (!on || pick.contains(tg) || (toolsEl.contains(tg) && !pick.classList.contains('open')) || $('toolB').contains(tg)) return;
  closePick(); closeTools(); e.stopPropagation(); e.preventDefault();
  const eat = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; // и click от этого же касания
  addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 600);
}, { capture: true });
$('modeB').onclick = () => setTool(st.tool === 'break' ? lastBuild : 'break');
$('cutB').onclick = () => { // колба выпадает прямо под кнопкой
  const w = $('cutW'), r = $('cutB').getBoundingClientRect(); w.style.left = r.left + r.width / 2 - 17 + 'px'; w.style.top = r.bottom + 8 + 'px'; w.hidden = !w.hidden; menu.hidden = true;
};
$('tools').onclick = e => { const b = (e.target as HTMLInputElement).closest('button'); if (!b) return;
  if (b.dataset.t === 'image') return openPick(b); // картинка — не инструмент: из кнопки растекается окошко «Ссылка / Файлы»
  if (b.dataset.t === 'imp') { closeTools(); $('file').click(); return; } // импорт — сразу к файлу: схема встанет голограммой
  if (b.dataset.t === 'paint') { st.rep = !st.rep; toast(t('paint') + (st.rep ? ' ✓' : ' ✗')); mark.visible = false; if (st.rep && /break|pick|tinker/.test(st.tool)) setTool('brush'); else ui(); } else { if (/break|pick|tinker/.test(b.dataset.t)) st.rep = false; setTool(b.dataset.t); } closeTools(); };
export function setTool(k) { st.tool = k; if (!/break|pick/.test(k)) lastBuild = k; ghost.visible = mark.visible = false; toast(t(k)); if (k === 'tinker') toast(t(k) + ' — ' + t('tinkerH')); if (k !== 'select' && k !== 'exp') { st.sel = null; showSel(); } if (k !== 'select') endHolo(); if (k === 'exp' && !st.sel?.b) toast(t('exp') + ' — ' + t('firstCorner')); if (k !== 'ruler') { st.ruler = null; rulerLine.visible = false; $('rulerL').hidden = true; } else if (!holo) toast(t(k) + ' — ' + t('firstCorner')); ui(); }
export function used(n) { st.recent = [n, ...st.recent.filter(x => x !== n)].slice(0, 12); store.set('mfb-recent', JSON.stringify(st.recent)); }
export let toastT, uiT;
export function toast(s) { const el = $('toast'); el.textContent = s; el.style.opacity = '1'; clearTimeout(toastT); toastT = setTimeout(() => el.style.opacity = '0', 2200); }
export function ui() {
  for (const b of $('tools').children as HTMLCollectionOf<HTMLElement>) { b.querySelector('span').textContent = b.title = t(b.dataset.t); b.setAttribute('aria-label', b.title); b.classList.toggle('on', b.dataset.t === 'paint' ? st.rep : b.dataset.t === 'brush' ? /brush|break/.test(st.tool) : b.dataset.t === st.tool); }
  hud(); selBar();
  $('toolB').firstElementChild.innerHTML = TOOLS_ICON; showChips();
  $('modeB').firstElementChild.innerHTML = st.tool === 'break' ? TI.break : TI.place; $('modeB').classList.toggle('brk', st.tool === 'break');
  if ($('curName').dataset.n !== st.cur) { // название над хотбаром на 2 секунды, как в игре
    if (mc.blockOf(st.cur)) mc.warm(mc.blockOf(st.cur));
    const el = $('curName'); el.dataset.n = st.cur; el.textContent = st.cur ? mc.nameOf(st.cur) : ''; el.style.opacity = st.cur ? '1' : '0';
    clearTimeout(uiT); uiT = setTimeout(() => el.style.opacity = '0', 2000);
  }
  $('cnt').textContent = world.size + ' ' + t('n');
  $('hint').textContent = world.size ? '' : t('hint');
  { const all = st.cutY === Infinity, f = all || !maxY ? 1 : Math.min(1, st.cutY / maxY), v = all ? t('all') : String(st.cutY);
    $('cutB').title = t('cut') + ': ' + v; $('cutB').classList.toggle('on', !all); $('cutV').textContent = v; $('cutW').setAttribute('aria-valuenow', v);
    $('cutF').style.height = f * 100 + '%'; }
  for (const [id, k] of [['newB', 'new'], ['saveB', 'save'], ['projB', 'projs'], ['soloB', 'toTitle'], ['setB', 'set']]) { $(id).title = t(k); $(id).setAttribute('aria-label', t(k)); } // меню — только иконки, название — подсказкой
  $('genGo').textContent = t('genGo'); $('genHint').textContent = t('genTap'); $('genReadyT').textContent = t('genReady'); $('walkB').title = t('walk'); $('title').textContent = proj?.name || 'MF-Blocks'; 
  for (const id of ['undo','redo']) $(id).style.opacity = (id === 'undo' ? st.undoN : st.redoN) ? '1' : '.4';
  document.documentElement.lang = st.lang;
}
export const esc = s => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
own.ui = () => ui(); // инвентарь поменялся — хотбар
