// ─── КНИГА РЕЦЕПТОВ (RecipeBookComponent) ────────────────────────────────
// Кнопка с книгой в инвентаре, верстаке и печах: вкладки, поиск, «только доступные», 5×4 рецептов на странице. Тап — разложить по сетке из инвентаря
// (ещё раз — добавить по одному, долгое нажатие или Shift — сколько хватит); не хватает — в сетке подсказка на красном. Группа (доски, кровати…) — одна
// кнопка, варианты по очереди; долгое нажатие или правая кнопка — все варианты. Правила — core/player/book.ts. Места и размеры — как в игре.
// На широком экране книга слева от окна; на узком — вместо него: выбрал рецепт — закрылась (widthTooNarrow).
import * as mc from '../../core/assets/mc.ts';
import { G } from './hotbar.ts';
import { store } from '../state.ts';
import { setIcon } from '../../render/icons.ts';
import { nameOf, own, pinv } from '../inv.ts';
import { L } from './slots.ts';
import { hideTip, tipFor } from './inventory.ts';
import { FUEL } from '../../core/world/gen/items.ts';
import { sound } from '../sound.ts';
import { knows, recipeHooks, seen } from '../recipes.ts';
import { TABS, amounts, canCraft, collections, place, shows, spread, type Amounts, type BookType, type Recipe } from '../../core/player/book.ts';
import type { It, Menu } from '../../core/player/inventory.ts';

