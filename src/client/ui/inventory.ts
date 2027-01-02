import { cap } from './scale.ts';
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
import { FULL, chosen, inBundle, isBundle, shown, weight } from '../../core/world/bundle.ts';
import { maxStack, unpackItems, type Stack } from '../../core/world/containers.ts';
import { damageOf, maxDamage } from '../../core/player/gear.ts';
import { Menu, creativePick, invSlot, shines, type It } from '../../core/player/inventory.ts';
import { fromName, own, pinv, toBar, toss } from '../inv.ts';
import { Count } from './count.ts';
import { fxShow } from './fxList.ts';
import { me } from '../item/item.ts';
import { drawHand, handAt } from './slots.ts';

// ─── ИНВЕНТАРЬ КАК В ТВОРЧЕСКОМ ─────────────────────────────────────────
// окно 195×136, сетка 9×5 с шагом 18 от (9,18), хотбар на y=112, полоса прокрутки x=175.
// Вкладки как в игре: сверху 5 (блоки) и поиск справа, снизу 6 (инструменты, бой, еда, ингредиенты, яйца призыва, оператор)
export const inv = $('inv'), box = $('invBox'), SEARCH = mc.TABS.length, INVT = SEARCH + 1; // INVT — «Инвентарь выживания» (ownwin.ts)
/** свой инвентарь: own — в выживании вместо творческого окна; tab — нарисовать вкладку поверх окна (null — ушли с неё) */
/** взятое в творческом окне и слоты хотбара — те же правила, что в игре (Menu.click); во вкладку «сундук» взятое переходит вместе (ownwin.ts) */
export const hand = new Menu(pinv, Array.from({ length: 9 }, (_, i) => invSlot(pinv, i)), () => [], it => own.drop(it));
export const invHook: { own?: () => boolean, tab?: (root: HTMLElement | null, scale: () => number) => void } = {};

