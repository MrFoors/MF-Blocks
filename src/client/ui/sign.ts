// ─── ТАБЛИЧКИ ────────────────────────────────────────────────────────────
// Нажатие и окно правки (SignEditScreen, HangingSignEditScreen): табличка ×3,9 (висячая ×4,5), четыре строки, лишнее по ширине не вводится. Правила — core/world/sign.ts.
// Строки — обычные поля ввода: своя клавиатура телефона, курсор и выделение. Живёт в том же слое, что окна контейнеров (#cont)
import { cap } from './scale.ts';
import * as mc from '../../core/assets/mc.ts';
import { bes, cellListeners } from '../../core/world/bes.ts';
import { faceOf, hangs, isSign, linesOf, press, sizeOf, type Face, type Sign } from '../../core/world/sign.ts';
import { P, sendSign, world } from '../../editor/edit.ts';
import { waxParticles } from '../../render/particles.ts';
import { cam, gfx } from '../../render/scene.ts';
import { inks } from '../../render/signs.ts';
import { tapDone } from '../feats.ts';
import { pinv, spend } from '../inv.ts';
import { sound } from '../sound.ts';
import { st } from '../state.ts';
import { walker } from '../walk.ts';
import { cbox, cont, guest } from './container.ts';
import { widthOf } from './font.ts';
import { G } from './hotbar.ts';
import { L } from './slots.ts';

const W = 200, H = 184;
let open: { k: string, face: Face, was: string[], max: number, /** табличка уже есть в мире (только что поставленную ядро ещё не прислало) */ real: boolean } | null = null, last: string[] = [], S = 2, line = 0;
const inputs = () => [...cbox.querySelectorAll<HTMLInputElement>('.signL')];
/** ноги игрока (в редакторе — камера), координаты игры */
const feet = (): [number, number] => { const p = walker ?? cam.position; return [p.x + .5, p.z + .5]; };
/** откуда смотреть на эту сторону: ядру нужна сторона окна, даже если игрок успел отойти */
let from: [number, number] = [0, 0];

