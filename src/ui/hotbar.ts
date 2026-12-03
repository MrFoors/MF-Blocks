import './tools.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../engine/mc.ts';
import { st } from '../app/state.ts';
import { $ } from '../app/text.ts';
import { LAND } from '../app/scene.ts';
import { icon } from '../app/icons.ts';
import { lastBuild, setTool, ui } from './tools.ts';
import { inv, openInv } from './inventory.ts';

// ─── ХОТБАР НА ЭКРАНЕ (текстуры игры) ────────────────────────────────────
// тёмный интерфейс: текстуры из Default Dark Mode (nebulr, CC BY-NC-SA 4.0) лежат в public/ddm, остальное — из игры
export const DARK = new Set(['sprites/hud/hotbar', 'sprites/hud/hotbar_selection', 'container/creative_inventory/tab_items', 'container/creative_inventory/tab_item_search', 'sprites/container/creative_inventory/scroller', 'sprites/container/creative_inventory/scroller_disabled', ...[1,2,3,4,5,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_top_${k}${i}`))]);
 document.documentElement.classList.toggle('light', !st.dark);
export const G = p => st.dark && DARK.has(p) ? './ddm/' + p + '.png' : mc.texUrl('gui/' + p);
export let hudKey = '';
export function hud() {
  const k = st.hotbar.join() + st.slot; if (k === hudKey) return; hudKey = k;
  $('hud').innerHTML = `<img class="bg px" src="${G('sprites/hud/hotbar')}" alt=""><img class="sel px" style="left:${20 * st.slot - 1}px" src="${G('sprites/hud/hotbar_selection')}" alt="">` +
    st.hotbar.map((n, i) => `<img class="it" data-i="${i}" style="left:${3 + 20 * i}px" alt="">`).join('');
  st.hotbar.forEach((n, i) => n && icon(n).then(u => { const im = $('hud').querySelector<HTMLImageElement>(`[data-i="${i}"]`); if (im && st.hotbar[i] === n) im.src = u; }));
}
export function sizeHud() {
  // телефон лёжа: по бокам кнопки под большие пальцы (~90 px с каждой стороны), хотбар не выше ~50 px — место под постройку
  const land = LAND.matches, avail = innerWidth - (land ? 2 * 96 : 8) - $('more').offsetWidth - 4, dpr = devicePixelRatio; // целый масштаб в точках экрана — все пиксели одного размера
  const want = Math.min(avail / 182, land ? 50 / 22 : 3); // вверх, если влезает и не выше предела
  let S = Math.max(1, Math.ceil(want * dpr)) / dpr; if (182 * S > avail || (land && 22 * S > 50)) S = Math.max(1, Math.floor(want * dpr)) / dpr;
  $('hud').style.transform = `scale(${S})`; $('hudW').style.width = 182 * S + 'px'; $('hudW').style.height = 22 * S + 'px';
  document.documentElement.style.setProperty('--fh', document.querySelector('footer').offsetHeight + 'px');
}
addEventListener('resize', () => { sizeHud(); if (!inv.hidden) openInv(); });
$('hud').addEventListener('pointerdown', e => {
  const r = $('hud').getBoundingClientRect(), i = Math.min(8, Math.max(0, Math.floor(((e.clientX - r.left) / r.width * 182 - 1) / 20)));
  st.slot = i; st.cur = st.hotbar[i]; if (/break|pick/.test(st.tool)) setTool(lastBuild); else ui();
});
