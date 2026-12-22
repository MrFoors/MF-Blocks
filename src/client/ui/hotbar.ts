import '../../editor/tools.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../../core/assets/mc.ts';
import { st } from '../state.ts';
import { $ } from '../text.ts';
import { decodePNG } from '../../core/assets/png.ts';
import { LAND, gfx } from '../../render/scene.ts';
import { setIcon } from '../../render/icons.ts';
import { lastBuild, setTool, ui } from '../../editor/tools.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { maxStack } from '../../core/world/containers.ts';
import { bar, damageOf } from '../../core/player/gear.ts';
import { OFFHAND, type It } from '../../core/player/inventory.ts';
import { inv, layoutInv } from './inventory.ts';

// ─── ХОТБАР НА ЭКРАНЕ (текстуры игры) ────────────────────────────────────
// тёмный интерфейс — свой: те же текстуры игры, перекрашенные прямо в браузере (в репозитории чужих картинок нет)
const GRAY_ONLY = /_progress$/;
// книга рецептов: клетки, варианты и кнопки — серое темнеет, цветное (красное «не хватает», значки, сама книжка) остаётся цветным, чтобы различать; [серое, цветное]
const BOOK = ['slot_craftable', 'slot_uncraftable', 'slot_many_craftable', 'slot_many_uncraftable', ...['crafting_overlay', 'crafting_overlay_disabled', 'filter_disabled', 'filter_enabled'].flatMap(n => [n, n.replace('crafting_', 'furnace_').replace(/^filter/, 'furnace_filter')]), 'button', 'button_highlighted', 'page_forward', 'page_backward'];
const BOOK_K = (p: string): [number, number] | null => /recipe_book\/(slot_|crafting_overlay|furnace_overlay)/.test(p) ? [.24, .5] : /recipe_book\/(furnace_)?filter/.test(p) ? [.3, .85] : /recipe_book\/(button|page)/.test(p) ? [.52, 1] : null;
export const DARK = new Set(['recipe_book', ...['tab', 'tab_selected', 'overlay_recipe', ...BOOK].map(n => 'sprites/recipe_book/' + n), ...['furnace', 'blast_furnace', 'smoker'].flatMap(f => [`sprites/container/${f}/lit_progress`, `sprites/container/${f}/burn_progress`]), 'container/generic_54', 'container/hopper', 'container/dispenser', 'container/shulker_box', 'container/furnace', 'container/blast_furnace', 'container/smoker', 'container/crafter', 'container/brewing_stand', 'container/inventory', 'container/crafting_table', 'container/creative_inventory/tab_inventory', 'sprites/hud/hotbar', 'sprites/hud/hotbar_selection', 'sprites/hud/hotbar_offhand_left', 'container/creative_inventory/tab_items', 'container/creative_inventory/tab_item_search', 'sprites/container/creative_inventory/scroller', 'sprites/container/creative_inventory/scroller_disabled', ...[1,2,3,4,5,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_top_${k}${i}`)), ...[1,2,3,4,5,6,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_bottom_${k}${i}`))]);
document.documentElement.classList.toggle('light', !st.dark);
const darkUrl = new Map<string, string>();
export const darkTone = (v: number, k = .24) => Math.round(22 + v * k); // светло-серое окно игры → тёмно-серое, объём (свет/тень) сохраняется
/** слот «выбросить» (173, 112): крест на тёмном почти не виден — делаем красным с тенью снизу, фон — тёмно-красный */
function cross(src: ArrayLike<number>, d: Uint8ClampedArray, w: number) {
  const k = w / 256, x0 = 173 * k, y0 = 112 * k, n = 16 * k, on = (x: number, y: number) => y >= y0 && src[(y * w + x) * 4] < 90; // k — ресурспак крупнее
  for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) d.set(on(x, y) ? [226, 72, 60] : on(x, y - k) ? [38, 14, 14] : [78, 38, 38], (y * w + x) * 4);
}
export function makeDark() { // один раз при загрузке; не вышло — тёмная тема берёт обычные текстуры
  return Promise.all([...DARK].map(async p => {
    const r = await mc.cfetch(mc.texUrl('gui/' + p)); if (!r.ok) return;
    const im = await decodePNG(await r.arrayBuffer()), k = p.endsWith('selection') ? .55 : .24, d = new Uint8ClampedArray(im.data.subarray(0, im.w * im.h * 4));
    const bk = BOOK_K(p); if (bk) for (let i = 0; i < d.length; i += 4) { const col = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 14; if (col && bk[1] === 1) continue; for (let c = 0; c < 3; c++) d[i + c] = col ? d[i + c] * bk[1] : d[i + c] < 12 ? d[i + c] : darkTone(d[i + c], bk[0]); }
    const gray = GRAY_ONLY.test(p); // огонёк и стрелка печи: темнеет только серый фон, огонь и белое — как есть
    if (!bk) for (let i = 0; i < d.length; i += 4) { if (gray && (d[i] !== d[i + 1] || d[i + 1] !== d[i + 2] || d[i] >= 250)) continue; d[i] = darkTone(d[i], k); d[i + 1] = darkTone(d[i + 1], k); d[i + 2] = darkTone(d[i + 2], k); } // рамка выбора — светлее, чтобы читалась
    if (p.endsWith('/tab_inventory')) cross(im.data, d, im.w);
    const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(d, im.w, im.h), 0, 0);
    darkUrl.set(p, c.toDataURL());
  }).map(x => x.catch(mc.noteErr)));
}
export const G = p => (st.dark && darkUrl.get(p)) || mc.texUrl('gui/' + p);
// хотбар собирается один раз (и при смене темы); выбор слота — только сдвиг рамки, смена предмета — только его иконка.
// Как в игре: всё меняется в том же кадре, без пересборки картинок (раньше каждый выбор слота пересобирал хотбар — до 0,1–0,15 с)
/** число на предмете — шрифтом игры (font/ascii.png, цифра 5×7, шаг 6), как ItemRenderer: правый край на x+17, сверху y+9,
 *  тень на 1 вправо-вниз цветом в 4 раза темнее (0x3F3F3F) */
