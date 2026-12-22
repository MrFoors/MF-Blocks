import '../../editor/tools.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../../core/assets/mc.ts';
import { st } from '../state.ts';
import { $ } from '../text.ts';
import { decodePNG } from '../../core/assets/png.ts';
import { LAND, gfx } from '../../render/scene.ts';
import { setIcon } from '../../render/icons.ts';
import { lastBuild, setTool, ui } from '../../editor/tools.ts';
import { own, pinv } from '../inv.ts';
import { bar, damageOf } from '../../core/player/gear.ts';
import type { It } from '../../core/player/inventory.ts';
import { inv, layoutInv } from './inventory.ts';

// ─── ХОТБАР НА ЭКРАНЕ (текстуры игры) ────────────────────────────────────
// тёмный интерфейс — свой: те же текстуры игры, перекрашенные прямо в браузере (в репозитории чужих картинок нет)
const GRAY_ONLY = /_progress$/;
// книга рецептов: клетки, варианты и кнопки — серое темнеет, цветное (красное «не хватает», значки, сама книжка) остаётся цветным, чтобы различать; [серое, цветное]
const BOOK = ['slot_craftable', 'slot_uncraftable', 'slot_many_craftable', 'slot_many_uncraftable', ...['crafting_overlay', 'crafting_overlay_disabled', 'filter_disabled', 'filter_enabled'].flatMap(n => [n, n.replace('crafting_', 'furnace_').replace(/^filter/, 'furnace_filter')]), 'button', 'button_highlighted', 'page_forward', 'page_backward'];
const BOOK_K = (p: string): [number, number] | null => /recipe_book\/(slot_|crafting_overlay|furnace_overlay)/.test(p) ? [.24, .5] : /recipe_book\/(furnace_)?filter/.test(p) ? [.3, .85] : /recipe_book\/(button|page)/.test(p) ? [.52, 1] : null;
export const DARK = new Set(['recipe_book', ...['tab', 'tab_selected', 'overlay_recipe', ...BOOK].map(n => 'sprites/recipe_book/' + n), ...['furnace', 'blast_furnace', 'smoker'].flatMap(f => [`sprites/container/${f}/lit_progress`, `sprites/container/${f}/burn_progress`]), 'container/generic_54', 'container/hopper', 'container/dispenser', 'container/shulker_box', 'container/furnace', 'container/blast_furnace', 'container/smoker', 'container/crafter', 'container/brewing_stand', 'container/inventory', 'container/crafting_table', 'container/creative_inventory/tab_inventory', 'sprites/hud/hotbar', 'sprites/hud/hotbar_selection', 'container/creative_inventory/tab_items', 'container/creative_inventory/tab_item_search', 'sprites/container/creative_inventory/scroller', 'sprites/container/creative_inventory/scroller_disabled', ...[1,2,3,4,5,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_top_${k}${i}`)), ...[1,2,3,4,5,6,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_bottom_${k}${i}`))]);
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
export function hud() {
  const h = $('hud');
  if (hudDark !== st.dark || !h.firstChild) {
    hudDark = st.dark;
    h.innerHTML = `<img class="bg px" src="${G('sprites/hud/hotbar')}" alt=""><img class="sel px" src="${G('sprites/hud/hotbar_selection')}" alt="">` +
      st.hotbar.map((_, i) => `<img class="it" data-i="${i}" style="left:${3 + 20 * i}px" alt="">`).join('') + st.hotbar.map((_, i) => `<b class="cnt" style="left:${3 + 20 * i}px;top:3px"></b>`).join('');
  }
  (h.children[1] as HTMLElement).style.left = 20 * st.slot - 1 + 'px';
  for (let i = 0; i < 9; i++) { setIcon(h.children[2 + i], st.hotbar[i]); const it = pinv.items[i], n = own.survival ? it?.count ?? 0 : 0, b = h.children[11 + i] as HTMLElement, k = n + '|' + (it ? damageOf(it) + it.id : ''); if (b.dataset.n !== k) { b.dataset.n = k; b.innerHTML = barHtml(it) + countHtml(n); } } // числа — в выживании: там предметы тратятся
}
export function sizeHud() {
  // телефон лёжа: по бокам кнопки под большие пальцы (~90 px с каждой стороны), хотбар не выше ~50 px — место под постройку
  const land = LAND.matches, avail = innerWidth - (land ? 2 * 96 : 8) - $('more').offsetWidth - 4, dpr = devicePixelRatio; // целый масштаб в точках экрана — все пиксели одного размера
  const want = Math.min(avail / 182, land ? Math.min(50, innerHeight * .135) / 22 : 3); // вверх, если влезает и не выше предела; низкий экран (сайт с адресной строкой) — меньше
  // шаг — четверть точки экрана: раньше масштаб округлялся до целой точки, и на узком телефоне стоя (и при dpr 1) хотбар выходил ×1 — крошечный
  let S = Math.max(1, Math.floor(want * dpr * 4) / 4) / dpr;
  if (gfx.gui) S = Math.max(1 / dpr, Math.min(gfx.gui, Math.floor(avail / 182 * dpr * 4) / 4 / dpr)); // масштаб интерфейса из настроек — не больше, чем влезает (тоже без округления до целого)
  $('hud').style.transform = `scale(${S})`; $('hudW').style.width = 182 * S + 'px'; $('hudW').style.height = 22 * S + 'px';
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
$('hud').addEventListener('pointerdown', e => {
  const r = $('hud').getBoundingClientRect(), i = Math.min(8, Math.max(0, Math.floor(((e.clientX - r.left) / r.width * 182 - 1) / 20)));
  st.slot = i; st.cur = st.hotbar[i]; if (/break|pick/.test(st.tool)) setTool(lastBuild); else ui();
});
