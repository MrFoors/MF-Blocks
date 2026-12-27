// ─── НАКОВАЛЬНЯ ──────────────────────────────────────────────────────────
// Окно как в игре (AnvilScreen, 176×166): вещь, добавка, результат, поле имени и цена в уровнях. Правила — core/player/anvil.ts
import * as mc from '../../core/assets/mc.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { CHIP } from '../../core/entity/falling.ts';
import { Anvil, NAME_MAX, TOO, WEAR, cleanName } from '../../core/player/anvil.ts';
import type { It } from '../../core/player/inventory.ts';
import { customOf, titleOf } from '../../core/world/pages.ts';
import { edit, world } from '../../editor/edit.ts';
import { gfx } from '../../render/scene.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { walker } from '../walk.ts';
import { cbox, cont, guest } from './container.ts';
import { widthOf } from './font.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 176, H = 166, HERE = /^minecraft:(chipped_|damaged_)?anvil\b/; let av: Anvil | null = null, key = '', S = 2, was = '';
const label = (it: It) => customOf(it) || titleOf(it) || mc.nameOf(nameOf(it)), field = () => cbox.querySelector<HTMLInputElement>('#avName'), typing = () => document.activeElement === field();
/** взял результат: уровни и износ самой наковальни (onTake) */
function made(cost: number) {
  const l = walker?.life, at = key.split(',').map(Number), s = world.get(key), pitch = Math.random() * .1 + .9; if (l && cost) { l.lvl -= cost; if (l.lvl < 0) { l.lvl = 0; l.xp = 0; } }
  const next = own.survival && s && Math.random() < WEAR ? CHIP[mc.parse(s).name] : undefined; sound(next === null ? 'block.anvil.destroy' : 'block.anvil.use', 1, pitch, at);
  if (next !== undefined) edit([[key, next && s!.replace(/^minecraft:\w+/, 'minecraft:' + next)]]);
}
export function openAnvil(k: string) {
  if (!cont.hidden) return; key = k; was = ''; mc.loadTips(); document.exitPointerLock?.();
  av = new Anvil(pinv, it => own.drop(it), { free: () => !own.survival, level: () => walker?.life?.lvl ?? 0, label }, made);
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/anvil')}')"></div><div class="ct" style="left:60px;top:6px">${L('container.repair', 'Repair & Name')}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div>`
    + `<div id="avBox"></div><input type="search" id="avName" maxlength="${NAME_MAX}" enterkeyhint="done" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${L('container.repair', 'Repair & Name')}"><div id="avCost" class="ct" hidden></div>`
    + `<img id="avErr" class="px" alt="" hidden src="${G('sprites/container/anvil/error')}" style="position:absolute;left:99px;top:45px;width:28px;height:21px">` + slotHtml(0, 27, 47) + slotHtml(1, 76, 47) + slotHtml(2, 134, 47) + Array.from({ length: 36 }, (_, i) => slotHtml(3 + i, 8 + i % 9 * 18, i < 27 ? 84 + Math.floor(i / 9) * 18 : 142)).join('');
  const f = field()!; f.addEventListener('pointerdown', e => e.stopPropagation()); // не касание слота: клавиатура и курсор — свои
  f.addEventListener('input', () => { if (!av) return; const v = cleanName(f.value); if (v !== f.value) f.value = v; av.name = v; draw(); });
  cont.hidden = false; layout(); draw();
}
function close() { if (!av) return; field()?.blur(); av.close(); av = null; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (av && !HERE.test(world.get(key) ?? '')) close(); }); // сломали или разбилась
/** клавиатура телефона закрывает низ — видно верх окна: вещи, имя и цену */
function layout() {
  const v = visualViewport, vh = v?.height ?? innerHeight, short = typing() && vh < innerHeight * .8, h = short ? 80 : H; S = Math.min((innerWidth - 12) / W, ((short ? vh : innerHeight) - (short ? 8 : 24)) / h); if (gfx.gui) S = Math.min(gfx.gui, short ? S : Math.max(1, Math.floor(S))); else if (short) S = Math.min(S, 4);
  const dp = (n: number) => Math.round(n * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp(short ? (v?.offsetTop ?? 0) + 4 : (innerHeight - H * S) / 2) });
}
function draw() {
  if (!av) return; const a = av.input[0], f = field()!, now = JSON.stringify(a); if (now !== was) { was = now; f.value = a ? label(a).slice(0, NAME_MAX) : ''; av.name = f.value; if (a && matchMedia('(pointer: fine)').matches) setTimeout(() => av && f.focus({ preventScroll: true })); } // slotChanged; на телефоне клавиатуру сами не открываем
  f.disabled = !a; const r = av.now, dear = r.cost >= TOO && own.survival, text = dear ? L('container.repair.expensive', 'Too Expensive!') : r.out && r.cost > 0 ? L('container.repair.cost', 'Enchantment Cost: %1$s').replace(/%(1\$)?s/, String(r.cost)) : '';
  cbox.querySelector<HTMLElement>('#avBox')!.style.backgroundImage = `url('${G('sprites/container/anvil/text_field' + (a ? '' : '_disabled'))}')`;
  const c = cbox.querySelector<HTMLElement>('#avCost')!; c.hidden = !text; c.textContent = text; Object.assign(c.style, { left: W - 12 - widthOf(text) + 'px', color: dear || !av.may ? '#ff6060' : '#80ff20' });
  drawSlots(cbox, av.menu, S); cbox.querySelector<HTMLElement>('#avErr')!.hidden = !av.wrong;
}
addEventListener('keydown', e => { if (!av) return; if (e.code === 'Escape' || e.code === 'KeyE' && !typing()) { e.preventDefault(); e.stopImmediatePropagation(); close(); } else if (typing()) { e.stopImmediatePropagation(); if (e.key === 'Enter') field()!.blur(); } }, { capture: true }); // пока пишут имя, все клавиши — ему
addEventListener('keyup', e => { if (av && typing()) e.stopImmediatePropagation(); }, { capture: true });
bindSlots(cont, { menu: () => av?.menu ?? null, S: () => S, changed: () => { toBar(); draw(); }, close, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
for (const t of [window, visualViewport]) t?.addEventListener('resize', () => { if (av) { layout(); draw(); } });
