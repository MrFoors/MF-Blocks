// Заряд ветра (AbstractWindCharge): летит по прямой и лопается — толкает всех вокруг, нажимает рычаги, кнопки, двери, гасит свечи; блоки не ломает.
// Вихрь бросает большой (BreezeWindCharge, 3 блока), игрок и раздатчик — маленький, но толкающий сильнее (WindCharge, 1.2 блока)
import { f32, type Ent } from '../base.ts';
import type { Shots } from './projectile.ts';
import { plain, type Throw, type Thrown } from './throw.ts';

const N = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]], SIZE = f32(.3125);
const charge = (r: number, push: number): Throw => ({
  ...plain, gravity: 0, dmg: 1, speed: () => {}, spread: f32(6.6666665), jet: 1, reach: 1, brow: true, tough: true,
  hit: (w, e, _from, at, out) => { const n = typeof out === 'number' ? N[out] : [0, 0, 0]; w.env.gale?.(e, at[0] + n[0] * .25, at[1] + n[1] * .25, at[2] + n[2] * .25, r, push); }, // от грани — на четверть блока наружу
});
export const wind_charge = charge(f32(1.2), f32(1.22)), breeze_wind_charge = charge(3, 1);
/** своя коробка — ниже центра на 0.15 (makeBoundingBox) */
export const small = { wide: SIZE / 2, tall: SIZE, hull: [-SIZE / 2, -f32(.15), -SIZE / 2, SIZE / 2, -f32(.15) + SIZE, SIZE / 2] };
/** бросил вихрь: из точки at в сторону d */
export function puff(w: Shots, own: Ent, at: number[], d: number[], diff: number) {
  const R = w.env.random, l = Math.hypot(d[0], d[1], d[2]) || 1, tri = () => .0172275 * f32(5 - diff * 4) * (R() - R()); let v = d.map(q => (q / l + tri()) * f32(.7)), id = 0;
  const s = w.taped('breeze_wind_charge'); if (s) { id = s[0]; at = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  return w.add<Thrown>({ own: own.id, from: 'breeze', ...w.base(id, at[0], at[1], at[2], v), kind: 'bottle', wet: false, what: 'breeze_wind_charge', fire: 0, ...small });
}
/** вихрь отражает снаряды, кроме ветра (Breeze.deflection): назад вдвое медленнее. Один раз — дальше летит сквозь него */
export function repelled(w: Shots, e: Ent & { off?: number, what?: string }, t: Ent) {
  if ((t as { type?: string }).type !== 'breeze' || /wind_charge$/.test(e.what ?? '')) return false; if (e.off === t.id) return true;
  e.off = t.id; w.env.sound?.(t, 'entity.breeze.deflect', 1, 1); e.vx *= -.5; e.vy *= -.5; e.vz *= -.5; return true;
}
