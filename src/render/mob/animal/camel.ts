// Верблюд и кадавр верблюда (CamelModel, CamelSaddleModel): ходит, ложится, лежит, встаёт, несётся рывком – по кадрам из игры; седло и поводья; где на нём сидит всадник
import * as THREE from 'three';
import { state, type Layer, type MobLook, type View } from '../view.ts';
import { play } from '../anim.ts';
import { horseCoat } from './horse.ts';

const DOWN = 64, TURNS = 128, RIDDEN = 256, DASH = 512, TIRED = 1024, D = Math.PI / 180, lim = THREE.MathUtils.clamp, [LIE, RISE, REST] = [40, 52, 55];
const S = state(() => ({ /** лежит или ложится, встаёт — с какого возраста */ low: false, up: false, since: -1e9, /** несётся; ещё отдыхает; когда пошевелит ушами */ dash: -1, rest: 0, idle: -1e9, next: 0 }));
/** лежит, ложится или встаёт: с места не сдвинешь */
export const lazy = (v: View) => !!(v.act & (DOWN | TURNS));
/** ещё не отдохнул от рывка */
export const tired = (v: View) => !!(v.act & TIRED);
/** getBodyAnchorAnimationYOffset: на какой высоте сидит всадник */
export function camelSeat(v: View, pt: number) {
  const top = 2.375 - .375, H = 1.43, drop = H - .2, low = H - drop, down = !!(v.act & DOWN); if (!(v.act & TURNS)) return down ? top - H + low : top;
  const T = down ? LIE : RISE, half = down ? 28 : 24, bend = H - (down ? .5 : .6) * drop, t = lim(v.age + pt - S(v).since, 0, T), first = t < half, k = first ? t / half : (t - half) / (T - half), mix = THREE.MathUtils.lerp;
  return (down ? top - H : top) + (down ? mix(first ? H : bend, first ? bend : low, k) : mix(low - (first ? H : bend), first ? low - bend : 0, k));
}
const look = (type: string): MobLook => {
  const saddle: Layer = { m: 'camel_saddle', t: `equipment/${type}_saddle/saddle`, lift: 1 };
  return {
    layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'camel' + b, t: `camel/${type}${b}` }, ...horseCoat(v).saddle && !v.baby ? [saddle] : []]; }, ahead: [saddle],
    stride: v => lazy(v) || v.act & DASH ? 0 : 6, ease: .2, moves: v => { const s = S(v); return !!(v.act & (TURNS | DASH | TIRED)) || v.age - s.idle < 82; },
    dress: v => { if (v.parts.reins) v.parts.reins.visible = !!(v.act & RIDDEN); },
    tick: v => {
      const s = S(v), low = !!(v.act & DOWN), up = !low && !!(v.act & TURNS); if (low !== s.low || up !== s.up) { s.since = v.age - (low && !(v.act & TURNS) ? LIE : 0); s.low = low; s.up = up; }
      if (v.act & DASH) { if (s.dash < 0) s.dash = v.age; } else s.dash = -1; if (!(v.act & TIRED)) s.rest = 0; else s.rest = s.rest ? Math.max(1, s.rest - 1) : REST;
      if (--s.next <= 0) { s.next = 80 + Math.floor(Math.random() * 40); s.idle = v.age; }
    },
    pose: (v, p) => {
      const { P, age, pt } = p, s = S(v), b = v.baby ? 'baby_' : '', H = P.head, a = (n: string, since: number) => play(p, `camel_${b}${n}`, Math.max(0, age - since) / 20);
      H.rotation.y = lim(H.rotation.y, -30 * D, 30 * D); H.rotation.x = lim(H.rotation.x, -25 * D, 45 * D); if (s.rest) H.rotation.x = lim(H.rotation.x + 45 * D * Math.max(0, s.rest - pt) / REST, -25 * D, 70 * D);
      play(p, `camel_${b}walk`, p.pos * .1, Math.min(1, p.spd * 2.5));
      if (s.low) age - s.since < LIE ? a('sit', s.since) : a('sit_pose', s.since + LIE); else if (s.up) a('standup', s.since); a('idle', s.idle); if (s.dash >= 0 && !s.low) a('dash', s.dash);
    },
  };
};
export const camel = look('camel'), camel_husk = look('camel_husk');
