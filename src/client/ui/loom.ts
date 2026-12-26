// ─── ТКАЦКИЙ СТАНОК ──────────────────────────────────────────────────────
// Окно как в игре (LoomScreen, 176×166): слева флаг, краска и предмет с узором, посередине узоры (4 в ряд, 4 ряда видно), справа — что выйдет. Правила — core/player/loom.ts
import * as mc from '../../core/assets/mc.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { Loom } from '../../core/player/loom.ts';
import { bare } from '../../core/player/inventory.ts';
import { world } from '../../editor/edit.ts';
import { gfx } from '../../render/scene.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 176, H = 166, SP = 'sprites/container/loom/', spr = (n: string) => `url("${G(SP + n)}")`;
let lm: Loom | null = null, key = '', S = 2, list: HTMLElement, shown = '', pic = '', said = 0;
export function openLoom(k: string) {
  if (!cont.hidden) return; key = k; shown = '-'; pic = '-'; mc.loadTips(); document.exitPointerLock?.();
  lm = new Loom(pinv, it => own.drop(it), () => { if (performance.now() - said > 50) { said = performance.now(); sound('ui.loom.take_result', 1, 1, k.split(',').map(Number)); } }); // раз в тик
  const bg = (n: string) => `<img class="px bgi" alt="" src="${G('sprites/container/slot/' + n)}">`;
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/loom')}')"></div><div class="ct" style="left:8px;top:4px">${L('container.loom', 'Loom')}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div>`
    + `<div id="lmList"></div><div id="lmBar" class="vs"></div><canvas id="lmPic" width="20" height="40"></canvas><img id="lmErr" class="px" alt="" hidden src="${G(SP + 'error')}" style="position:absolute;left:138px;top:52px;width:26px;height:26px">`
    + slotHtml(0, 13, 26, bg('banner')) + slotHtml(1, 33, 26, bg('dye')) + slotHtml(2, 23, 45, bg('banner_pattern')) + slotHtml(3, 143, 57) + Array.from({ length: 36 }, (_, i) => slotHtml(4 + i, 8 + i % 9 * 18, i < 27 ? 84 + Math.floor(i / 9) * 18 : 142)).join('');
  cbox.style.setProperty('--cr', spr('pattern')); cbox.style.setProperty('--ch', spr('pattern_highlighted')); cbox.style.setProperty('--cs', spr('pattern_selected'));
  list = cbox.querySelector('#lmList')!; list.addEventListener('scroll', thumb); for (const n of ['pointerdown', 'pointerup'] as const) list.addEventListener(n, e => e.stopPropagation()); // не щелчок по окну
  cont.hidden = false; layout(); draw();
}
function close() { if (!lm) return; lm.close(); lm = null; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (lm && !world.get(key)?.startsWith('minecraft:loom')) close(); }); // сломали
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
/** лицо полотна (20×40 точек с развёртки 64×64) */
const face = (c: HTMLCanvasElement, from: HTMLCanvasElement, bg = '') => { if (!c.isConnected) return; const g = c.getContext('2d')!, k = from.width / 64; g.imageSmoothingEnabled = false; g.clearRect(0, 0, 20, 40); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 20, 40); } g.drawImage(from, k, k, 20 * k, 40 * k, 0, 0, 20, 40); };
const tex = (p: string) => mc.texture(p).then((t: any) => t.userData.canvas as HTMLCanvasElement);
function draw() {
  if (!lm) return; const out = lm.result, l = lm.full ? [] : lm.list, now = l.join(), n = out ? nameOf(out) : '';
  if (now !== shown) { shown = now; list.innerHTML = l.map((_, i) => `<button data-p="${i}"><canvas width="20" height="40"></canvas></button>`).join(''); list.scrollTop = 0; l.forEach((p, i) => { const c = list.children[i].firstElementChild as HTMLCanvasElement; tex('entity/banner/' + p).then(t => face(c, t, '#474f52')); }); }
  [...list.children].forEach((b, i) => b.classList.toggle('on', i === lm!.pick)); thumb(); drawSlots(cbox, lm.menu, S);
  lm.input.forEach((c, i) => { cbox.querySelector<HTMLElement>(`[data-m="${i}"] .bgi`)!.hidden = !!c; }); cbox.querySelector<HTMLElement>('#lmErr')!.hidden = !lm.full; const c = cbox.querySelector<HTMLCanvasElement>('#lmPic')!; c.hidden = !out || lm.full;
  if (n !== pic) { pic = n; const p = mc.flagTex(n); if (p) tex(p).then(t => { if (pic === n) face(c, t); }); }
}
/** ползунок: ход 41; рядов не больше четырёх — серый */
function thumb() { const el = cbox.querySelector<HTMLElement>('#lmBar'); if (!el || !lm) return; const on = list.children.length > 16, max = list.scrollHeight - 56; Object.assign(el.style, { left: '119px', top: 13 + (on && max > 0 ? Math.round(list.scrollTop / max * 41) : 0) + 'px', width: '12px', height: '15px', backgroundImage: spr(on ? 'scroller' : 'scroller_disabled'), backgroundSize: '12px 15px' }); }
const drag = (e: PointerEvent) => { const r = cbox.getBoundingClientRect(); list.scrollTop = ((e.clientY - r.top) / S - 13 - 7.5) / 41 * (list.scrollHeight - 56); };
cont.addEventListener('pointerdown', e => { if (!lm) return; const r = cbox.getBoundingClientRect(), x = (e.clientX - r.left) / S, y = (e.clientY - r.top) / S; if (x < 117 || x > 133 || y < 12 || y > 70) return; // полоса ползунка — чуть шире, под палец
  e.stopPropagation(); e.stopImmediatePropagation(); cont.setPointerCapture(e.pointerId); drag(e); const up = () => { cont.removeEventListener('pointermove', drag); cont.removeEventListener('pointerup', up); cont.removeEventListener('pointercancel', up); }; cont.addEventListener('pointermove', drag); cont.addEventListener('pointerup', up); cont.addEventListener('pointercancel', up); }, { capture: true });

