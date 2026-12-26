// ─── ТОЧИЛО ──────────────────────────────────────────────────────────────
// Окно как в игре (GrindstoneScreen, 176×166): две вещи и результат. Правила — core/player/grindstone.ts
import * as mc from '../../core/assets/mc.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { Grindstone } from '../../core/player/grindstone.ts';
import { sendXp, world } from '../../editor/edit.ts';
import { gfx } from '../../render/scene.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 176, H = 166; let gs: Grindstone | null = null, key = '', S = 2;
export function openGrindstone(k: string) {
  if (!cont.hidden) return; key = k; mc.loadTips(); document.exitPointerLock?.(); const at = k.split(',').map(Number);
  gs = new Grindstone(pinv, it => own.drop(it), n => { sound('block.grindstone.use', 1, Math.random() * .1 + .9, at); if (n) sendXp([at[0] + .5, at[1] + .5, at[2] + .5], n); });
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/grindstone')}')"></div><div class="ct" style="left:8px;top:6px">${L('container.grindstone_title', 'Repair & Disenchant')}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div>`
    + `<img id="gsErr" class="px" alt="" hidden src="${G('sprites/container/grindstone/error')}" style="position:absolute;left:92px;top:31px;width:28px;height:21px">` + slotHtml(0, 49, 19) + slotHtml(1, 49, 40) + slotHtml(2, 129, 34) + Array.from({ length: 36 }, (_, i) => slotHtml(3 + i, 8 + i % 9 * 18, i < 27 ? 84 + Math.floor(i / 9) * 18 : 142)).join('');
  cont.hidden = false; layout(); draw();
}
function close() { if (!gs) return; gs.close(); gs = null; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (gs && !world.get(key)?.startsWith('minecraft:grindstone')) close(); }); // сломали
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
function draw() { if (!gs) return; drawSlots(cbox, gs.menu, S); cbox.querySelector<HTMLElement>('#gsErr')!.hidden = !gs.wrong; }
bindSlots(cont, { menu: () => gs?.menu ?? null, S: () => S, changed: () => { toBar(); draw(); }, close, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
addEventListener('keydown', e => { if (gs && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (gs) { layout(); draw(); } });