export function countHtml(n: number) {
  if (n <= 1) return ''; const s = String(n), url = mc.texUrl('font/ascii'), x0 = 17 - s.length * 6;
  const g = (ch: string, x: number, y: number, sh: boolean) => { const c = ch.charCodeAt(0); return `<i class="${sh ? 'sh' : ''}" style="left:${x}px;top:${y}px;background-image:url('${url}');background-position:${-(c % 16) * 8}px ${-(c >> 4) * 8}px"></i>`; };
  return [...s].map((ch, i) => g(ch, x0 + i * 6 + 1, 10, true)).join('') + [...s].map((ch, i) => g(ch, x0 + i * 6, 9, false)).join('');
}
/** полоска прочности (GuiGraphics.itemBar): 13×2 снизу, поверх — число */
export const barHtml = (it: It | null | undefined) => { const b = it && bar(it); return b ? `<u class="dur"><s style="width:${b.w}px;background:hsl(${b.hue} 100% 50%)"></s></u>` : ''; };
export const decor = (it: It | null | undefined) => it ? barHtml(it) + countHtml(it.count) : '';
let hudDark: boolean | null = null;
const walks = () => document.body.classList.contains('walking'); let offOn = false;
export function hud() {
  const h = $('hud');
  if (hudDark !== st.dark || !h.firstChild) {
    hudDark = st.dark;
    h.innerHTML = `<img class="bg px" src="${G('sprites/hud/hotbar')}" alt=""><img class="sel px" src="${G('sprites/hud/hotbar_selection')}" alt="">` +
      st.hotbar.map((_, i) => `<img class="it" data-i="${i}" style="left:${3 + 20 * i}px" alt="">`).join('') + st.hotbar.map((_, i) => `<b class="cnt" style="left:${3 + 20 * i}px;top:3px"></b>`).join('') +
      `<img class="offbg px" src="${G('sprites/hud/hotbar_offhand_left')}" alt="" hidden><img class="offit" alt=""><b class="cnt" style="left:-26px;top:3px"></b>`; // вторая рука — слева (Hud.extractItemHotbar)
  }
  const off = walks() ? pinv.items[OFFHAND] : null, [obg, oit, ocnt] = [20, 21, 22].map(i => h.children[i] as HTMLElement); obg.hidden = !off; setIcon(oit, off ? nameOf(off) : ''); oit.style.display = off ? '' : 'none'; ocnt.innerHTML = off ? decor(own.survival ? off : { ...off, count: 1 }) : '';
  if (offOn !== !!off) { offOn = !!off; sizeHud(); }
  (h.children[1] as HTMLElement).style.left = 20 * st.slot - 1 + 'px';
  for (let i = 0; i < 9; i++) { setIcon(h.children[2 + i], st.hotbar[i]); const it = pinv.items[i], n = own.survival ? it?.count ?? 0 : 0, b = h.children[11 + i] as HTMLElement, k = n + '|' + (it ? damageOf(it) + it.id : ''); if (b.dataset.n !== k) { b.dataset.n = k; b.innerHTML = barHtml(it) + countHtml(n); } } // числа — в выживании: там предметы тратятся
}
export function sizeHud() {
  // телефон лёжа: по бокам кнопки под большие пальцы (~90 px с каждой стороны), хотбар не выше ~50 px — место под постройку
  const land = LAND.matches, avail = innerWidth - (land ? 2 * 96 : 8) - $('more').offsetWidth - 4, dpr = devicePixelRatio; // целый масштаб в точках экрана — все пиксели одного размера
  const wide = 182 + (offOn ? 29 : 0), want = Math.min(avail / wide, land ? Math.min(50, innerHeight * .135) / 22 : 3); // вверх, если влезает и не выше предела; низкий экран (сайт с адресной строкой) — меньше
  // шаг — четверть точки экрана: раньше масштаб округлялся до целой точки, и на узком телефоне стоя (и при dpr 1) хотбар выходил ×1 — крошечный
  let S = Math.max(1, Math.floor(want * dpr * 4) / 4) / dpr;
  if (gfx.gui) S = Math.max(1 / dpr, Math.min(gfx.gui, Math.floor(avail / wide * dpr * 4) / 4 / dpr)); // масштаб интерфейса из настроек — не больше, чем влезает (тоже без округления до целого)
  $('hud').style.transform = `scale(${S})`; $('hudW').style.width = 182 * S + 'px'; $('hudW').style.marginLeft = offOn ? 29 * S + 'px' : ''; $('hudW').style.height = 22 * S + 'px';
  document.documentElement.style.setProperty('--fh', document.querySelector('footer').offsetHeight + 'px');
}
// в поиске инвентаря клавиатура телефона меняет высоту окна — тогда окно не пересобираем (иначе поле пропадает и клавиатура закрывается)
let kbH = innerHeight; // клавиатуру спрятали (стрелкой «вниз») — окно снова высокое: поле поиска больше не активно
addEventListener('resize', () => { sizeHud(); const q = document.activeElement?.id === 'q';
  if (q && innerHeight > kbH + 100) (document.activeElement as HTMLElement).blur(); else if (!inv.hidden && q) { kbH = innerHeight; return; }
  kbH = innerHeight; if (!inv.hidden) layoutInv(); });
