// ─── ОКНО ЛОШАДИ, ОСЛА, МУЛА ─────────────────────────────────────────────
// Как в игре (HorseInventoryScreen, HorseInventoryMenu, 176×166): слот седла, у лошади — брони, у осла и мула с сундуком — ещё 15; в окошке — само животное, внизу — свой инвентарь.
// Открыть: верхом — инвентарь (E), рядом — присесть и нажать ПКМ. Что на лошади — знает ядро (core/entity/animal/horse.ts), здесь — копия. Живёт в слое окон контейнеров (#cont)
import * as mc from '../../core/assets/mc.ts';
import { gfx } from '../../render/scene.ts';
import { ir } from '../../render/icons.ts';
import { mobDoll, mobView } from '../../render/mobs.ts';
import { coreHooks, sendStable } from '../../editor/edit.ts';
import type { Gear } from '../../core/entity/mob.ts';
import { bare, boxMenu, same, type It, type Menu, type Slot } from '../../core/player/inventory.ts';
import { maxStack } from '../../core/world/containers.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 176, H = 166, M = 'minecraft:', armorOf = (it: It, type: string) => (sea(type) ? /^(\w+)_nautilus_armor$/ : /^(\w+)_horse_armor$/).exec(bare(it.id))?.[1], sea = (type: string) => type.endsWith('nautilus'), lama = (type: string) => type.endsWith('llama'), carpetOf = (it: It) => /^(?!moss|pale)\w+_carpet$/.test(bare(it.id));
let id = 0, menu: Menu | null = null, S = 2;
/** слоты: седло, броня (только лошади), сундук. Меняем у себя и сразу говорим ядру */
function slots(type: string, g: Gear): Slot[] {
  const tell = (slot: number, it: It | null) => sendStable(id, { slot, it });
  let saddle: It | null = g.saddle ? { id: M + 'saddle', count: 1 } : null, armor: It | null = g.barding ? { id: M + g.barding + (lama(type) ? '_carpet' : sea(type) ? '_nautilus_armor' : '_horse_armor'), count: 1 } : null; const pack: (It | null)[] = Array(g.room).fill(null); for (const { Slot: n, ...it } of g.pack ?? []) pack[n] = it;
  return [{ get: () => saddle, set: v => { saddle = v; tell(0, v); }, place: it => !lama(type) && bare(it.id) === 'saddle', max: () => 1 }, { get: () => armor, set: v => { armor = v; tell(1, v); }, place: it => lama(type) ? carpetOf(it) : /^(zombie_)?horse$|nautilus$/.test(type) && !!armorOf(it, type), max: () => 1 },
    ...(g.pack ? pack.map((_, i): Slot => ({ get: () => pack[i], set: v => { pack[i] = v; tell(2 + i, v); } })) : [])];
}
function open(e: number, g: Gear) {
  const v = mobView(e); if (!v || !cont.hidden) return; id = e; mc.loadTips(); document.exitPointerLock?.(); const own1 = slots(v.type, g), n = own1.length;
  // quickMoveStack: броня и седло — в свой пустой слот, остальное — в сундук, полон — хотбар ↔ инвентарь
  menu = boxMenu(pinv, own1, it => [1, 0].filter(i => own1[i].place!(it) && !own1[i].get()).map(i => [i, i + 1] as [number, number]).slice(0, 1).concat(own1.slice(2).some(s => { const c = s.get(); return !c || same(c, it) && c.count < maxStack(it.id); }) ? [[2, n]] : []), it => own.drop(it));
  const spr = (p: string, x: number, y: number, w: number, h: number) => `<div class="px vs" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background-size:100% 100%;background-image:url('${G('sprites/container/' + p)}')"></div>`, ghost = (p: string) => `<img class="px bgi" src="${mc.texUrl('gui/sprites/container/slot/' + p)}" alt="">`;
  const body = /^(zombie_)?horse$|nautilus$/.test(v.type) || lama(v.type);
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G(sea(v.type) ? 'container/nautilus' : 'container/horse')}')"></div>` + (g.pack ? spr('horse/chest_slots', 79, 17, g.room / 3 * 18, 54).replace('100% 100%', '90px 54px') : '') + (lama(v.type) ? '' : spr('slot', 7, 17, 18, 18)) + (body ? spr('slot', 7, 35, 18, 18) : '')
    + `<div class="ct" style="left:8px;top:6px">${L('entity.minecraft.' + v.type, v.type)}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div><canvas class="doll" id="steed" style="left:26px;top:18px;width:52px;height:52px"></canvas>`
    + (lama(v.type) ? '' : slotHtml(0, 8, 18, ghost('saddle'))) + (body ? slotHtml(1, 8, 36, ghost(lama(v.type) ? 'llama_armor' : sea(v.type) ? 'nautilus_armor_inventory' : 'horse_armor')) : '') + own1.slice(2).map((_, i) => slotHtml(2 + i, 80 + i % (g.room / 3) * 18, 18 + Math.floor(i / (g.room / 3)) * 18)).join('')
    + Array.from({ length: 36 }, (_, k) => slotHtml(n + k, 8 + k % 9 * 18, k < 27 ? 84 + Math.floor(k / 9) * 18 : 142)).join('');
  cont.hidden = false; layout(); draw(); const live = () => { timer = requestAnimationFrame(live); doll(); }; timer = requestAnimationFrame(live); // каждый кадр: следит за мышью, машет хвостом, надели седло — видно сразу
}
let timer = 0, mx = innerWidth / 2, my = innerHeight / 2;
function close(tell = true) { if (!menu) return; cancelAnimationFrame(timer); if (tell) sendStable(id, { open: false }); menu.close(); menu = null; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
coreHooks.gear = (e, g) => { if (g) open(e, g); else if (e === id) close(false); };
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
const draw = () => { drawSlots(cbox, menu, S); doll(); };
function doll() {
  const c = menu && cbox.querySelector<HTMLCanvasElement>('#steed'); if (!c) return; const r = c.getBoundingClientRect(), a = (v: number) => Math.atan(v / S / 40) * 20; if (!mobView(id)) return close(false);
  mobDoll(id, ir, c, r.width * devicePixelRatio, r.height * devicePixelRatio, 52, a(r.left + r.width / 2 - mx), a(r.top + r.height / 2 - my));
}
bindSlots(cont, { menu: () => menu, S: () => S, changed: () => { toBar(); draw(); }, close: () => close(), tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
addEventListener('keydown', e => { if (menu && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; }, { capture: true, passive: true });
addEventListener('resize', () => { if (menu) { layout(); draw(); } });
