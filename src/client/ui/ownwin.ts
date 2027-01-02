// ─── СВОЙ ИНВЕНТАРЬ И ВЕРСТАК ────────────────────────────────────────────
// Инвентарь выживания (InventoryScreen, 176×166): броня слева, игрок в чёрном окошке, вторая рука, крафт 2×2; верстак (CraftingScreen) — крафт 3×3.
// Вкладка «Инвентарь выживания» творческого окна (tab_inventory, 195×136) — те же слоты без крафта и слот «выбросить».
import { cap } from './scale.ts';
import * as mc from '../../core/assets/mc.ts';
import { $ } from '../text.ts';
import { G } from './hotbar.ts';
import { world } from '../../editor/edit.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { own, pinv, toBar, nameOf } from '../inv.ts';
import { ownMenu, tableMenu, type Menu, type It } from '../../core/player/inventory.ts';
import { fxShow } from './fxList.ts';
import { bookBack, bookFit, closeBook, openBook, refresh as bookDraw } from './book.ts';
import { bindSlots, drawSlots, slotHtml, L } from './slots.ts';
import { hand, hideTip, invHook, tipFor } from './inventory.ts';
import { drawDoll, parts, setSkin } from '../../render/player.ts';
import { armorReady } from '../../render/armor.ts';
import { ir } from '../../render/icons.ts';
import { mySkin } from '../walk.ts';
import { st } from '../state.ts';

