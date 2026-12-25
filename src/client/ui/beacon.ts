// ─── МАЯК ────────────────────────────────────────────────────────────────
// Окно как в игре (BeaconScreen, 230×219): слева первый эффект, справа — второй (на полной пирамиде), внизу плата и галочка. Правила — core/world/block/entity/beacon.ts.
// Живёт в том же слое, что окна контейнеров (#cont)
import { bes, cellListeners } from '../../core/world/bes.ts';
import { PAYS, POWERS, fair, isLamp, powers, type Lamp } from '../../core/world/block/entity/beacon.ts';
import * as mc from '../../core/assets/mc.ts';
import { boxMenu, type It, type Menu } from '../../core/player/inventory.ts';
import { sendBeacon, world } from '../../editor/edit.ts';
import { beamHooks, levelOf } from '../../render/beams.ts';
import { gfx } from '../../render/scene.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 230, H = 219, spr = (n: string) => `url("${G('sprites/container/beacon/' + n)}")`, eff = (id: string) => `url("${mc.texUrl('mob_effect/' + id)}")`, label = (id: string) => L('effect.minecraft.' + id, id);
let key = '', menu: Menu | null = null, pay: (It | null)[] = [null], first: string | undefined, second: string | undefined, S = 2;

export function openBeacon(k: string) {
  if (!cont.hidden) return; key = k; pay = [null]; [first, second] = powers(bes.get(k) as Lamp | undefined); mc.loadTips(); document.exitPointerLock?.();
  menu = boxMenu(pinv, [{ get: () => pay[0], set: v => { pay[0] = v; }, max: () => 1, place: it => PAYS.test(it.id) }], it => !pay[0] && it.count === 1 && PAYS.test(it.id) ? [[0, 1]] : [], it => own.drop(it)); // 0 — плата, 1…27 — инвентарь, 28…36 — хотбар
  const btn = (act: string, x: number, y: number, pic: string) => `<button class="bcn" data-act="${act}" style="left:${x}px;top:${y}px"><i style="background-image:${pic}"></i></button>`;
  const rows = POWERS.slice(0, 3).map((l, t) => l.map((id, i) => btn('1' + id, 76 + i * 24 - (l.length * 24 - 2) / 2, 22 + t * 25, eff(id))).join('')).join('') + btn('2regeneration', 144, 47, eff('regeneration')) + btn('2', 168, 47, 'none') + btn('ok', 164, 107, spr('confirm')) + btn('no', 190, 107, spr('cancel'));
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/beacon')}')"></div>` + [[62, 'primary', 'Primary Power'], [169, 'secondary', 'Secondary Power']].map(([x, n, d]) => `<div class="ct" style="left:${+x - 60}px;width:120px;text-align:center;top:10px;color:#e0e0e0;text-shadow:1px 1px #383838">${L('block.minecraft.beacon.' + n, d as string)}</div>`).join('')
    + rows + ['netherite_ingot', 'emerald', 'diamond', 'gold_ingot', 'iron_ingot'].map((n, i) => `<img class="bcnI" alt="" src="${mc.texUrl('item/' + n)}" style="left:${[20, 41, 63, 86, 108][i]}px;top:109px">`).join('')
    + slotHtml(0, 136, 110) + Array.from({ length: 36 }, (_, i) => slotHtml(1 + i, 36 + i % 9 * 18, i < 27 ? 137 + Math.floor(i / 9) * 18 : 195)).join('');
  for (const [v, n] of [['b', 'button'], ['h', 'button_highlighted'], ['s', 'button_selected'], ['d', 'button_disabled']]) cbox.style.setProperty('--bc' + v, spr(n)); cont.hidden = false; layout(); draw();
}
function close() { if (!menu) return; menu.close(pay); menu = null; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (menu && !isLamp(world.get(key))) close(); }); beamHooks.change = () => { if (menu) draw(); };
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
/** updateButtons: что доступно на этом уровне и что выбрано */
function draw() {
  if (!menu) return; const n = levelOf(key); for (const b of cbox.querySelectorAll<HTMLButtonElement>('.bcn')) { const a = b.dataset.act!, id = a.slice(1);
    if (a === 'ok') b.disabled = !pay[0] || !first || !fair(first, second, n); else if (a[0] === '1') { b.disabled = POWERS.findIndex(l => l.includes(id)) >= n; b.classList.toggle('on', first === id); }
    else if (a === '2') { b.hidden = !first; b.disabled = n < 4; b.classList.toggle('on', !!first && second === first); (b.firstElementChild as HTMLElement).style.backgroundImage = first ? eff(first) : 'none'; } else if (a[0] === '2') { b.disabled = n < 4; b.classList.toggle('on', second === id); } }
  drawSlots(cbox, menu, S);
}
const btnOf = (e: Event) => menu && (e.target as HTMLElement).closest?.<HTMLButtonElement>('.bcn') || null;
const words = (a: string) => a === 'ok' ? L('gui.done', 'Done') : a === 'no' ? L('gui.cancel', 'Cancel') : a === '2' ? label(first ?? 'speed') + ' II' : label(a.slice(1));
cont.addEventListener('click', e => { const b = btnOf(e); if (!b || b.disabled) return; const a = b.dataset.act!; sound('ui.button.click', .25); if (a === 'no') return close();
  if (a === 'ok') { pay[0] = null; sendBeacon(key, first, second); return close(); } // ServerboundSetBeaconPacket: плата съедена
  if (a[0] === '1') { first = a.slice(1); if (second !== first) second = undefined; } else second = a === '2' ? first : a.slice(1); draw(); });
let timer: ReturnType<typeof setTimeout> | undefined; // подсказка: мышь — сразу, палец — подержать
cont.addEventListener('pointerdown', e => { const b = btnOf(e); clearTimeout(timer); if (b && e.pointerType !== 'mouse') timer = setTimeout(() => tell(b), 350); }, { capture: true });
for (const n of ['pointerup', 'pointercancel'] as const) cont.addEventListener(n, e => { clearTimeout(timer); if (menu && e.pointerType !== 'mouse') tip.hidden = true; }, { capture: true });
const tip = document.createElement('div'); tip.id = 'bcnTip'; tip.hidden = true; cont.after(tip);
function tell(b: HTMLButtonElement) { const r = b.getBoundingClientRect(); tip.textContent = words(b.dataset.act!); tip.hidden = false; Object.assign(tip.style, { left: r.left + r.width / 2 + 'px', top: r.top - 4 + 'px', fontSize: 8 * S + 'px' }); }
bindSlots(cont, { menu: () => menu, S: () => S, changed: () => { toBar(); draw(); }, close, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
cont.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const b = btnOf(e); if (b) tell(b); else tip.hidden = true; });
new MutationObserver(() => { if (cont.hidden) tip.hidden = true; }).observe(cont, { attributes: true, attributeFilter: ['hidden'] });
addEventListener('keydown', e => { if (menu && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (menu) { layout(); draw(); } });
