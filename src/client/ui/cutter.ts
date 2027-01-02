// ─── КАМНЕРЕЗ ────────────────────────────────────────────────────────────
// Окно как в игре (StonecutterScreen, 176×166): слева камень, посередине список (4 в ряд, 3 ряда видно, дальше — прокрутка), справа — что вышло. Правила — core/player/cutter.ts.
// Живёт в том же слое, что окна контейнеров (#cont)
import { cap } from './scale.ts';
import * as mc from '../../core/assets/mc.ts';
import { setIcon } from '../../render/icons.ts';
import { world } from '../../editor/edit.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { Cutter } from '../../core/player/cutter.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { item } from '../stats.ts';
import { didAt } from '../recipes.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';
import { bare, type It } from '../../core/player/inventory.ts';

const W = 176, H = 166, VIEW = 54, spr = (n: string) => `url("${G('sprites/container/stonecutter/' + n)}")`;
let cut: Cutter | null = null, key = '', S = 2, list: HTMLElement, shown = '', said = 0;

export function openCutter(k: string) {
  if (!cont.hidden) return; key = k; shown = '-'; mc.loadTips(); document.exitPointerLock?.();
  cut = new Cutter(pinv, it => own.drop(it), (it, from) => { item('crafted', it, it.count); didAt('stonecutter', from, bare(it.id)); if (performance.now() - said > 50) { said = performance.now(); sound('ui.stonecutter.take_result', 1, 1, k.split(',').map(Number)); } }); // раз в тик
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/stonecutter')}')"></div><div class="ct" style="left:8px;top:5px">${L('container.stonecutter', 'Stonecutter')}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div>`
    + `<div id="cutList"></div><div id="cutBar" class="vs"></div>` + slotHtml(0, 20, 33) + slotHtml(1, 143, 33) + Array.from({ length: 36 }, (_, i) => slotHtml(2 + i, 8 + i % 9 * 18, i < 27 ? 84 + Math.floor(i / 9) * 18 : 142)).join('');
  cbox.style.setProperty('--cr', spr('recipe')); cbox.style.setProperty('--ch', spr('recipe_highlighted')); cbox.style.setProperty('--cs', spr('recipe_selected'));
  list = cbox.querySelector('#cutList')!; list.addEventListener('scroll', thumb); for (const n of ['pointerdown', 'pointerup'] as const) list.addEventListener(n, e => e.stopPropagation()); // не щелчок по окну
  cont.hidden = false; layout(); draw();
}
function close() { if (!cut) return; cut.close(); cut = null; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (cut && !world.get(key)?.startsWith('minecraft:stonecutter')) close(); }); // сломали
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); S = cap(S);
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
const out = (i: number): It => { const [id, count] = cut!.list[i]; return { id: 'minecraft:' + id, count }; };
function draw() {
  if (!cut) return; const l = cut.list, now = cut.input[0]?.id ?? '';
  if (now !== shown) { shown = now; list.innerHTML = l.map((_, i) => `<button data-c="${i}"><img class="ic" alt=""></button>`).join(''); list.scrollTop = 0; l.forEach((_, i) => setIcon(list.children[i].querySelector('.ic'), nameOf(out(i)))); }
  [...list.children].forEach((b, i) => b.classList.toggle('on', i === cut!.pick)); thumb(); drawSlots(cbox, cut.menu, S);
}
/** ползунок: ход 41; рядов не больше трёх — серый */
function thumb() { const el = cbox.querySelector<HTMLElement>('#cutBar'); if (!el || !cut) return; const on = cut.list.length > 12, max = list.scrollHeight - VIEW; Object.assign(el.style, { left: '119px', top: 15 + (on && max > 0 ? Math.round(list.scrollTop / max * 41) : 0) + 'px', width: '12px', height: '15px', backgroundImage: spr(on ? 'scroller' : 'scroller_disabled'), backgroundSize: '12px 15px' }); }
const drag = (e: PointerEvent) => { const r = cbox.getBoundingClientRect(); list.scrollTop = ((e.clientY - r.top) / S - 15 - 7.5) / 39 * (list.scrollHeight - VIEW); };
cont.addEventListener('pointerdown', e => { if (!cut) return; const r = cbox.getBoundingClientRect(), x = (e.clientX - r.left) / S, y = (e.clientY - r.top) / S; if (x < 117 || x > 133 || y < 14 || y > 70) return; // полоса ползунка — чуть шире, под палец
  e.stopPropagation(); e.stopImmediatePropagation(); cont.setPointerCapture(e.pointerId); drag(e); const up = () => { cont.removeEventListener('pointermove', drag); cont.removeEventListener('pointerup', up); cont.removeEventListener('pointercancel', up); }; cont.addEventListener('pointermove', drag); cont.addEventListener('pointerup', up); cont.addEventListener('pointercancel', up); }, { capture: true });

// ─── список: нажал — выбрал; навёл мышь или держишь палец — подсказка ───
let timer: ReturnType<typeof setTimeout> | undefined, told = false;
const row = (e: Event) => cut && (e.target as HTMLElement).closest?.<HTMLElement>('[data-c]') || null;
const tip = (e: PointerEvent, x?: number, y?: number) => { const b = row(e), it = b && out(+b.dataset.c!); tipFor(it && nameOf(it), b, x, y, S, it); return !!it; };
cont.addEventListener('pointerdown', e => { if (!row(e)) return; told = false; clearTimeout(timer); if (e.pointerType !== 'mouse') timer = setTimeout(() => { told = tip(e); if (told) navigator.vibrate?.(10); }, 350); }, { capture: true });
for (const n of ['pointerup', 'pointercancel'] as const) cont.addEventListener(n, () => { if (!cut) return; clearTimeout(timer); if (told) hideTip(); }, { capture: true });
cont.addEventListener('click', e => { const b = row(e); if (!b || told) return; sound('ui.stonecutter.select_recipe'); cut!.choose(+b.dataset.c!); draw(); });
bindSlots(cont, { menu: () => cut?.menu ?? null, S: () => S, changed: () => { toBar(); draw(); }, close, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
cont.addEventListener('pointermove', e => { if (cut && row(e) && e.pointerType === 'mouse' && !cut.menu.carried) tip(e, e.clientX, e.clientY - 8); }); // после bindSlots: он вне слотов подсказку прячет
addEventListener('keydown', e => { if (cut && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (cut) { layout(); draw(); } });