export const ownEl = $('own'), obox = $('ownBox');
let menu: Menu | null = null, grid: (It | null)[] = [], S = 2, table: string | null = null;
const drop = (it: It) => own.drop(it);
const icon = (n: string) => `<img class="px bgi" src="${mc.texUrl('gui/sprites/container/slot/' + n)}" alt="">`, ARMOR = ['helmet', 'chestplate', 'leggings', 'boots'];
const std = (from: number, y: number) => Array.from({ length: 36 }, (_, i) => slotHtml(from + i, 8 + i % 9 * 18, i < 27 ? y + Math.floor(i / 9) * 18 : y + 58)).join('');
/** k — клетка верстака; нет — свой инвентарь */
export function openOwn(k: string | null = null) {
  mc.loadTips();
  table = k; grid = Array(k ? 9 : 4).fill(null); menu = k ? tableMenu(pinv, grid, drop) : ownMenu(pinv, grid, drop); document.exitPointerLock?.();
  const w = k ? 3 : 2, gx = k ? 30 : 98, gy = k ? 17 : 18, cells = grid.map((_, i) => slotHtml(1 + i, gx + i % w * 18, gy + Math.floor(i / w) * 18)).join('');
  obox.innerHTML = `<div class="cbg win" style="height:166px;background-image:url('${G(k ? 'container/crafting_table' : 'container/inventory')}')"></div>` +
    `<div class="ct" style="left:${k ? 29 : 97}px;top:6px">${L('container.crafting', 'Crafting')}</div>` + (k ? `<div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div>` : '') +
    (k ? slotHtml(0, 124, 35) + cells + std(10, 84) : slotHtml(0, 154, 28) + cells + ARMOR.map((a, i) => slotHtml(5 + i, 8, 8 + i * 18, icon(a))).join('') + std(9, 84) + slotHtml(45, 77, 62, icon('shield')) + '<canvas class="doll" style="left:26px;top:8px;width:49px;height:70px"></canvas>');
  ownEl.hidden = false; layout(); draw(); if (!k) fxShow(() => { const r = obox.getBoundingClientRect(); return [r.right, r.top, S]; });
  openBook({ box: obox, type: 'crafting', menu: () => menu, gw: w, grid: grid.map((_, i) => 1 + i), result: 0, big: !!k, at: k ? [5, 34] : [104, 61], S: () => S, changed: () => { toBar(); draw(); }, relayout: () => { layout(); draw(); } });
}
export function closeOwn() { if (!menu) return; closeBook(); fxShow(null); menu.close(grid); menu = null; table = null; ownEl.hidden = true; hideTip(); drawSlots(obox, null, S); toBar(); }
function layout() {
  S = Math.min((innerWidth - 12) / 176, (innerHeight - 24) / 166); S = cap(S);
  let left; [S, left] = bookFit(176, S);
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(obox.style, { transform: `scale(${S})`, left: dp(left), top: dp((innerHeight - 166 * S) / 2), width: '176px', height: '166px' });
}
const draw = () => { drawSlots(obox, menu, S); doll(obox, S); bookDraw(); };
bindSlots(ownEl, { menu: () => menu, S: () => S, changed: () => { toBar(); draw(); }, close: closeOwn, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
cellListeners.add(() => { if (table && !world.get(table)?.startsWith('minecraft:crafting_table')) closeOwn(); }); // верстак сломали
addEventListener('resize', () => { if (menu) { layout(); draw(); } });
addEventListener('keydown', e => { if (menu && (e.code === 'Escape' || e.code === 'KeyE' && (e.target as HTMLElement).tagName !== 'INPUT')) { e.preventDefault(); e.stopImmediatePropagation(); if (e.code !== 'Escape' || !bookBack()) closeOwn(); } }, { capture: true });

// ─── вкладка творческого окна (CreativeModeInventoryScreen.selectTab, тип INVENTORY) ───
let cm: Menu | null = null, cs = () => 2, croot: HTMLElement | null = null; const none: (It | null)[] = [null, null, null, null];
const cdraw = () => { if (croot) { drawSlots(croot, cm, cs()); doll(croot, cs()); } };
own.table = openOwn; armorReady.f = () => { if (menu) doll(obox, S); else if (croot && cm) doll(croot, cs()); };
invHook.own = () => { if (!own.survival) return false; openOwn(); return true; };
invHook.tab = (root, scale) => { // root — слой поверх окна 195×136
  cs = scale; if (!root) { if (cm) { hand.carried = cm.carried; cm.carried = null; cm.close(); toBar(); drawSlots(obox, null, 1); } cm = null; return; }
  const m = ownMenu(pinv, none, drop); m.slots.push({ get: () => null, set: () => { }, clear: () => { pinv.items.fill(null); } }); m.carried = cm ? cm.carried : hand.carried; hand.carried = null; cm = m; // взятое переходит вместе с вкладкой
  if (croot !== root) { croot = root; bindSlots(root, { menu: () => cm, S: () => cs(), changed: () => { toBar(); cdraw(); }, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, cs(), it) }); }
  root.innerHTML = [0, 1, 2, 3].map(i => slotHtml(5 + i, 54 + (i >> 1) * 54, 6 + (i & 1) * 27, icon(ARMOR[i]))).join('') + slotHtml(45, 35, 20, icon('shield')) +
    Array.from({ length: 36 }, (_, i) => slotHtml(9 + i, 9 + i % 9 * 18, i < 27 ? 54 + Math.floor(i / 9) * 18 : 112)).join('') + slotHtml(46, 173, 112) + '<canvas class="doll" style="left:73px;top:6px;width:32px;height:43px"></canvas>';
  cdraw();
};
/** игрок в окошке: смотрит на палец / мышь (InventoryScreen.extractEntityInInventoryFollowsMouse) */
let mx = innerWidth / 2, my = innerHeight / 2, dollT = 0;
function doll(root: HTMLElement, s: number) { const c = root.querySelector<HTMLCanvasElement>('.doll'); if (!c) return; if (!parts.head) { setSkin(mySkin()).then(() => { if (menu || cm) doll(root, s); }).catch(() => { }); return; } // в редакторе скин ещё не загружен
  const r = c.getBoundingClientRect(); if (r.width) drawDoll(ir, c, r.width * devicePixelRatio, r.height * devicePixelRatio, (r.left + r.width / 2 - mx) / s, (r.top + r.height / 2 - my) / s, c.offsetHeight > 60 ? 30 : 20, c.offsetHeight, st.cur || null, pinv.items[40] ? nameOf(pinv.items[40]) : null, pinv.items.slice(36, 40)); }
addEventListener('pointermove', e => { if (!menu && !cm) return; mx = e.clientX; my = e.clientY; if (!dollT) dollT = requestAnimationFrame(() => { dollT = 0; if (menu) doll(obox, S); else if (croot && cm) doll(croot, cs()); }); }, { capture: true });