// на части телефонов клавиатура меняет только видимую часть окна (visualViewport) — смотрим и её
let vvH = visualViewport?.height || 0;
visualViewport?.addEventListener('resize', () => { const h = visualViewport!.height;
  if (h > vvH + 100 && document.activeElement?.id === 'q') (document.activeElement as HTMLElement).blur(); vvH = h; });
/** «Прогулка», палец на хотбаре (решено пользователем 2026-12-22): двойной тап — предмет в левую руку и обратно (как клавиша F); держишь — бегут цифры, сколько
 *  выбросить, палец влево-вправо — точнее (0 — не выбрасывать), отпустил — выброшено */
export const swapOff = () => { const a = pinv.items, i = st.slot; [a[i], a[OFFHAND]] = [a[OFFHAND], a[i]]; toBar(); };
/** сколько выбросить: ведёт палец на dx пикселей от числа n; вся стопка — за 220 пикселей, но одна штука — не больше 24 */
export const dropCount = (n: number, dx: number, max: number) => Math.max(0, Math.min(max, n + Math.round(dx / Math.min(24, 220 / max))));
type Hold = { id: number, slot: number, x: number, at: number, timer: any, on: boolean, max: number, n: number, /** палец повёл: от какого числа и места считать */ from?: [number, number] };
let hold: Hold | null = null, lastTap = { i: -1, t: 0 }; const dropEl = Object.assign(document.createElement('div'), { id: 'dropN', hidden: true }); document.body.append(dropEl);
const showDrop = () => { const g = hold!, r = $('hud').getBoundingClientRect(), k = r.width / 182; dropEl.innerHTML = `${g.n || '✕'}<small> / ${g.max}</small><i style="--w:${g.n / g.max * 100}%"></i>`; dropEl.classList.toggle('no', !g.n); dropEl.hidden = false;
  const w = dropEl.offsetWidth / 2 + 4; dropEl.style.left = Math.max(w, Math.min(innerWidth - w, r.left + (11 + 20 * g.slot) * k)) + 'px'; dropEl.style.top = r.top - 34 * k + 'px'; };
