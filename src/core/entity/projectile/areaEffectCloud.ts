// Облако (AreaEffectCloud): лежит и раз в 5 тиков действует на тех, кто в круге, каждого — раз в секунду. Дыхание дракона растёт, туманное зелье тает — и от времени, и от каждого, на кого подействовало
import type { Brew } from '../../world/potion.ts';
import { INSTANT } from '../../world/potion.ts';
import { box, f32, type Ent } from '../base.ts';
import type { Shots } from './projectile.ts';
import type { Thrown } from './throw.ts';

/** wait — первые тики безвредно; stay — сколько живёт потом; grow, lose — на сколько шире за тик и за каждого; long — доля от времени зелья; hit — кого когда снова; brew нет цвета — дыхание */
export type Cloud = Thrown & { wait: number, stay: number, r: number, grow: number, lose?: number, brew: Omit<Brew, 'color'> & { color?: number }, hit: Record<number, number> };
export function tickCloud(w: Shots, e: Cloud) {
  const t = e.tickCount; if (t - e.wait >= e.stay) return w.remove(e); w.env.breath?.(e, t < e.wait ? .2 : e.r, e.brew.color); if (t < e.wait) return;
  if (e.grow) { e.r = f32(e.r + e.grow); if (e.r < .5) return w.remove(e); e.wide = e.r; } if (t % 5) return; for (const id in e.hit) if (t >= e.hit[id]) delete e.hit[id];
  const list = e.brew.list, r = e.r; let left = r;
  for (const o of w.env.near?.(box(e)) ?? []) {
    if (o.id in e.hit || !list.some(d => w.env.takes?.(o, d[0]) ?? true) || (o.x - e.x) ** 2 + (o.z - e.z) ** 2 > f32(left * left)) continue; e.hit[o.id] = t + 20;
    for (const [id, ticks, amp] of list) w.env.hex?.(e, o, 0, INSTANT.test(id) ? [id, .5, amp] : [id, Math.max(1, Math.floor(f32(ticks * (e.long ?? 1)))), amp]);
    if (e.lose) { left = f32(left + e.lose); if (left < .5) return w.remove(e); e.r = left; e.wide = left; }
  }
}
type Shape = Pick<Cloud, 'wait' | 'stay' | 'r' | 'grow' | 'lose' | 'brew' | 'long'>;
function lay(w: Shots, by: Pick<Thrown, 'own' | 'mine'>, at: number[], s: Shape) {
  const e = w.add<Cloud>({ ...by, ...w.base(w.taped('area_effect_cloud')?.[0] ?? 0, at[0], at[1], at[2], [0, 0, 0]), kind: 'bottle', wet: false, what: 'area_effect_cloud', fire: 0, wide: s.r, tall: .5, hit: {}, ...s });
  w.changed.delete(e); return e; // не предмет — видно только частицы
}
/** дыхание дракона; amp — сила «мгновенного урона» */
export const cloud = (w: Shots, own: number | undefined, at: number[], r: number, stay: number, amp: number, grow: number) => lay(w, { own }, at, { wait: 20, stay, r, grow: f32(grow), brew: { id: '', list: [['instant_damage', 1, amp]] } });
/** ThrownLingeringPotion.onHitAsPotion */
export const linger = (w: Shots, p: Thrown, at: number[], brew: Brew) => lay(w, { own: p.own, mine: p.mine }, at, { wait: 10, stay: 600, r: 3, grow: f32(-3 / 600), lose: -.5, brew, long: p.long ?? .25 });
