// Облако драконьего дыхания (AreaEffectCloud): лежит, растёт и раз в секунду ранит всех, кто в круге. ponytail: только дыхание; туманные зелья — потом, сюда же
import { box, f32, type Ent } from '../base.ts';
import type { Shots } from './projectile.ts';
import type { Thrown } from './throw.ts';

/** первые 20 тиков безвредно; stay — сколько живёт потом; grow — на сколько шире за тик; dmg — урон; hit — кого когда снова */
export type Cloud = Thrown & { stay: number, r: number, grow: number, dmg: number, hit: Record<number, number> };
const WAIT = 20, HIGH = .5;
export function tickCloud(w: Shots, e: Cloud) {
  const t = e.tickCount; if (t - WAIT >= e.stay) return w.remove(e); w.env.breath?.(e, t < WAIT ? .2 : e.r); if (t < WAIT) return;
  if (e.grow) { e.r = f32(e.r + e.grow); e.wide = e.r; } if (t % 5) return; for (const id in e.hit) if (t >= e.hit[id]) delete e.hit[id];
  for (const o of w.env.near?.(box(e)) ?? []) if (!(o.id in e.hit) && (o.x - e.x) ** 2 + (o.z - e.z) ** 2 <= f32(e.r * e.r)) { e.hit[o.id] = t + 20; w.env.hex?.(e, o, e.dmg); }
}
/** amp — сила эффекта «мгновенный урон» (0 — 3 урона, 1 — 6: в облаке вполовину) */
export function cloud(w: Shots, own: number | undefined, at: number[], r: number, left: number, amp: number, grow: number) {
  const e = w.add<Cloud>({ own, ...w.base(w.taped('area_effect_cloud')?.[0] ?? 0, at[0], at[1], at[2], [0, 0, 0]), kind: 'bottle', wet: false, what: 'area_effect_cloud', fire: 0, wide: r, tall: HIGH, stay: left, r, grow: f32(grow), dmg: Math.trunc(.5 * (6 << amp) + .5), hit: {} });
  w.changed.delete(e); return e; // не предмет — видно только частицы
}