export let invTab = Math.min(+store.get('mfb-tab') || 0, INVT), pos = 0, list = [], S = 2, g = null;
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
const words = (n: string) => (mc.nameOf(n) + '\n' + (mc.TIPS[n] ?? []).map(l => l.map(p => p.t).join('')).join('\n')).toLowerCase();
export function invList() {
  if (invTab === INVT) return [];
  if (invTab !== SEARCH) return mc.tabItems(mc.TABS[invTab]);
  const q = ($<HTMLInputElement>('q')?.value || '').trim().toLowerCase();
  // как в игре (SessionSearchTrees): всё из всех вкладок по порядку — каждое зелье, стрела и книга, — и ищет по всей подсказке, а не только по названию. По английскому имени — сверх игры
  const all = mc.searchItems(); return q ? all.filter(n => n.includes(q.replace(/ /g, '_')) || words(n).includes(q)) : all;
}
export function openInv() { if (invHook.own?.()) return; mc.loadTips(); menu.hidden = true; inv.hidden = false; layoutInv(); renderInv(); if (me.w) fxShow(() => { const r = box.getBoundingClientRect(); return [r.left + 195 * S, r.top, S]; }); if (!mc.PAINTINGS) mc.loadPaintings().then(() => { if (!inv.hidden) renderInv(); }).catch(() => {}); } // картины во вкладках — каждая отдельно, когда список загрузится
// размер и место окна — при повороте и смене высоты окна (клавиатура) только это, без пересборки (иначе мигает)
export function layoutInv() {
  S = Math.min((innerWidth - 12) / 195, (innerHeight - 24) / 196); S = cap(S); // масштаб интерфейса, как в игре: не больше, чем влезает // окно 136 + вкладки сверху и снизу по 28 + чуть воздуха S = DESK.matches ? Math.max(1, Math.min(4, Math.floor(S))) : Math.max(1, Math.floor(S * devicePixelRatio)) / devicePixelRatio;
  box.style.transform = `scale(${S})`;
  const dp = v => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; // ровно по точкам экрана — без полупикселей
  box.style.left = dp((innerWidth - 195 * S) / 2); box.style.top = dp((innerHeight - 136 * S) / 2);
}
export function closeInv() { fxShow(null); if (invTab === INVT) { invHook.tab?.(null, () => S); if (hand.carried) { pinv.add(hand.carried); toBar(); } } hand.carried = null; drawHand(null, S); g?.cnt?.end(); clearTimeout(g?.timer); hover = null; hideTip(); inv.hidden = true; g = null; stopScroll(); ui(); }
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
    `<input type="search" id="q" autocomplete="off" spellcheck="false" hidden><div id="invTitle"></div>` +
    // 6 рядов ячеек (5 видно + 1 при прокрутке); рамка ячейки вырезана из той же текстуры окна — едет вместе с блоком
    `<div id="gclip"><div id="gin">` +
    Array.from({ length: 54 }, (_, i) => `<div class="sl" data-g="${i}" style="left:${i % 9 * 18}px;top:${(i / 9 | 0) * 18}px"><img alt=""></div>`).join('') + '</div></div>' +
    Array.from({ length: 9 }, (_, i) => `<div class="sl" data-h="${i}" style="left:${9 + i * 18}px;top:112px"><img alt=""><b class="cnt"></b></div>`).join('') +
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
  for (const el of root.querySelectorAll<HTMLElement>('[data-h]')) { setIcon(el.firstChild, st.hotbar[+el.dataset.h], pinv.items[+el.dataset.h] ? shines(pinv.items[+el.dataset.h]) : undefined); el.lastElementChild!.innerHTML = decor(pinv.items[+el.dataset.h]); }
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
/** что в мешке (ClientBundleTooltip): сетка по 4 справа снизу, не влезло — «+сколько», снизу — полоска; выбранный — подсвечен, его название сверху. ponytail: иконка мешка не приоткрывается */
function bagHtml(l: It[], w: number, s: number) {
  const im = (f: string, x = '') => `<img class="px" src="${G('sprites/container/bundle/' + f)}" alt="" style="position:absolute;${x}">`, n = shown(l.length), over = l.length > 12, rows = Math.ceil(Math.min(12, l.length) / 4), h = rows * 24 + 17;
  const nine = (f: string, x: number, w: number) => w ? `<i style="position:absolute;left:${x}px;top:${rows * 24 + 4}px;box-sizing:border-box;width:${w}px;height:13px;border:2px solid;border-image:url('${G('sprites/container/bundle/' + f)}') 2 fill;image-rendering:pixelated"></i>` : ''; // nine_slice
  const cell = (i: number) => { const p = n - 1 - i + +over, on = i === chosen.i; return `<div style="position:absolute;width:24px;height:24px;left:${72 - p % 4 * 24}px;top:${(rows - 1 - Math.floor(p / 4)) * 24}px">${im(on ? 'slot_highlight_back' : 'slot_background', 'width:24px')}<div class="sl" style="left:4px;top:4px;background:none;box-shadow:none"><img class="ic" data-in="${i}" alt=""><b class="cnt">${decor(l[i])}</b></div>${on ? im('slot_highlight_front', 'width:24px') : ''}</div>`; };
  const L = (k: string, d: string) => `<span style="position:absolute;left:0;width:96px;text-align:center;font-size:8px;line-height:9px;top:${rows * 24 + 7}px">${(mc.NAMES as Record<string, string>)['item.minecraft.bundle.' + k] || d}</span>`;
  return `<div class="shIn" style="width:${96 * s}px;height:${h * s}px"><div style="width:96px;height:${h}px;transform:scale(${s});box-shadow:none">${Array.from({ length: n }, (_, i) => cell(i)).join('')}` +
    (over ? `<span style="position:absolute;left:72px;width:24px;text-align:center;font-size:8px;line-height:9px;top:${rows * 24 - 14}px">+${l.slice(n).reduce((a, e) => a + e.count, 0)}</span>` : '') +
    nine(w >= FULL ? 'bundle_progressbar_full' : 'bundle_progressbar_fill', 1, Math.floor(w * 94 / FULL)) + nine('bundle_progressbar_border', 0, 96) + (w >= FULL ? L('full', 'Full') : w ? '' : L('empty', 'Empty')) + '</div></div>';
}
export const hideTip = () => { tip.hidden = true; };
function showTip(el: HTMLElement | null, x?: number, y?: number) {
  tipFor(itemOf(el), el, x, y, S, el?.dataset.h != null ? pinv.items[+el.dataset.h] : null);
}
/** имя предмета — как первая строка подсказки: цвет редкости, своё имя — курсивом */ export const heldName = (n: string, it: It) => mc.itemTip(mc.TIPS[n] || mc.TIPS[mc.baseOf(n)] || [[{ t: mc.nameOf(n) }]], it, 0, 0, n)[0];
/** подсказка предмета n у слота el (или в точке x, y) */
export function tipFor(n: string | null, el: HTMLElement | null, x?: number, y?: number, s = S, it?: It | null) {
  if (!n || !el) return hideTip(); const S = s;
  const esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), rec: mc.Tip[] = mc.TIPS[n] || mc.TIPS[mc.baseOf(n)] || [[{ t: mc.nameOf(n) }]], lines = mc.itemTip(rec, it ?? {}, it ? maxDamage(it) - damageOf(it) : 0, it ? maxDamage(it) : 0, n); // как в игре: под названием — отделка, «Применяется к», эффекты, чары…
  const bag = isBundle(it) ? inBundle(it!) : null, inside = bag?.map((e, i) => ({ ...e, Slot: i })) ?? unpackItems(it?.components), key = inside ? n + JSON.stringify(it) + S + chosen.i : ''; if (bag?.[chosen.i]) lines.push([{ t: mc.nameOf(nameIn(inside![chosen.i])), c: 0xffff55 }]); if (!key || key !== tipKey || tip.hidden) { // мышь водит по тому же шалкеру — не пересобирать
  tip.innerHTML = lines.map(l => `<div>${l.map(p => `<span style="color:${p.c != null ? '#' + p.c.toString(16).padStart(6, '0') : '#fff'}${p.i ? ';font-style:italic' : ''}">${esc(p.t)}</span>`).join('') || '&nbsp;'}</div>`).join('') + (bag ? bagHtml(bag, weight(it!), S) : inside ? boxHtml(n, inside, S) : '');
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
/** взятое и хотбар поменялись */
const changed = (e: { clientX: number, clientY: number }) => { toBar(); saveBar(); handAt(e.clientX, e.clientY); drawHand(hand.carried, S); fillInv(); };
const pal = (t: HTMLElement): It | null => { const n = itemOf(t); return n ? fromName(n) : null; };
export const itemOf = el => el?.dataset.g != null ? list[Math.floor(pos) * 9 + +el.dataset.g] : el?.dataset.h != null ? st.hotbar[+el.dataset.h] : null;
// Палец: тап по предмету — взять один, ещё раз — на один больше; тап по слоту — положить; держать — подсказка, дальше влево-вправо — сколько взять, вниз — потащить.
inv.addEventListener('contextmenu', e => e.preventDefault());
inv.addEventListener('pointerdown', e => {
  if (g?.cnt) { g.cnt.end(); } clearTimeout(g?.timer);
  if (!box.contains(e.target as Node) && e.target === inv) { g = { out: true }; return; }
  if ((e.target as HTMLInputElement).id === 'q') return;
  ($('q') as HTMLInputElement)?.blur(); // тап мимо поля — закончил писать (иначе фокус остаётся, и клавиатура выскакивает снова)
  stopScroll(); // тап во время инерции — остановить, как в телефоне
  const t = (e.target as HTMLInputElement).closest<HTMLElement>('[data-g],[data-h],[data-tab]') || ((e.target as HTMLInputElement).id === 'scroller' ? e.target as HTMLElement : null), cell = t?.dataset.g != null || t?.dataset.h != null;
  g = { x: e.clientX, y: e.clientY, t, pos0: pos, mode: null, lt: performance.now(), v: 0 }; const me = g;
  if (cell) showTip(t); else hideTip();
  const bx = box.getBoundingClientRect(), nx = (e.clientX - bx.left) / S, ny = (e.clientY - bx.top) / S;
  if (nx > 172 && ny > 16 && ny < 132) g.mode = 'bar';
  if (e.pointerType === 'mouse' && cell) mouseDown(e, t); // мышью — как в игре: взять при нажатии
  else if (cell) g.timer = setTimeout(() => { if (g !== me || g.mode) return; navigator.vibrate?.(10);
    if (hand.carried) { g.mode = 'done'; hideTip(); if (t.dataset.h != null) { hand.click(+t.dataset.h, true); changed(e); } } // со взятым — положить один
    else if (itemOf(t)) g.mode = 'hold'; }, 280);
  inv.setPointerCapture(e.pointerId); e.preventDefault();
});
// мышь, как в игре: нажал — взял (из вкладки — один, ещё щелчок по тому же — на один больше, правой — меньше; Shift — полную стопку в свободный слот), нажал на слот
// хотбара со взятым — положил, во вкладку — выбросил; отпустил над другим слотом — сразу туда (перетаскивание); Shift по хотбару — убрать
const key = (t: HTMLElement) => t.dataset.h != null ? 'h' + t.dataset.h : 'g' + (Math.floor(pos) * 9 + +t.dataset.g);
function mouseDown(e: PointerEvent, t: HTMLElement) {
  g.mode = 'mouse'; hideTip(); const h = t.dataset.h != null ? +t.dataset.h : null, had = !!hand.carried, right = e.button === 2; if (e.button > 2) return;
  if (e.button === 1 && had && h != null) { g.mode = 'clone'; g.list = [h]; return; } // колесиком по хотбару — по полной стопке в каждый
  if (h != null) { if (e.shiftKey && !had) pinv.items[h] = null; else hand.click(h, right); }
  else { const it = pal(t), free = pinv.items.slice(0, 9).findIndex(x => !x), all = e.shiftKey || e.button === 1; if (e.shiftKey && !had && it && free >= 0) pinv.items[free] = creativePick(null, it, false, true); else hand.carried = creativePick(hand.carried, it, right, all); }
  if (!had && hand.carried) { g.from = key(t); g.fromH = h; } changed(e);
}
/** положить взятое в слот хотбара; что там лежало — на место, откуда взяли (from), а взятое из вкладки его просто заменяет */
function put(i: number, from: number | null) { hand.click(i); if (!hand.carried) return; if (from == null) hand.carried = null; else if (!pinv.items[from]) hand.click(from); }
function mouseUp(e: PointerEvent, G0: any) {
  const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-g],[data-h]');
  if (!G0.from || !hand.carried || !to || key(to) === G0.from) return; // отпустил там же — предмет остаётся в руке
  if (to.dataset.h != null) put(+to.dataset.h, G0.fromH); else hand.carried = null; // во вкладку — выбросить
  changed(e);
}
inv.addEventListener('pointermove', e => {
  if (invTab !== INVT && hand.carried && (e.pointerType === 'mouse' || g?.mode === 'carry')) { handAt(e.clientX, e.clientY); drawHand(hand.carried, S); }
  if (e.pointerType === 'mouse') hover = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-g],[data-h]') || null;
  if (!g && e.pointerType === 'mouse') hover && !hand.carried ? showTip(hover, e.clientX, e.clientY - 8) : hideTip(); // мышь — наведение
  if (!g || g.out) return;
  if (g.mode === 'clone') { const h = hover?.dataset.h; if (h != null && !g.list.includes(+h) && hand.canDrag(+h, 0, true)) g.list.push(+h); return; }
  const dx = e.clientX - g.x, dy = e.clientY - g.y;
  if (g.mode === 'hold') { // палец держал на месте — читал подсказку; влево-вправо — сколько взять, вверх-вниз — потащить
    if (Math.hypot(dx, dy) <= 10) return; hideTip(); const h = g.t.dataset.h != null ? +g.t.dataset.h : null, it = h != null ? pinv.items[h] : pal(g.t); if (!it) { g.mode = 'done'; return; }
    g.fromH = h; g.item = it; const max = h != null ? it.count : maxStack(it.id);
    if (max > 1 && Math.abs(dx) > Math.abs(dy)) { const r = g.t.getBoundingClientRect(); g.mode = 'count'; g.cnt = new Count(h != null ? Math.ceil(max / 2) : 1, max, () => [r.left + r.width / 2, r.top - 10]); return g.cnt.move(e.clientX); }
    g.mode = 'carry'; if (h != null) hand.click(h); else hand.carried = it; return changed(e);
  }
  if (g.mode === 'count') { if (Math.abs(dy) < 44) return g.cnt.move(e.clientX); const n = take(g); g.mode = n ? 'carry' : 'done'; return changed(e); } // увёл от строки — потащил выбранное
  if (g.mode) hideTip(); // прокрутка или перетаскивание — подсказка мешает
  if (g.mode === 'bar') { const r = box.getBoundingClientRect(); pos = Math.min(1, Math.max(0, ((e.clientY - r.top) / S - 18 - 7.5) / 97)) * rows(); return fillInv(); }
  if (!g.mode && Math.hypot(dx, dy) > 8) { clearTimeout(g.timer); hideTip(); g.mode = 'scroll'; g.y = e.clientY; g.pos0 = pos; return; }
  if (g.mode === 'scroll') { // палец тащит ряды 1:1, скорость — для инерции
    const now = performance.now(), np = clampPos(g.pos0 - dy / (18 * S));
    g.v = g.v * .5 + (np - pos) / Math.max(1, now - g.lt) * 16.7 * .5; g.lt = now; pos = np; fillInv();
  }
});
/** выбрал количество — взять столько */
const take = (G0: any) => { const n = G0.cnt.end(); if (n) { if (G0.fromH != null) hand.grab(G0.fromH, n); else hand.carried = { ...G0.item, count: n }; } return n; };
inv.addEventListener('pointercancel', () => { g?.cnt?.end(); clearTimeout(g?.timer); g = null; hideTip(); });
inv.addEventListener('pointerup', e => {
  if (!g) return; clearTimeout(g.timer);
  const G0 = g; g = null; if (e.pointerType !== 'mouse') hideTip(); // палец отпустил — убрать
  if (G0.out) { if (e.target !== inv) return; if (!hand.carried) return closeInv(); if (invTab !== INVT) { toss(hand.carried); hand.carried = null; changed(e); } return; } // мимо окна со взятым — выбросить
  if (G0.mode === 'hold' || G0.mode === 'done') return; // только читал
  if (G0.mode === 'count') { take(G0); return changed(e); }
  if (G0.mode === 'carry') { // отпустил над слотом хотбара — кладём; вынес — убираем
    const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-h]'); if (to) put(+to.dataset.h, G0.fromH); else hand.carried = null; return changed(e); }
  if (G0.mode === 'scroll') { vel = performance.now() - G0.lt > 80 ? 0 : G0.v; return scrollAnim(); } // палец остановился перед отпусканием — без инерции
  if (G0.mode === 'bar') return scrollAnim();
  if (G0.mode === 'mouse') return mouseUp(e, G0);
  if (G0.mode === 'clone') { hand.drag(G0.list, false, true); return changed(e); }
  if (G0.mode) return;
  const t = G0.t;
  if (t?.dataset.tab != null) { if (+t.dataset.tab === invTab) return; invTab = +t.dataset.tab; store.set('mfb-tab', invTab); stopScroll(); pos = 0; handAt(e.clientX, e.clientY); renderInv(); if (invTab !== INVT) drawHand(hand.carried, S); // уже собрано — в этом же кадре
    if (invTab === SEARCH && e.pointerType === 'mouse') $<HTMLInputElement>('q')?.focus(); return; } // на ПК, как в игре: сразу печатать в поиск (на телефоне клавиатура не выскакивает сама)
  if (t?.dataset.g != null) hand.carried = creativePick(hand.carried, pal(t)); else if (t?.dataset.h != null) hand.click(+t.dataset.h); else return;
  changed(e);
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
  if (hover.dataset.h != null) { const h = +hover.dataset.h; [pinv.items[i], pinv.items[h]] = [pinv.items[h], pinv.items[i]]; }
  else { const it = pal(hover); if (!it) return; pinv.items[i] = creativePick(null, it, false, true); }
  toBar(); saveBar(); fillInv();
}, { capture: true });
