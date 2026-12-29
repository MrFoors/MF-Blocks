import '../../editor/tools.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../../core/assets/mc.ts';
import { st } from '../state.ts';
import { $ } from '../text.ts';
import { decodePNG } from '../../core/assets/png.ts';
import { LAND, gfx } from '../../render/scene.ts';
import { setIcon } from '../../render/icons.ts';
import { lastBuild, setTool, ui } from '../../editor/tools.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { Count } from './count.ts';
import { FULL, isBundle, weight } from '../../core/world/bundle.ts';
import { maxStack } from '../../core/world/containers.ts';
import { bar, damageOf } from '../../core/player/gear.ts';
import { OFFHAND, shines, type It } from '../../core/player/inventory.ts';
import { inv, layoutInv } from './inventory.ts';
import { DARK, G, darkTone, makeDark } from './dark.ts';
export { DARK, G, darkTone, makeDark };

// ─── ХОТБАР НА ЭКРАНЕ (текстуры игры) ────────────────────────────────────
// хотбар собирается один раз (и при смене темы); выбор слота — только сдвиг рамки, смена предмета — только его иконка.
// Как в игре: всё меняется в том же кадре, без пересборки картинок (раньше каждый выбор слота пересобирал хотбар — до 0,1–0,15 с)
/** число на предмете — шрифтом игры (font/ascii.png, цифра 5×7, шаг 6), как ItemRenderer: правый край на x+17, сверху y+9,
 *  тень на 1 вправо-вниз цветом в 4 раза темнее (0x3F3F3F) */
export function countHtml(n: number, one = false) {
  if (n <= 1 && !one) return ''; const s = String(n), url = mc.texUrl('font/ascii'), x0 = 17 - s.length * 6;
  const g = (ch: string, x: number, y: number, sh: boolean) => { const c = ch.charCodeAt(0); return `<i class="${sh ? 'sh' : ''}" style="left:${x}px;top:${y}px;background-image:url('${url}');background-position:${-(c % 16) * 8}px ${-(c >> 4) * 8}px"></i>`; };
  return [...s].map((ch, i) => g(ch, x0 + i * 6 + 1, 10, true)).join('') + [...s].map((ch, i) => g(ch, x0 + i * 6, 9, false)).join('');
}
/** полоска прочности (GuiGraphics.itemBar): 13×2 снизу, поверх — число */
export const barHtml = (it: It | null | undefined) => { const w = isBundle(it) ? weight(it!) : 0, b = w ? { w: Math.min(13, 1 + Math.floor(w * 12 / FULL)), c: w >= FULL ? '#f55' : '#7087ff' } : it && bar(it); return b ? `<u class="dur"><s style="width:${b.w}px;background:${'c' in b ? b.c : `hsl(${b.hue} 100% 50%)`}"></s></u>` : ''; };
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
  own.warm();
  const off = walks() ? pinv.items[OFFHAND] : null, [obg, oit, ocnt] = [20, 21, 22].map(i => h.children[i] as HTMLElement); obg.hidden = !off; setIcon(oit, off ? nameOf(off) : '', shines(off)); oit.style.display = off ? '' : 'none'; ocnt.innerHTML = off ? decor(off) : '';
  if (offOn !== !!off) { offOn = !!off; sizeHud(); }
  (h.children[1] as HTMLElement).style.left = 20 * st.slot - 1 + 'px';
  for (let i = 0; i < 9; i++) { const it = pinv.items[i]; setIcon(h.children[2 + i], st.hotbar[i], it ? shines(it) : undefined); const n = it?.count ?? 0, b = h.children[11 + i] as HTMLElement, k = n + '|' + (it ? damageOf(it) + it.id + (isBundle(it) ? weight(it) : '') : ''); if (b.dataset.n !== k) { b.dataset.n = k; b.innerHTML = barHtml(it) + countHtml(n); } } // числа — всегда, как в игре (просил пользователь 2026-12-22)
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
type Hold = { id: number, slot: number, x: number, timer: any, cnt?: Count }; let hold: Hold | null = null, lastTap = { i: -1, t: 0 };
const endHold = () => { if (hold) clearTimeout(hold.timer); hold?.cnt?.end(); hold = null; };
$('hud').addEventListener('contextmenu', e => e.preventDefault());
$('hud').addEventListener('pointerdown', e => {
  const r = $('hud').getBoundingClientRect(), i = Math.min(8, Math.max(0, Math.floor(((e.clientX - r.left) / r.width * 182 - 1) / 20)));
  st.slot = i; st.cur = st.hotbar[i]; if (/break|pick/.test(st.tool)) setTool(lastBuild); else ui();
  if (!walks() || e.pointerType === 'mouse') return; e.preventDefault(); endHold();
  if (lastTap.i === i && e.timeStamp - lastTap.t < 300) { lastTap.i = -1; navigator.vibrate?.(10); return swapOff(); }
  $('hud').setPointerCapture(e.pointerId); const g: Hold = hold = { id: e.pointerId, slot: i, x: e.clientX, timer: 0 };
  g.timer = setTimeout(() => { const it = pinv.items[i]; if (hold !== g || !it || !walks()) return; navigator.vibrate?.(10);
    g.cnt = new Count(1, own.survival ? it.count : maxStack(it.id), () => { const r = $('hud').getBoundingClientRect(), k = r.width / 182; return [r.left + (11 + 20 * i) * k, r.top - 34 * k]; }, true); }, 350);
});
$('hud').addEventListener('pointermove', e => { const g = hold; if (!g || e.pointerId !== g.id || Math.abs(e.clientX - g.x) <= 8) return; if (!g.cnt) { if (Math.abs(e.clientX - g.x) > 14) endHold(); return; } g.x = NaN; g.cnt.move(e.clientX); });
$('hud').addEventListener('pointerup', e => { const g = hold; if (!g || e.pointerId !== g.id) return; endHold(); if (!g.cnt) { lastTap = { i: g.slot, t: e.timeStamp }; return; }
  const it = pinv.items[g.slot], n = Math.min(g.cnt.n, own.survival ? it?.count ?? 0 : g.cnt.max); if (!it || !n || !walks()) return; if (own.survival) { pinv.shrink(g.slot, n); toBar(); } own.drop({ ...it, count: n }); }); // в творческом предметы не кончаются
$('hud').addEventListener('pointercancel', endHold);