// ─── узоры: нажал — выбрал; навёл мышь или держишь палец — название ───
let timer: ReturnType<typeof setTimeout> | undefined, told = false;
const row = (e: Event) => lm && (e.target as HTMLElement).closest?.<HTMLElement>('[data-p]') || null;
const tip = (e: PointerEvent, x?: number, y?: number) => { const b = row(e); if (!b) return false; const k = `block.minecraft.banner.${lm!.list[+b.dataset.p!]}.${bare(lm!.input[1]?.id ?? 'white_dye').replace(/_dye$/, '')}`; tipFor(mc.NAMES[k] ?? k, b, x, y, S); return true; };
cont.addEventListener('pointerdown', e => { if (!row(e)) return; told = false; clearTimeout(timer); if (e.pointerType !== 'mouse') timer = setTimeout(() => { told = tip(e); if (told) navigator.vibrate?.(10); }, 350); }, { capture: true });
for (const n of ['pointerup', 'pointercancel'] as const) cont.addEventListener(n, () => { if (!lm) return; clearTimeout(timer); if (told) hideTip(); }, { capture: true });
cont.addEventListener('click', e => { const b = row(e); if (!b || told) return; sound('ui.loom.select_pattern'); lm!.choose(+b.dataset.p!); draw(); });
bindSlots(cont, { menu: () => lm?.menu ?? null, S: () => S, changed: () => { toBar(); draw(); }, close, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
cont.addEventListener('pointermove', e => { if (lm && row(e) && e.pointerType === 'mouse' && !lm.menu.carried) tip(e, e.clientX, e.clientY - 8); }); // после bindSlots: он вне слотов подсказку прячет
addEventListener('keydown', e => { if (lm && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (lm) { layout(); draw(); } });
