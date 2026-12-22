import './hotbar.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../../core/assets/mc.ts';
import { st, store } from '../state.ts';
import { $ } from '../text.ts';
import { saveBar } from '../../editor/edit.ts';
import { setIcon } from '../../render/icons.ts';
export { setIcon };
import { menu, ui } from '../../editor/tools.ts';
import { G, decor } from './hotbar.ts';
import { DYES } from '../../core/world/gen/items.ts';
import { unpackItems, type Stack } from '../../core/world/containers.ts';
import { gfx } from '../../render/scene.ts';
import { damageOf, maxDamage } from '../../core/player/gear.ts';
import type { It } from '../../core/player/inventory.ts';

// ─── ИНВЕНТАРЬ КАК В ТВОРЧЕСКОМ ─────────────────────────────────────────
// окно 195×136, сетка 9×5 с шагом 18 от (9,18), хотбар на y=112, полоса прокрутки x=175.
// Вкладки как в игре: сверху 5 (блоки) и поиск справа, снизу 6 (инструменты, бой, еда, ингредиенты, яйца призыва, оператор)
export const inv = $('inv'), box = $('invBox'), SEARCH = mc.TABS.length, INVT = SEARCH + 1; // INVT — «Инвентарь выживания» (ownwin.ts)
/** свой инвентарь: own — в выживании вместо творческого окна; tab — нарисовать вкладку поверх окна (null — ушли с неё) */
export const invHook: { own?: () => boolean, tab?: (root: HTMLElement | null, scale: () => number) => void } = {};