type Host = { box: HTMLElement, type: BookType, menu: () => Menu | null, /** сетка: ширина и номера слотов окна */ gw: number, grid: number[], result: number, /** большой слот результата */ big: boolean, /** место кнопки */ at: [number, number], S: () => number, /** раскладка и показ окна */ changed: () => void, relayout: () => void };
const LEFT = 149, W = 147; // книга — на 149 левее окна (вкладки — ещё на 30)
/** раскрыта, «только доступные» — у каждого вида окна своё, помнится */
const saved: Record<string, [boolean, boolean]> = (() => { try { return JSON.parse(store.get('mfb-book') || '{}'); } catch { return {}; } })();
const opt = (t: BookType) => saved[t] ??= [false, false], save = () => store.set('mfb-book', JSON.stringify(saved));
let h: Host | null = null, el: HTMLElement | null = null, tab = 0, page = 0, query = '', wide = false, tick = 0, timer: any, list: Recipe[][] = [], have: Amounts = new Map(), over: Recipe[] | null = null, ghost = new Map<number, It[]>(), last: Recipe | null = null;
const spr = (n: string) => G('sprites/recipe_book/' + n), T = (k: string, d: string) => L('gui.recipebook.' + k, d), it = (id: string): It => ({ id: 'minecraft:' + id, count: 1 });
const isOpen = () => !!h && opt(h.type)[0];
const fit = (r: Recipe) => knows(r.id) && shows(r, h!.gw, h!.grid.length / h!.gw);
/** окно: масштаб и сдвиг с книгой (updateScreenPosition). w0 — ширина окна, S0 — масштаб без книги; вернёт масштаб и левый край окна */
export function bookFit(w0: number, S0: number): [number, number] {
  wide = false; if (!isOpen()) return [S0, (innerWidth - w0 * S0) / 2];
  const all = LEFT + 30 + w0, S = Math.min(S0, (innerWidth - 12) / all); wide = S > S0 * .8; if (!wide) return [S0, (innerWidth - w0 * S0) / 2];
  return [S, (innerWidth - all * S) / 2 + (LEFT + 30) * S];
}
/** окно открылось: кнопка и сама книга */
export function openBook(host: Host) {
  closeBook(); last = null; h = host; tab = page = 0; query = ''; over = null; ghost.clear();
  host.box.insertAdjacentHTML('beforeend', `<img class="px rbB" data-act="book" src="${spr('button')}" alt="" style="left:${host.at[0]}px;top:${host.at[1]}px"><div id="rbook" class="win" data-act="rb" hidden></div>`);
  el = host.box.querySelector('#rbook'); timer = setInterval(() => { tick++; if (isOpen()) { icons(); } drawGhost(); }, 1500); // TICKS_TO_SWAP_SLOT = 30
  build(); host.relayout();
}
export function closeBook() { clearInterval(timer); if (h) h.box.classList.remove('rbOnly'); h = null; el = null; ghost.clear(); over = null; }
/** Esc и «Назад»: книга вместо окна — сначала закрыть её */
export function bookBack() { if (!h || !isOpen() || wide) return false; toggle(); return true; }
function toggle() { opt(h!.type)[0] = !opt(h!.type)[0]; save(); over = null; hideTip(); build(); h!.relayout(); }
function build() {
  if (!h || !el) return; /* открыта — кнопка подсвечена */ (h.box.querySelector('.rbB') as HTMLImageElement).src = spr(isOpen() ? 'button_highlighted' : 'button'); el.hidden = !isOpen(); if (el.hidden) { h.box.classList.remove('rbOnly'); return; }
  const f = h.type === 'crafting' ? '' : 'furnace_';
  el.innerHTML = `<div class="rbBg" style="background-image:url('${G('recipe_book')}')"></div>` + TABS[h.type].map(([, a, b], i) => `<div class="rbT" data-tab="${i}"><img class="px bg" alt=""><img class="ic" data-n0="${a}" style="left:${b ? 3 : 9}px" alt="">${b ? `<img class="ic" data-n0="${b}" style="left:14px" alt="">` : ''}</div>`).join('') +
    `<input type="search" id="rbq" maxlength="50" autocomplete="off" spellcheck="false"><img class="px" id="rbf" data-f="${f}" alt="">` + Array.from({ length: 20 }, (_, i) => `<div class="rbR" data-r="${i}" style="left:${11 + 25 * (i % 5)}px;top:${31 + 25 * Math.floor(i / 5)}px"><img class="px bg" alt=""><img class="ic two" alt=""><img class="ic one" alt=""></div>`).join('') +
    `<img class="px rbP" data-p="-1" style="left:38px" src="${spr('page_backward')}" alt=""><div id="rbn"></div><img class="px rbP" data-p="1" style="left:93px" src="${spr('page_forward')}" alt=""><div id="rbo" hidden></div>`;
  for (const im of el.querySelectorAll<HTMLImageElement>('.rbT .ic')) setIcon(im, im.dataset.n0);
  const q = el.querySelector<HTMLInputElement>('#rbq')!; q.value = query; q.placeholder = T('search_hint', 'Search...');
  q.oninput = () => { query = q.value; page = 0; refresh(); }; q.onkeydown = e => { if (e.key === 'Enter') q.blur(); };
  refresh();
}
/** список под вкладку, поиск и «только доступные» (updateCollections). Окно поменялось — тоже сюда */
export function refresh() {
  if (!h || !el) return; drawGhost(); if (!isOpen()) return;
  h.box.classList.toggle('rbOnly', !wide); el.style.left = (wide ? -LEFT : 29) + 'px';
  const only = opt(h.type)[1], cat = TABS[h.type][tab][0], q = query.trim().toLowerCase(), m = h.menu(); have = amounts(pinv, extra(m));
  list = collections(h.type).filter(c => (!cat || c[0].cat === cat) && c.some(r => fit(r) && (!only || canCraft(r, have))) && (!q || c.some(r => mc.nameOf(nameOf(r.result)).toLowerCase().includes(q) || r.result.id.slice(10).replace(/_/g, ' ').includes(q))));
  const pages = Math.max(1, Math.ceil(list.length / 20)); if (page >= pages) page = 0;
  el.querySelectorAll<HTMLElement>('.rbT').forEach((t, i) => { const sel = i === tab; t.style.top = 3 + 27 * visibleTabs().indexOf(i) + 'px'; t.hidden = !visibleTabs().includes(i); t.classList.toggle('sel', sel); (t.firstChild as HTMLImageElement).src = spr(sel ? 'tab_selected' : 'tab'); });
  const f = el.querySelector<HTMLImageElement>('#rbf')!; f.src = spr(f.dataset.f + (only ? 'filter_enabled' : 'filter_disabled'));
  el.querySelector('#rbn')!.textContent = pages > 1 ? `${page + 1}/${pages}` : ''; for (const p of el.querySelectorAll<HTMLElement>('.rbP')) p.hidden = +p.dataset.p! < 0 ? page <= 0 : page >= pages - 1;
  icons();
  el.querySelectorAll<HTMLElement>('.rbR').forEach((b, i) => { const c = list[page * 20 + i]; if (c && seen(options(c).map(r => r.id))) { b.classList.add('new'); setTimeout(() => b.classList.remove('new'), 750); } }); // новый — подмигнёт (RecipeButton.animationTime)
}
const extra = (m: Menu | null) => m ? (h!.type === 'crafting' ? h!.grid : [0, 1, 2]).map(i => m.slots[i].get()) : [];
const visibleTabs = () => TABS[h!.type].flatMap(([c], i) => !c || collections(h!.type).some(g => g[0].cat === c && g.some(fit)) ? [i] : []);
/** варианты группы, которые сейчас на кнопке */
const options = (c: Recipe[]) => c.filter(r => fit(r) && (!opt(h!.type)[1] || canCraft(r, have)));
function icons() {
  if (!el) return;
  el.querySelectorAll<HTMLElement>('.rbR').forEach((b, i) => { const c = list[page * 20 + i]; b.hidden = !c; if (!c) return; const o = options(c), r = o[tick % o.length], many = o.length > 1, ok = o.some(r => canCraft(r, have)), n = nameOf(r.result);
    b.dataset.name = n; (b.children[0] as HTMLImageElement).src = spr(`slot_${many ? 'many_' : ''}${ok ? '' : 'un'}craftable`); const two = many && o.every(x => nameOf(x.result) === n); // одинаковый результат — двойной значок
    setIcon(b.children[1], two ? n : ''); setIcon(b.children[2], n); b.classList.toggle('many', two); });
  overlay();
}
/** все варианты группы (OverlayRecipeComponent): сначала доступные; у каждого — маленькая сетка */
let overAt = [0, 0];
function overlay() {
  const o = el!.querySelector<HTMLElement>('#rbo')!; o.hidden = !over; if (!over) return;
  const ok = over.filter(r => canCraft(r, have)), all = [...ok, ...(opt(h!.type)[1] ? [] : over.filter(r => !ok.includes(r)))], row = all.length <= 16 ? 4 : 5, w = Math.min(all.length, row), hh = Math.ceil(all.length / row), k = h!.type === 'crafting' ? 'crafting' : 'furnace';
  Object.assign(o.style, { width: w * 25 + 8 + 'px', height: hh * 25 + 8 + 'px', left: Math.max(4, Math.min(overAt[0], W - 4 - w * 25 - 8)) + 'px', top: Math.max(4, Math.min(overAt[1], 162 - hh * 25 - 8)) + 'px', borderImageSource: `url('${spr('overlay_recipe')}')` });
  o.innerHTML = all.map((r, i) => `<div class="rbV" data-v="${over!.indexOf(r)}" style="left:${4 + 25 * (i % row)}px;top:${5 + 25 * Math.floor(i / row)}px"><img class="px bg" src="${spr(k + '_overlay' + (ok.includes(r) ? '' : '_disabled'))}" alt="">` +
    (r.type === 'crafting' ? spread(r, 3, 3) : [[4, 0]]).map(([c, g]) => `<img class="ic" data-n0="${r.ings[g][tick % r.ings[g].length]}" style="left:${5 + c % 3 * 7 - 3}px;top:${5 + Math.floor(c / 3) * 7 - 3}px" alt="">`).join('') + '</div>').join('');
  for (const im of o.querySelectorAll<HTMLImageElement>('.ic')) setIcon(im, im.dataset.n0);
}
/** подсказка в сетке, когда предметов не хватает (GhostSlots): предмет на красном */
function drawGhost() {
  if (!h) return; for (const g of h.box.querySelectorAll('.rbG')) if (!ghost.has(+(g.parentElement as HTMLElement).dataset.m!)) g.remove();
  for (const [i, its] of ghost) { const s = h.box.querySelector<HTMLElement>(`[data-m="${i}"]`); if (!s) continue; let g = s.querySelector<HTMLElement>('.rbG');
    if (!g) { s.insertAdjacentHTML('beforeend', `<div class="rbG${i === h.result && h.big ? ' big' : ''}"><img class="ic" alt=""></div>`); g = s.querySelector('.rbG')!; } setIcon(g.firstChild, nameOf(its[tick % its.length])); }
}
function put(r: Recipe, all: boolean) {
  last = r;
  const m = h!.menu(); if (!m) return; const cell = (i: number) => m.slots[i], fur = h!.type !== 'crafting';
  ghost.clear(); const res = place({ inv: pinv, gw: h!.gw, gh: h!.grid.length / h!.gw, grid: h!.grid.map(cell), clear: (fur ? [0, 2] : h!.grid).map(cell), extra: (fur ? [0, 1, 2] : h!.grid).map(cell), creative: !own.survival, drop: x => own.drop(x) }, r, all);
  if (res === 'ghost') { ghost.set(h!.result, [r.result]); for (const [c, g] of spread(r, h!.gw, h!.grid.length / h!.gw)) ghost.set(h!.grid[c], r.ings[g].map(it)); if (fur && !m.slots[1].get()) ghost.set(1, Object.keys(FUEL[h!.type]).map(it)); }
  over = null; hideTip(); if (!wide) { opt(h!.type)[0] = false; save(); build(); h!.relayout(); } h!.changed(); refresh();
}
// пробел или Enter — прошлый рецепт ещё раз (RecipeBookComponent.keyPressed: lastRecipe), с Shift — сколько хватит. В игре — при открытой книге, у нас и при закрытой: на узком экране она закрывается сама
addEventListener('keydown', e => { if (!h || !last || !/^(Space|Enter|NumpadEnter)$/.test(e.code) || (e.target as HTMLElement).tagName === 'INPUT') return; e.preventDefault(); e.stopImmediatePropagation(); sound('ui.button.click', .25); put(last, e.shiftKey); }, { capture: true });
// нажатия: тап; долгое (или правая кнопка) — варианты группы, у одиночного рецепта — «сколько хватит»
let press: { t: HTMLElement, timer: any, done: boolean } | null = null;
const long = (t: HTMLElement) => { const c = t.dataset.r != null ? list[page * 20 + +t.dataset.r] : null;
  if (t.dataset.v != null) return put(over![+t.dataset.v], true); if (!c) return; const o = options(c); if (o.length < 2) return put(o[0], true);
  over = o; overAt = [t.offsetLeft, t.offsetTop]; hideTip(); overlay(); };
