// Кисть (BrushItem): держишь ПКМ на блоке — метёт; взмах раз в 10 тиков, на пятом — пыль и звук. Подозрительный песок и гравий очищает ядро (block/brushable.ts). ponytail: в левой руке не метёт
import { brushable } from '../../core/world/block/brushable.ts';
import { sendBrush, world } from '../../editor/edit.ts';
import { dustParticles } from '../../render/particles.ts';
import { usedNow } from '../inv.ts';
import { sound } from '../sound.ts';
import { held, me, type Item } from './item.ts';

let from = 0, n = -1; const stop = () => { n = -1; };
function sweep() {
  const h = me.seen(), w = me.w!, s = h?.key && world.get(h.key); if (!h) return stop(); if (!s) return; const f = h.normal, what = brushable(s) ? s.includes('gravel') ? 'gravel' : 'sand' : 'generic', [x, y, z] = h.key!.split(',').map(Number);
  sound('item.brush.brushing.' + what, 1, 1, [x + .5, y + .5, z + .5]); if (brushable(s)) sendBrush(h.key!, f[1] > 0 ? 'up' : f[1] < 0 ? 'down' : f[2] < 0 ? 'north' : f[2] > 0 ? 'south' : f[0] < 0 ? 'west' : 'east');
  const D = Math.PI / 180, cp = Math.cos(w.pitch * D), look = [-Math.sin(w.yaw * D) * cp, -Math.sin(w.pitch * D), Math.cos(w.yaw * D) * cp], out = f[1] ? [look[2], -look[0]] : f[2] < 0 ? [1, -.1] : f[2] > 0 ? [-1, .1] : f[0] < 0 ? [-.1, -1] : [.1, 1]; // DustParticlesDelta
  dustParticles(s, [w.x + .5 + look[0] * h.dist, w.y + .5 + w.eye + look[1] * h.dist, w.z + .5 + look[2] * h.dist], out);
}
export const brush: Item = {
  aims: true, touch: true, use: () => { }, hold: () => { if (!me.seen()) return false; from = performance.now(); n = 0; usedNow(); return true; }, tap: () => { }, release: stop, cancel: stop, leave: stop,
  using: () => n >= 0 && held() === 'brush' ? { kind: 'brush', t: (performance.now() - from) / 50 } : null,
  tick: () => { if (n < 0) return; if (held() !== 'brush' || n >= 200 || !me.seen()) return stop(); if (++n % 10 === 5) sweep(); },
};
