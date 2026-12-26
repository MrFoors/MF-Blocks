// ─── СТОЛ КАРТОГРАФА ─────────────────────────────────────────────────────
// Окно как в игре (CartographyTableScreen, 176×166): карта, что к ней — и посередине картинка того, что выйдет. Правила — core/player/cartography.ts
import * as mc from '../../core/assets/mc.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { Cartography } from '../../core/player/cartography.ts';
import { bare } from '../../core/player/inventory.ts';
import { world } from '../../editor/edit.ts';
import { paintChart, view } from '../../render/item/chart.ts';
import { gfx } from '../../render/scene.ts';
import { chart, idOf, tidy } from '../charts.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 176, H = 166, SP = 'sprites/container/cartography_table/';
let ct: Cartography | null = null, key = '', S = 2, timer: ReturnType<typeof setInterval> | undefined;
export function openCartography(k: string) {
  if (!cont.hidden) return; key = k; mc.loadTips(); document.exitPointerLock?.(); if (tidy()) toBar();
  ct = new Cartography(pinv, it => own.drop(it), it => { const m = chart(idOf(it)!); return m ? !!m.lock : null; }, () => sound('ui.cartography_table.take_result', 1, 1, k.split(',').map(Number)));
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/cartography_table')}')"></div><div class="ct" style="left:8px;top:4px">${L('container.cartography_table', 'Cartography Table')}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div>`
    + `<div id="ctView" style="position:absolute;inset:0;pointer-events:none"></div>` + [15, 52].map((y, i) => slotHtml(i, 15, y)).join('') + slotHtml(2, 145, 39) + Array.from({ length: 36 }, (_, i) => slotHtml(3 + i, 8 + i % 9 * 18, i < 27 ? 84 + Math.floor(i / 9) * 18 : 142)).join('');
  cont.hidden = false; layout(); draw(); timer = setInterval(sheet, 200); // картинка карты может ещё читаться
}
function close() { if (!ct) return; clearInterval(timer); ct.close(); ct = null; shown = ''; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; tidy(); toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (ct && !world.get(key)?.startsWith('minecraft:cartography_table')) close(); }); // сломали
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
let shown = '';
/** середина окна (extractResultingMap): листок и на нём карта */
function sheet() {
  const box = cbox.querySelector<HTMLElement>('#ctView'); if (!ct || !box) return; const [map, add] = ct.input, id = idOf(map), v = id === null ? null : view.of(id), k = add ? bare(add.id) : '', bad = !!v && (k === 'paper' || k === 'glass_pane') && !ct.result, stay = !!v?.m.lock || bad;
  const key = [id, v?.ver, JSON.stringify(v?.marks), k, bad].join(); if (key === shown && box.childElementCount) return; shown = key; box.innerHTML = '';
  const im = (n: string, x: number, y: number, w: number, h: number) => box.insertAdjacentHTML('beforeend', `<img class="px" alt="" src="${G(SP + n)}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px">`);
  const pic = (x: number, y: number, s: number) => { if (!v) return; const c = document.createElement('canvas'); Object.assign(c.style, { position: 'absolute', left: x + 'px', top: y + 'px', width: 128 * s + 'px', height: 128 * s + 'px', imageRendering: 'pixelated' }); box.append(c); paintChart(c, v); };
  if (bad) im('error', 35, 31, 28, 21);
  if (k === 'paper' && !stay) { im('scaled_map', 67, 13, 66, 66); pic(85, 31, .226); } else if (k === 'map') { im('duplicated_map', 83, 13, 50, 66); pic(86, 16, .34); im('duplicated_map', 67, 29, 50, 66); pic(70, 32, .34); }
  else { im('map', 67, 13, 66, 66); pic(71, 17, .45); if (k === 'glass_pane') im('locked', 118, 60, 10, 14); }
}
function draw() { if (!ct) return; drawSlots(cbox, ct.menu, S); sheet(); }
bindSlots(cont, { menu: () => ct?.menu ?? null, S: () => S, changed: () => { tidy(); toBar(); draw(); }, close, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
addEventListener('keydown', e => { if (ct && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (ct) { layout(); draw(); } });