export let invTab = Math.min(+store.get('mfb-tab') || 0, INVT), pos = 0, list = [], carried = null, S = 2, g = null;
const TOP = mc.TABS.filter(t => !t.bottom).length; // вкладок сверху
export const bottom = (i: number) => i === INVT || i < SEARCH && !!mc.TABS[i].bottom;
// как в игре: поиск — у правого края сверху; «Инструменты оператора» прижаты вправо снизу (правее в игре — инвентарь выживания), с зазором после яиц призыва
export const tabX = i => i >= SEARCH ? 195 - 27 + 1 : mc.TABS[i]?.id === 'op' ? 195 - 27 * 2 + 1 : 27 * (bottom(i) ? i - TOP : i);
const tabNo = (i: number) => i >= SEARCH ? 7 : (bottom(i) ? i - TOP : i) + 1; // номер картинки вкладки (tab_top_/tab_bottom_N)
export const rows = () => Math.max(0, Math.ceil(list.length / 9) - 5);
export const clampPos = v => Math.min(rows(), Math.max(0, v));
// плавная прокрутка: pos — в рядах (дробный); после свайпа — инерция, в конце — доводка до целого ряда
export let vel = 0, goal = null, raf = 0;
export function scrollStep() {
  raf = 0;
  if (goal != null) { pos += (goal - pos) * .3; if (Math.abs(goal - pos) < .01) { pos = goal; goal = null; } }
  else if (Math.abs(vel) > .005) { pos += vel; vel *= .93; if (clampPos(pos) !== pos) { pos = clampPos(pos); vel = 0; } }
  else { vel = 0; if (Math.round(pos) === pos) return fillInv(); goal = Math.round(pos); }
  fillInv(); raf = requestAnimationFrame(scrollStep);
}
export const scrollAnim = () => { if (!raf) raf = requestAnimationFrame(scrollStep); };
export const stopScroll = () => { cancelAnimationFrame(raf); raf = 0; vel = 0; goal = null; };
export function invList() {
  if (invTab === INVT) return [];
  if (invTab !== SEARCH) return mc.tabItems(mc.TABS[invTab]);
  const q = ($<HTMLInputElement>('q')?.value || '').trim().toLowerCase();
  return mc.PALETTE.filter(n => !q || n.includes(q.replace(/ /g, '_')) || mc.nameOf(n).toLowerCase().includes(q));
}
export function openInv() { if (invHook.own?.()) return; mc.loadTips(); menu.hidden = true; inv.hidden = false; layoutInv(); renderInv(); if (!mc.PAINTINGS) mc.loadPaintings().then(() => { if (!inv.hidden) renderInv(); }).catch(() => {}); } // картины во вкладках — каждая отдельно, когда список загрузится
// размер и место окна — при повороте и смене высоты окна (клавиатура) только это, без пересборки (иначе мигает)
export function layoutInv() {
  S = Math.min((innerWidth - 12) / 195, (innerHeight - 24) / 196); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S))); // масштаб интерфейса, как в игре: не больше, чем влезает // окно 136 + вкладки сверху и снизу по 28 + чуть воздуха S = DESK.matches ? Math.max(1, Math.min(4, Math.floor(S))) : Math.max(1, Math.floor(S * devicePixelRatio)) / devicePixelRatio;
  box.style.transform = `scale(${S})`;
  const dp = v => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; // ровно по точкам экрана — без полупикселей
  box.style.left = dp((innerWidth - 195 * S) / 2); box.style.top = dp((innerHeight - 136 * S) / 2);
}
export function closeInv() { if (invTab === INVT) invHook.tab?.(null, () => S); hover = null; hideTip(); inv.hidden = true; carried = null; $('drag').hidden = true; g = null; stopScroll(); ui(); }
export let renderTok = 0;
// окно собирается один раз (и заново — при смене темы, языка, ресурспака): в стороне, ждём все картинки, включая картинки
// выбранных вкладок и оба фона, и только потом показываем — без мигания. Дальше смена вкладки и открытие — в том же кадре,
// как в игре: меняются только картинки вкладок, фон и предметы (раньше окно пересобиралось и ждало картинки — до 0,1 с)
let built = '';
const tabSprite = (i: number, sel: boolean) => G(`sprites/container/creative_inventory/tab_${bottom(i) ? 'bottom' : 'top'}_${sel ? '' : 'un'}selected_${tabNo(i)}`);
const bgOf = (search: boolean) => G('container/creative_inventory/tab_' + (invTab === INVT ? 'inventory' : search ? 'item_search' : 'items'));
const tabTitle = (i: number) => i === INVT ? '' : i === SEARCH ? mc.NAMES['itemGroup.search'] || 'Search' : mc.NAMES['itemGroup.' + mc.TABS[i].key] || mc.TABS[i].id;
const searchIcon = () => `<img class="i px" style="left:7px;top:11px;width:12px;height:12px" src="${G('sprites/icon/search')}" alt="">`;
export async function renderInv() {
  const key = st.dark + '|' + tabTitle(SEARCH) + '|' + mc.packId;
  if (built === key && box.querySelector('#gin')) { applyTab(); list = invList(); pos = clampPos(pos); return fillInv(); }
  const my = ++renderTok;
  // невыбранные вкладки — под фоном окна, выбранная (#tabSel) — над ним, как в игре
  const tabHtml = (i: number) => `<div class="tab${bottom(i) ? ' bot' : ''}" data-tab="${i}" style="left:${tabX(i)}px;top:${bottom(i) ? 132 : -28}px"><img class="t px" src="${tabSprite(i, false)}" alt="">` +
    (i < SEARCH ? `<img class="i" data-icon="${mc.TABS[i].icon}" alt="">` : i === INVT ? '<img class="i" data-icon="chest" alt="">' : searchIcon()) + '</div>';
  const tpl = document.createElement('div');
  tpl.innerHTML = Array.from({ length: SEARCH + 2 }, (_, i) => tabHtml(i)).join('') +
    `<div class="bgw"><img class="px" alt=""></div><div class="tab" id="tabSel"><img class="t px" alt=""><img class="i" alt=""></div>` +
    `<input id="q" autocomplete="off" spellcheck="false" hidden><div id="invTitle"></div>` +
    // 6 рядов ячеек (5 видно + 1 при прокрутке); рамка ячейки вырезана из той же текстуры окна — едет вместе с блоком
    `<div id="gclip"><div id="gin">` +
    Array.from({ length: 54 }, (_, i) => `<div class="sl" data-g="${i}" style="left:${i % 9 * 18}px;top:${(i / 9 | 0) * 18}px"><img alt=""></div>`).join('') + '</div></div>' +
    Array.from({ length: 9 }, (_, i) => `<div class="sl" data-h="${i}" style="left:${9 + i * 18}px;top:112px"><img alt=""></div>`).join('') +
    `<img id="scroller" class="px" alt=""><div id="cinv" class="win" hidden></div>`;
  for (const im of tpl.querySelectorAll<HTMLImageElement>('[data-icon]')) setIcon(im, im.dataset.icon);
  const q = $<HTMLInputElement>('q'); if (q) tpl.querySelector<HTMLInputElement>('#q').value = q.value; // текст поиска — как был
  applyTab(tpl); list = invList(); pos = clampPos(pos); fillInv(tpl);
  const pre = [...Array.from({ length: SEARCH + 2 }, (_, i) => tabSprite(i, true)), bgOf(true), bgOf(false), G('sprites/icon/search'),
    G('sprites/container/creative_inventory/scroller'), G('sprites/container/creative_inventory/scroller_disabled')].map(u => { const im = new Image(); im.src = u; return im; });
  await Promise.all([...tpl.querySelectorAll('img'), ...pre].map(im => im.getAttribute('src') ? im.decode().catch(() => {}) : null));
  if (my !== renderTok) return; // пока ждали — уже собрали заново
  box.replaceChildren(...tpl.childNodes); built = key; if (invTab === INVT) invHook.tab?.($('cinv'), () => S);
  const qi = $<HTMLInputElement>('q'); qi.oninput = () => { stopScroll(); pos = 0; list = invList(); fillInv(); };
  qi.onkeydown = e => { if (e.key === 'Enter') qi.blur(); }; // Enter («→» на клавиатуре) — готово: курсор убираем
}
/** вкладка invTab: выбранная — поверх фона, остальные — под ним; фон и заголовок — её */
function applyTab(root: ParentNode = box) {
  const search = invTab === SEARCH, r = (sel: string) => root.querySelector<HTMLElement>(sel);
  for (const el of root.querySelectorAll<HTMLElement>('.tab[data-tab]:not(#tabSel)')) el.hidden = +el.dataset.tab === invTab;
  const ts = r('#tabSel'), [t, ic] = ts.children as unknown as HTMLImageElement[];
  ts.className = 'tab' + (bottom(invTab) ? ' bot' : ''); ts.dataset.tab = String(invTab);
  ts.style.left = tabX(invTab) + 'px'; ts.style.top = (bottom(invTab) ? 132 : -28) + 'px';
  const ts2 = tabSprite(invTab, true); if (t.getAttribute('src') !== ts2) t.src = ts2;
  if (search) { if (!ic.classList.contains('px')) ic.outerHTML = searchIcon(); }
  else { if (ic.classList.contains('px')) { const n = document.createElement('img'); n.className = 'i'; n.alt = ''; ic.replaceWith(n); } setIcon(ts.children[1], invTab === INVT ? 'chest' : mc.TABS[invTab].icon); }
  const bg = r('.bgw img') as HTMLImageElement, b = bgOf(search); if (bg.getAttribute('src') !== b) bg.src = b;
  r('#gin').style.setProperty('--slot', `url('${b}')`);
  const isOwn = invTab === INVT; for (const el of root.querySelectorAll<HTMLElement>('#gclip,#scroller,[data-h]')) el.hidden = isOwn; r('#cinv').hidden = !isOwn; // своя вкладка — без сетки предметов
  if (root === box) invHook.tab?.(isOwn ? r('#cinv') : null, () => S);
  const q = r('#q') as HTMLInputElement, ti = r('#invTitle');
  q.hidden = !search; ti.hidden = search; ti.textContent = tabTitle(invTab);
  if (!search && document.activeElement === q) q.blur();
}
export function fillInv(root: HTMLElement = box) {
  const gin = root.querySelector<HTMLElement>('#gin'); if (!gin) return;
  const base = Math.floor(pos);
  gin.style.transform = `translateY(${-(pos - base) * 18}px)`;
  for (const el of root.querySelectorAll<HTMLElement>('[data-g]')) setIcon(el.firstChild, list[base * 9 + +el.dataset.g]);
  for (const el of root.querySelectorAll<HTMLElement>('[data-h]')) setIcon(el.firstChild, st.hotbar[+el.dataset.h]);
  const sc = root.querySelector<HTMLImageElement>('#scroller'), m = rows(), src = G('sprites/container/creative_inventory/scroller' + (m ? '' : '_disabled'));
  if (sc.getAttribute('src') !== src) sc.src = src;
  sc.style.top = 18 + (m ? (112 - 15) * pos / m : 0) + 'px';
}
// название блока: палец — над слотом (иначе палец закрывает), мышь — над курсором
const tip = $('tip'); let tipKey = '';
const nameIn = (e: Stack) => mc.fromComp(e.id.replace(/^minecraft:/, ''), e.components ?? null);
/** что внутри шалкера — сеткой, каждая стопка на своём месте, рамка цвета шалкера (решено пользователем 2026-12-22: как в моде ShulkerBoxTooltip — своё по идее, без его кода) */
function boxHtml(n: string, items: Stack[], s: number) {
  const rows = Math.max(3, Math.ceil((Math.max(...items.map(e => e.Slot)) + 1) / 9)), at = new Map(items.map(e => [e.Slot, e])), dye = DYES[mc.baseOf(n).replace(/_?shulker_box$/, '') + '_dye'], k = Math.min(s, (innerWidth - 16 - 8 * s) / 170);
  return `<div class="shIn" style="width:${170 * k}px;height:${(rows * 18 + 8) * k}px"><div style="width:170px;height:${rows * 18 + 8}px;transform:scale(${k});background-color:#${(dye?.[0] ?? 0x976797).toString(16).padStart(6, '0')}">` +
    Array.from({ length: rows * 9 }, (_, i) => `<div class="sl" style="left:${5 + i % 9 * 18}px;top:${5 + Math.floor(i / 9) * 18}px"><img class="ic" data-in="${i}" alt=""><b class="cnt">${decor(at.get(i) as It | undefined)}</b></div>`).join('') + '</div></div>';
}
export const hideTip = () => { tip.hidden = true; };
function showTip(el: HTMLElement | null, x?: number, y?: number) {
  tipFor(itemOf(el), el, x, y);
}
/** подсказка предмета n у слота el (или в точке x, y) */
export function tipFor(n: string | null, el: HTMLElement | null, x?: number, y?: number, s = S, it?: It | null) {
  if (!n || !el) return hideTip(); const S = s;
  const esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), rec: mc.Tip[] = mc.TIPS[n] || mc.TIPS[mc.baseOf(n)] || [[{ t: mc.nameOf(n) }]], lines = mc.itemTip(rec, it ?? {}, it ? maxDamage(it) - damageOf(it) : 0, it ? maxDamage(it) : 0); // как в игре: под названием — отделка, «Применяется к», эффекты, чары…
  const inside = unpackItems(it?.components), key = inside ? n + JSON.stringify(it) + S : ''; if (!key || key !== tipKey || tip.hidden) { // мышь водит по тому же шалкеру — не пересобирать
  tip.innerHTML = lines.map(l => `<div>${l.map(p => `<span style="color:${p.c != null ? '#' + p.c.toString(16).padStart(6, '0') : '#fff'}${p.i ? ';font-style:italic' : ''}">${esc(p.t)}</span>`).join('') || '&nbsp;'}</div>`).join('') + (inside ? boxHtml(n, inside, S) : '');
    if (inside) for (const e of inside) { const im = tip.querySelector(`[data-in="${e.Slot}"]`); if (im) setIcon(im, nameIn(e)); } } tipKey = key;
  Object.assign(tip.style, { fontSize: 8 * S + 'px', lineHeight: 9 * S + 'px', padding: `${2 * S}px ${3 * S}px`, borderWidth: S + 'px' });
  const r = el.getBoundingClientRect();
  tip.style.left = Math.min(innerWidth - 4, Math.max(4, x ?? r.left + r.width / 2)) + 'px'; tip.style.top = (y ?? r.top) - 4 * S + 'px';
  tip.hidden = false;
  if (tip.offsetWidth > innerWidth - 8) { const k = (innerWidth - 8) / tip.offsetWidth; tip.style.fontSize = 8 * S * k + 'px'; } // длинная строка — мельче
  const h = tip.offsetHeight; if (parseFloat(tip.style.top) < h + 4) { tip.style.top = h + 4 + 'px'; // сверху не влезла — сбоку от слота, чтобы палец не закрывал
    if (x == null) { const w = tip.offsetWidth / 2, g = 6 * S; tip.style.left = (r.right + g + 2 * w < innerWidth ? r.right + g + w : r.left - g - w) + 'px'; } }
  const w = tip.offsetWidth / 2, l = parseFloat(tip.style.left); // не за краем экрана
  if (l - w < 4) tip.style.left = 4 + w + 'px'; else if (l + w > innerWidth - 4) tip.style.left = innerWidth - 4 - w + 'px';
}
export function showDrag(n, x, y) { const d = $('drag'); if (!n) { d.hidden = true; return; } setIcon(d, n); d.style.width = d.style.height = 16 * S + 'px'; d.style.left = x + 'px'; d.style.top = y + 'px'; d.hidden = false; }
export const itemOf = el => el?.dataset.g != null ? list[Math.floor(pos) * 9 + +el.dataset.g] : el?.dataset.h != null ? st.hotbar[+el.dataset.h] : null;
inv.addEventListener('pointerdown', e => {
  if (!box.contains(e.target as Node) && e.target === inv) { g = { out: true }; return; }
  if ((e.target as HTMLInputElement).id === 'q') return;
  ($('q') as HTMLInputElement)?.blur(); // тап мимо поля — закончил писать (иначе фокус остаётся, и клавиатура выскакивает снова)
  stopScroll(); // тап во время инерции — остановить, как в телефоне
  const t = (e.target as HTMLInputElement).closest<HTMLElement>('[data-g],[data-h],[data-tab]') || ((e.target as HTMLInputElement).id === 'scroller' ? e.target as HTMLElement : null);
  g = { x: e.clientX, y: e.clientY, t, pos0: pos, mode: null, lt: performance.now(), v: 0 };
  if (t?.dataset.g != null || t?.dataset.h != null) showTip(t); else hideTip();
  const bx = box.getBoundingClientRect(), nx = (e.clientX - bx.left) / S, ny = (e.clientY - bx.top) / S;
  if (nx > 172 && ny > 16 && ny < 132) g.mode = 'bar';
  if (e.pointerType === 'mouse' && e.button === 0 && (t?.dataset.g != null || t?.dataset.h != null)) mouseDown(e, t); // мышью — как в игре: взять при нажатии
  if (t?.dataset.g != null || t?.dataset.h != null) g.timer = setTimeout(() => { // долгое нажатие — тащить предмет
    const n = itemOf(t); if (g && !g.mode && n) { g.mode = 'drag'; g.item = n; navigator.vibrate?.(10); }
  }, 280);
  inv.setPointerCapture(e.pointerId); e.preventDefault();
});
// мышь, как в игре: нажал — взял (из хотбара — снял со слота), нажал на слот хотбара со взятым — положил (там что-то было — оно теперь в руке),
// во вкладку — выбросил; отпустил над другим слотом — сразу туда (перетаскивание); Shift — из вкладки в свободный слот / убрать из хотбара
const key = (t: HTMLElement) => t.dataset.h != null ? 'h' + t.dataset.h : 'g' + (Math.floor(pos) * 9 + +t.dataset.g);
function mouseDown(e: PointerEvent, t: HTMLElement) {
  g.mode = 'mouse'; hideTip();
  const h = t.dataset.h != null ? +t.dataset.h : null;
  if (e.shiftKey && !carried) { if (h != null) st.hotbar[h] = ''; else { const n = itemOf(t), i = st.hotbar.findIndex(x => !x); if (n && i >= 0) st.hotbar[i] = n; else carried = n; } }
  else if (carried) { if (h != null) { const old = st.hotbar[h]; st.hotbar[h] = carried; carried = old || null; } else carried = null; }
  else { carried = itemOf(t) || null; if (h != null) st.hotbar[h] = ''; g.from = key(t); g.fromH = h; }
  saveBar(); showDrag(carried, e.clientX, e.clientY); fillInv();
}
function mouseUp(e: PointerEvent, G0: any) {
  const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-g],[data-h]');
  if (!G0.from || !carried || !to || key(to) === G0.from) return; // отпустил там же — предмет остаётся в руке
  if (to.dataset.h != null) { const i = +to.dataset.h, old = st.hotbar[i]; st.hotbar[i] = carried; carried = null; if (old && G0.fromH != null) st.hotbar[G0.fromH] = old; else if (old) carried = old; } // хотбар ↔ хотбар — поменять местами
  else carried = null; // во вкладку — выбросить
  saveBar(); showDrag(carried, e.clientX, e.clientY); fillInv();
}
inv.addEventListener('pointermove', e => {
  if (carried && (!g?.mode || g.mode === 'mouse')) showDrag(carried, e.clientX, e.clientY);
  if (e.pointerType === 'mouse') hover = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-g],[data-h]') || null;
  if (!g && e.pointerType === 'mouse') hover ? showTip(hover, e.clientX, e.clientY - 8) : hideTip(); // мышь — наведение
  if (!g || g.out) return;
  g.lx = e.clientX; g.ly = e.clientY;
  const dy = e.clientY - g.y;
  if (g.mode === 'drag' && !g.moved) { if (Math.hypot(e.clientX - g.x, dy) <= 8) return; g.moved = true; } // палец держит на месте — читает подсказку
  if (g.mode) hideTip(); // прокрутка или перетаскивание — подсказка мешает
  if (g.mode === 'drag') return showDrag(g.item, e.clientX, e.clientY);
  if (g.mode === 'bar') { const r = box.getBoundingClientRect(); pos = Math.min(1, Math.max(0, ((e.clientY - r.top) / S - 18 - 7.5) / 97)) * rows(); return fillInv(); }
  if (!g.mode && Math.hypot(e.clientX - g.x, dy) > 8) { clearTimeout(g.timer); g.mode = 'scroll'; g.y = e.clientY; g.pos0 = pos; return; }
  if (g.mode === 'scroll') { // палец тащит ряды 1:1, скорость — для инерции
    const now = performance.now(), np = clampPos(g.pos0 - dy / (18 * S));
    g.v = g.v * .5 + (np - pos) / Math.max(1, now - g.lt) * 16.7 * .5; g.lt = now; pos = np; fillInv();
  }
});
inv.addEventListener('pointerup', e => {
  if (!g) return; clearTimeout(g.timer);
  const G0 = g; g = null; if (e.pointerType !== 'mouse') hideTip(); // палец отпустил — убрать
  if (G0.out) return e.target === inv && closeInv();
  if (G0.mode === 'drag' && !G0.moved) return; // только читал
  if (G0.mode === 'drag') { // отпустил над слотом хотбара — кладём; вынес из хотбара — убираем
    const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-h]');
    const from = G0.t.dataset.h != null ? +G0.t.dataset.h : null;
    if (to) { const i = +to.dataset.h; if (from != null) [st.hotbar[i], st.hotbar[from]] = [G0.item, st.hotbar[i]]; else st.hotbar[i] = G0.item; }
    else if (from != null) st.hotbar[from] = '';
    showDrag(carried, e.clientX, e.clientY); saveBar(); return fillInv();
  }
  if (G0.mode === 'scroll') { vel = performance.now() - G0.lt > 80 ? 0 : G0.v; return scrollAnim(); } // палец остановился перед отпусканием — без инерции
  if (G0.mode === 'bar') return scrollAnim();
  if (G0.mode === 'mouse') return mouseUp(e, G0);
  if (G0.mode) return;
  const t = G0.t;
  if (t?.dataset.tab != null) { if (+t.dataset.tab === invTab) return; invTab = +t.dataset.tab; store.set('mfb-tab', invTab); stopScroll(); pos = 0; renderInv(); // уже собрано — в этом же кадре
    if (invTab === SEARCH && e.pointerType === 'mouse') $<HTMLInputElement>('q')?.focus(); return; } // на ПК, как в игре: сразу печатать в поиск (на телефоне клавиатура не выскакивает сама)
  if (e.shiftKey && !carried && (t?.dataset.g != null || t?.dataset.h != null)) { // Shift + клик, как в игре: из хотбара — убрать; из вкладки — в свободный слот хотбара (нет свободного — в руку, как обычно)
    if (t.dataset.h != null) { st.hotbar[+t.dataset.h] = ''; saveBar(); return fillInv(); }
    const n = itemOf(t), i = st.hotbar.findIndex(x => !x);
    if (n && i >= 0) { st.hotbar[i] = n; saveBar(); return fillInv(); }
  }
  if (t?.dataset.g != null) carried = carried ? null : itemOf(t) || null; // взять / выбросить взятое
  else if (t?.dataset.h != null) { const i = +t.dataset.h, old = st.hotbar[i]; st.hotbar[i] = carried || ''; carried = old || null; saveBar(); }
  showDrag(carried, e.clientX, e.clientY); fillInv();
});
inv.addEventListener('wheel', e => { goal = clampPos(Math.round(goal ?? pos) + Math.sign(e.deltaY)); vel = 0; scrollAnim(); }, { passive: true });
$('more').onclick = openInv;
// клавиши 1–9 при открытом инвентаре — как в игре: предмет под курсором в этот слот хотбара (над хотбаром — поменять слоты местами).
// Раньше цифры при открытом инвентаре переключали инструменты редактора
let hover: HTMLElement | null = null;
addEventListener('keydown', e => {
  if (inv.hidden || !/^Digit[1-9]$/.test(e.code) || (e.target as HTMLElement)?.tagName === 'INPUT') return;
  e.preventDefault(); e.stopImmediatePropagation();
  const i = +e.code[5] - 1; if (!hover) return;
  if (hover.dataset.h != null) { const h = +hover.dataset.h; [st.hotbar[i], st.hotbar[h]] = [st.hotbar[h], st.hotbar[i]]; }
  else { const n = itemOf(hover); if (!n) return; st.hotbar[i] = n; }
  saveBar(); fillInv();
}, { capture: true });