document.addEventListener('pointerdown', e => {
  if (!h || !el) return; const x = e.target as HTMLElement; if (!h.box.contains(x)) return;
  const s = x.closest<HTMLElement>('[data-m]'); if (s) { if (ghost.size && [...h.grid, h.result, ...(h.type === 'crafting' ? [] : [1])].includes(+s.dataset.m!)) { ghost.clear(); drawGhost(); } return; } // slotClicked
  if (!x.closest('[data-act]') || x.id === 'rbq') return; e.preventDefault(); (el.querySelector('#rbq') as HTMLElement | null)?.blur();
  if (x.dataset.act === 'book') return toggle();
  if (over && !x.closest('#rbo')) { over = null; overlay(); return; } // мимо вариантов — закрыть их
  const t = x.closest<HTMLElement>('[data-tab],[data-p],[data-r],[data-v],#rbf'); if (!t) return;
  if (e.pointerType === 'mouse' && e.button === 2) return long(t);
  if (t.dataset.r != null || t.dataset.v != null) { if (e.pointerType !== 'mouse' && t.dataset.name) tipFor(t.dataset.name, t, undefined, undefined, h.S());
    press = { t, done: false, timer: setTimeout(() => { if (press) { press.done = true; navigator.vibrate?.(10); long(t); } }, 400) }; return; }
  if (t.dataset.tab) { if (tab !== +t.dataset.tab) { tab = +t.dataset.tab; page = 0; } } else if (t.dataset.p) page += +t.dataset.p; else { opt(h.type)[1] = !opt(h.type)[1]; save(); }
  refresh(); if (t.id === 'rbf') tipFor0(opt(h.type)[1] ? T('toggleRecipes.' + ({ crafting: 'craftable', furnace: 'smeltable', blast_furnace: 'blastable', smoker: 'smokable' })[h.type], 'Showing Craftable') : T('toggleRecipes.all', 'Showing All'), t);
}, true);
document.addEventListener('pointerup', e => { const p = press; press = null; if (!p) return; clearTimeout(p.timer); if (e.pointerType !== 'mouse') hideTip(); if (p.done || !h || !p.t.isConnected || !p.t.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
  if (p.t.dataset.v != null) return put(over![+p.t.dataset.v], e.shiftKey); const c = list[page * 20 + +p.t.dataset.r!]; if (c) { const o = options(c); put(o[tick % o.length], e.shiftKey); } }, true);
document.addEventListener('pointercancel', () => { if (press) clearTimeout(press.timer); press = null; hideTip(); }, true);
document.addEventListener('pointermove', e => { if (!h || !el || e.pointerType !== 'mouse' || el.hidden) return; const t = (e.target as HTMLElement).closest?.<HTMLElement>('.rbR'); if (t && el.contains(t) && !over) tipFor(t.dataset.name!, t, e.clientX, e.clientY - 8, h.S()); else if (el.contains(e.target as Node)) hideTip(); });
recipeHooks.redraw = () => refresh();
/** простая подпись (кнопка «только доступные») */
const tipFor0 = (s: string, t: HTMLElement) => { tipFor('stone', t, undefined, undefined, h!.S()); document.getElementById('tip')!.textContent = s; setTimeout(hideTip, 1200); };
