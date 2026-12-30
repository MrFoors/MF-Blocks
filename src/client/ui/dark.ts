// Картинки окон игры и их тёмный вид. Без отрисовки — ими пользуется и главное меню
import * as mc from '../../core/assets/mc.ts';
import { decodePNG } from '../../core/assets/png.ts';
import { st } from '../state.ts';

// тёмный интерфейс — свой: те же текстуры игры, перекрашенные прямо в браузере (в репозитории чужих картинок нет)
const GRAY_ONLY = /\/error$|_progress$/, WHITE_EDGE = /button_highlighted$/; // у кнопки под курсором белая рамка остаётся белой
// книга рецептов: клетки, варианты и кнопки — серое темнеет, цветное (красное «не хватает», значки, сама книжка) остаётся цветным, чтобы различать; [серое, цветное]
const BOOK = ['slot_craftable', 'slot_uncraftable', 'slot_many_craftable', 'slot_many_uncraftable', ...['crafting_overlay', 'crafting_overlay_disabled', 'filter_disabled', 'filter_enabled'].flatMap(n => [n, n.replace('crafting_', 'furnace_').replace(/^filter/, 'furnace_filter')]), 'button', 'button_highlighted', 'page_forward', 'page_backward'];
const BOOK_K = (p: string): [number, number] | null => /recipe_book\/(slot_|crafting_overlay|furnace_overlay)/.test(p) ? [.24, .5] : /recipe_book\/(furnace_)?filter/.test(p) ? [.3, .85] : /recipe_book\/(button|page)/.test(p) ? [.52, 1] : /villager\/out_of_stock/.test(p) ? [.24, 1] : null;
export const DARK = new Set(['container/beacon', ...['button', 'button_highlighted', 'button_selected', 'button_disabled'].map(n => 'sprites/container/beacon/' + n), 'container/gamemode_switcher', 'sprites/gamemode_switcher/slot', 'sprites/gamemode_switcher/selection', ...['button', 'button_highlighted', 'button_disabled'].map(n => 'sprites/widget/' + n), 'recipe_book', ...['tab', 'tab_selected', 'overlay_recipe', ...BOOK].map(n => 'sprites/recipe_book/' + n), ...['furnace', 'blast_furnace', 'smoker'].flatMap(f => [`sprites/container/${f}/lit_progress`, `sprites/container/${f}/burn_progress`]), 'container/generic_54', 'container/hopper', 'container/dispenser', 'container/shulker_box', 'container/furnace', 'container/blast_furnace', 'container/smoker', 'container/crafter', 'container/brewing_stand', 'container/villager', 'container/horse', 'container/smithing', 'sprites/container/smithing/error', 'container/stonecutter', 'container/anvil', 'container/grindstone', 'container/loom', 'container/cartography_table', 'container/enchanting_table', ...['anvil', 'grindstone', 'loom', 'cartography_table'].map(n => `sprites/container/${n}/error`), ...['pattern', 'pattern_highlighted', 'pattern_selected', 'scroller', 'scroller_disabled'].map(n => 'sprites/container/loom/' + n), ...['enchantment_slot', 'enchantment_slot_disabled', 'enchantment_slot_highlighted'].map(n => 'sprites/container/enchanting_table/' + n), ...['recipe', 'recipe_highlighted', 'recipe_selected', 'scroller', 'scroller_disabled'].map(n => 'sprites/container/stonecutter/' + n), 'sprites/container/slot', 'sprites/container/horse/chest_slots', 'sprites/container/villager/scroller', 'sprites/container/villager/out_of_stock', 'sprites/container/villager/scroller_disabled', 'container/inventory', 'container/crafting_table', 'container/creative_inventory/tab_inventory', 'sprites/hud/hotbar', 'sprites/hud/hotbar_selection', 'sprites/hud/hotbar_offhand_left', 'container/creative_inventory/tab_items', 'container/creative_inventory/tab_item_search', 'sprites/container/creative_inventory/scroller', 'sprites/container/creative_inventory/scroller_disabled', ...[1,2,3,4,5,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_top_${k}${i}`)), ...[1,2,3,4,5,6,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_bottom_${k}${i}`))]);
document.documentElement.classList.toggle('light', !st.dark);
const darkUrl = new Map<string, string>();
export const darkTone = (v: number, k = .24) => Math.round(22 + v * k); // светло-серое окно игры → тёмно-серое, объём (свет/тень) сохраняется
/** слот «выбросить» (173, 112): крест на тёмном почти не виден — делаем красным с тенью снизу, фон — тёмно-красный */
function cross(src: ArrayLike<number>, d: Uint8ClampedArray, w: number) {
  const k = w / 256, x0 = 173 * k, y0 = 112 * k, n = 16 * k, on = (x: number, y: number) => y >= y0 && src[(y * w + x) * 4] < 90; // k — ресурспак крупнее
  for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) d.set(on(x, y) ? [226, 72, 60] : on(x, y - k) ? [38, 14, 14] : [78, 38, 38], (y * w + x) * 4);
}
export function makeDark(which: Iterable<string> = DARK) { // один раз при загрузке; не вышло — тёмная тема берёт обычные текстуры
  return Promise.all([...which].map(async p => {
    const r = await mc.cfetch(mc.texUrl('gui/' + p)); if (!r.ok) return;
    const im = await decodePNG(await r.arrayBuffer()), k = p.endsWith('selection') ? .55 : .24, d = new Uint8ClampedArray(im.data.subarray(0, im.w * im.h * 4));
    const bk = BOOK_K(p); if (bk) for (let i = 0; i < d.length; i += 4) { const col = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 14; if (col && bk[1] === 1) continue; for (let c = 0; c < 3; c++) d[i + c] = col ? d[i + c] * bk[1] : d[i + c] < 12 ? d[i + c] : darkTone(d[i + c], bk[0]); }
    const gray = GRAY_ONLY.test(p); // огонёк и стрелка печи: темнеет только серый фон, огонь и белое — как есть
    if (!bk) for (let i = 0; i < d.length; i += 4) { if (WHITE_EDGE.test(p) && d[i] >= 250) continue; if (gray && (d[i] !== d[i + 1] || d[i + 1] !== d[i + 2] || d[i] >= 250)) continue; d[i] = darkTone(d[i], k); d[i + 1] = darkTone(d[i + 1], k); d[i + 2] = darkTone(d[i + 2], k); } // рамка выбора — светлее, чтобы читалась
    if (p.endsWith('/tab_inventory')) cross(im.data, d, im.w);
    const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(d, im.w, im.h), 0, 0);
    darkUrl.set(p, c.toDataURL());
  }).map(x => x.catch(mc.noteErr)));
}
export const G = p => (st.dark && darkUrl.get(p)) || mc.texUrl('gui/' + p);