const endHold = () => { if (hold) { clearTimeout(hold.timer); clearInterval(hold.timer); } hold = null; dropEl.hidden = true; };
$('hud').addEventListener('contextmenu', e => e.preventDefault());
$('hud').addEventListener('pointerdown', e => {
  const r = $('hud').getBoundingClientRect(), i = Math.min(8, Math.max(0, Math.floor(((e.clientX - r.left) / r.width * 182 - 1) / 20)));
  st.slot = i; st.cur = st.hotbar[i]; if (/break|pick/.test(st.tool)) setTool(lastBuild); else ui();
  if (!walks() || e.pointerType === 'mouse') return; e.preventDefault(); endHold();
  if (lastTap.i === i && e.timeStamp - lastTap.t < 300) { lastTap.i = -1; navigator.vibrate?.(10); return swapOff(); }
  $('hud').setPointerCapture(e.pointerId); const g: Hold = hold = { id: e.pointerId, slot: i, x: e.clientX, at: e.timeStamp, timer: 0, on: false, max: 0, n: 1 };
  g.timer = setTimeout(() => { const it = pinv.items[i]; if (hold !== g || !it) return; g.on = true; g.max = own.survival ? it.count : maxStack(it.id); navigator.vibrate?.(10); showDrop();
    g.timer = setInterval(() => { if (hold !== g || !walks()) return endHold(); if (!g.from && g.n < g.max) { g.n++; showDrop(); } }, Math.max(35, Math.min(220, 2400 / g.max))); }, 350);
});
$('hud').addEventListener('pointermove', e => { const g = hold; if (!g || e.pointerId !== g.id) return; g.from ??= g.on && Math.abs(e.clientX - g.x) > 8 ? [g.n, e.clientX] : undefined; if (!g.on) { if (Math.abs(e.clientX - g.x) > 14) endHold(); return; }
  if (g.from) { const n = dropCount(g.from[0], e.clientX - g.from[1], g.max); if (n !== g.n) { g.n = n; showDrop(); } } });
$('hud').addEventListener('pointerup', e => { const g = hold; if (!g || e.pointerId !== g.id) return; endHold(); if (!g.on) { lastTap = { i: g.slot, t: e.timeStamp }; return; }
  const it = pinv.items[g.slot], n = Math.min(g.n, own.survival ? it?.count ?? 0 : g.max); if (!it || !n || !walks()) return; if (own.survival) { pinv.shrink(g.slot, n); toBar(); } own.drop({ ...it, count: n }); }); // в творческом предметы не кончаются
$('hud').addEventListener('pointercancel', endHold);
