// Эффекты справа от инвентаря (EffectsInInventory): название, уровень и время; тесно — одни значки, подробности — под мышью или пальцем. Места и размеры — в точках интерфейса игры
import * as mc from '../../core/assets/mc.ts';
import type { Fx } from '../../core/player/effects.ts';
import { me } from '../item/item.ts';
import { G } from './hotbar.ts';
import { L } from './slots.ts';

const el = document.createElement('div'); el.id = 'fxL'; el.hidden = true; let key = '', at: (() => [number, number, number] | null) | null = null, timer: ReturnType<typeof setInterval> | 0 = 0;
const INF = 1e8, two = (n: number) => String(n).padStart(2, '0');
/** StringUtil.formatTickDuration */
export function clock(t: number) { if (t >= INF) return L('effect.duration.infinite', '∞'); const s = Math.floor(t / 20), m = Math.floor(s / 60), h = Math.floor(m / 60); return (h ? two(h) + ':' : '') + two(m % 60) + ':' + two(s % 60); }
/** MobEffectInstance.compareTo: от маяка — в конце, бесконечные — после остальных, короткие — раньше */
const order = ([, a]: [string, Fx], [, b]: [string, Fx]) => +!!a.soft - +!!b.soft || +(a.t >= INF) - +(b.t >= INF) || a.t - b.t;
function draw() {
  const p = at?.(), l = [...me.w?.fx.list ?? []].sort(order), free = p ? innerWidth / p[2] - p[0] / p[2] - 2 : 0, on = !!p && l.length > 0 && free >= 32; document.body.classList.toggle('fxL', !!p && free >= 32); el.hidden = !on; if (!on) { key = ''; return; }
  const max = free >= 120 ? free - 7 : 32, step = l.length > 5 ? Math.trunc(132 / (l.length - 1)) : 33; Object.assign(el.style, { left: p![0] + 2 * p![2] + 'px', top: p![1] + 'px', transform: `scale(${p![2]})` });
  const rows = l.map(([id, e]) => ({ id, soft: e.soft, name: L('effect.minecraft.' + id, id) + (e.a >= 1 && e.a <= 9 ? ' ' + L('enchantment.level.' + (e.a + 1), String(e.a + 1)) : ''), time: clock(e.t) })), k = [max, step, ...rows.map(r => r.id + r.name + r.time + r.soft)].join(); if (k === key) return; key = k;
  el.classList.toggle('small', max === 32); el.style.setProperty('--w', max + 'px');
  while (el.children.length > rows.length) el.lastChild!.remove();
  rows.forEach((r, i) => { let b = el.children[i] as HTMLElement; if (!b) { b = document.createElement('div'); b.innerHTML = '<img class="px" alt=""><p><b></b><i></i></p>'; el.append(b); }
    b.style.top = i * step + 'px'; b.style.borderImageSource = `url(${G('sprites/container/inventory/effect_background' + (r.soft ? '_ambient' : ''))})`; const im = b.querySelector('img')!, src = mc.texUrl('mob_effect/' + r.id); if (im.src !== src) im.src = src; b.querySelector('b')!.textContent = r.name; b.querySelector('i')!.textContent = r.time; });
}
/** окно открыто: где его правый верхний угол и масштаб — точки экрана; null — закрыто */
export function fxShow(f: typeof at) { at = f; clearInterval(timer || undefined); timer = 0; if (!el.isConnected) document.body.append(el); draw(); if (f) timer = setInterval(draw, 250); }