/** нажал на табличку; false — нажатие не для неё (висячую к висячей, необычный текст) */
export function signUse(k: string, normal?: number[]): boolean {
  const s = world.get(k); if (!isSign(s)) return false;
  const item = mc.baseOf(st.cur ?? ''), [x, , z] = P(k), at = feet(), d = bes.get(k) as Sign | undefined;
  if (item.endsWith('_hanging_sign') && hangs(s) && normal) { const f = mc.parse(s).props.facing; if (f ? !(/north|south/.test(f) ? normal[2] : normal[0]) : normal[1] === -1) return false; } // shouldTryToChainAnotherHangingSign
  const face = faceOf(s, x, z, ...at), p = press(s, d, item, face); if (!p) return false;
  if (p.open) { openSign(k, s, face, at); return true; } if (p.sound) { tapDone(pinv.items[st.slot], k); sendSign(k, item, at); } if (p.wax) waxParticles(...(P(k) as [number, number, number])); if (p.spend) spend(); return true;
}
export function openSign(k: string, s: string, face: Face, at?: [number, number]) {
  if (!cont.hidden) return; document.exitPointerLock?.(); const d = bes.get(k) as Sign | undefined, hang = hangs(s), wall = /_wall_sign\b/.test(s) && !hang, { line: h, width } = sizeOf(s), wood = mc.parse(s).name.replace(/_(wall_)?(hanging_)?sign$/, '');
  const [x, , z] = P(k); from = at ?? feet(); if (faceOf(s, x, z, ...from) !== face) from = [2 * x + 1 - from[0], 2 * z + 1 - from[1]]; // только что поставил спиной к себе — пишем спереди
  open = { k, face, was: linesOf(d?.[face]), max: width, real: isSign(world.get(k)) }; last = [...open.was]; line = 0;
  const y0 = hang ? 78 : 66, k0 = hang ? 1 : .9765628, bw = hang ? 72 : 93.6, bh = hang ? 72 : wall ? 46.8 : 101.4, top = hang ? y0 - 13 - 36 : y0 + 27 - 50.7, ink = '#' + (inks(d?.[face] ?? { messages: [] }).text).toString(16).padStart(6, '0');
  cbox.innerHTML = `<div class="ct" style="left:0;width:${W}px;text-align:center;top:4px;color:#fff;text-shadow:1px 1px #3f3f3f">${L(hang ? 'hanging_sign.edit' : 'sign.edit', 'Edit Sign Message')}</div>`
    + `<div style="position:absolute;left:${(W - bw) / 2}px;top:${top}px;width:${bw}px;height:${bh}px;background:url('${G(`${hang ? 'hanging_signs' : 'signs'}/${wood}`)}') 0 0/${bw}px ${hang ? 72 : 101.4}px no-repeat;image-rendering:pixelated"></div>`
    + `<div style="position:absolute;left:${W / 2}px;top:${y0}px;transform:scale(${k0});transform-origin:0 0">${last.map((_, i) => `<input type="search" class="signL" data-i="${i}" enterkeyhint="next" autocomplete="off" autocapitalize="off" spellcheck="false" style="left:${-width / 2 - 3}px;width:${width + 6}px;top:${i * h - 2 * h}px;height:${h}px;line-height:${h}px;color:${ink}">`).join('')}</div>`
    + `<button id="signOk" style="--b:url('${G('sprites/widget/button')}');--h:url('${G('sprites/widget/button_highlighted')}')">${L('gui.done', 'Done')}</button>`;
  inputs().forEach((e, i) => { e.value = last[i]; e.addEventListener('focus', () => { line = i; }); e.addEventListener('input', () => { if (widthOf(e.value) <= open!.max) last[i] = e.value; else if (!(e as any).ime) { const at = (e.selectionStart ?? 1) - (e.value.length - last[i].length); e.value = last[i]; e.setSelectionRange(at, at); } }); // TextFieldHelper: не влезло — не вводится
    e.addEventListener('compositionstart', () => { (e as any).ime = true; }); e.addEventListener('compositionend', () => { (e as any).ime = false; while (widthOf(e.value) > open!.max) e.value = [...e.value].slice(0, -1).join(''); last[i] = e.value; }); }); // клавиатура телефона вводит словами: длинное — по букве с конца
  cbox.querySelector('#signOk')!.addEventListener('click', () => { sound('ui.button.click', .25); close(); }); cont.hidden = false; layout(); go(0);
}
const go = (i: number) => { const e = inputs()[line = i & 3]; e?.focus({ preventScroll: true }); e?.setSelectionRange(e.value.length, e.value.length); };
function close() {
  if (!open) return; const o = open; open = null; for (const e of inputs()) e.blur(); cont.hidden = true; cbox.innerHTML = ''; if (last.some((l, i) => l !== o.was[i])) sendSign(o.k, '', from, last);
}
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (!open) return; const is = isSign(world.get(open.k)); if (is) open.real = true; else if (open.real) { last = [...open.was]; close(); } }); // сломали
/** клавиатура телефона закрывает низ — окно в том, что осталось */
function layout() {
  const v = visualViewport, vw = v?.width ?? innerWidth, vh = v?.height ?? innerHeight; S = Math.min((vw - 12) / W, (vh - 8) / H); S = cap(Math.min(S, 5));
  Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: Math.round((v?.offsetLeft ?? 0) + (vw - W * S) / 2) + 'px', top: Math.round((v?.offsetTop ?? 0) + Math.max(4, (vh - H * S) / 2)) + 'px' });
}
for (const t of [window, visualViewport]) t?.addEventListener('resize', () => { if (open) layout(); });
addEventListener('keydown', e => { if (!open) return; e.stopImmediatePropagation(); if (e.isComposing) return; // все клавиши — тексту
  if (e.code === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowUp') { e.preventDefault(); go(line - 1); } else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); if ((e.target as HTMLElement).id === 'signOk') close(); else go(line + 1); } }, { capture: true });
addEventListener('keyup', e => { if (open) e.stopImmediatePropagation(); }, { capture: true });
