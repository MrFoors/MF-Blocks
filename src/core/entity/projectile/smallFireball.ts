// Маленький огненный шар (SmallFireball, AbstractHurtingProjectile): летит по прямой и разгоняется, поджигает блок или того, в кого попал
import { f32, type Ent } from '../base.ts';
import { BALL, type Ball } from './fireball.ts';
import type { Shots } from './projectile.ts';
import { plain, type Throw, type Thrown } from './throw.ts';

const FACE = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
export const small_fireball: Throw = {
  ...plain, gravity: 0, dmg: 5, burns: true,
  speed: (e, own) => { const l = Math.sqrt(e.vx * e.vx + e.vy * e.vy + e.vz * e.vz), k = f32(e.wet ? .8 : own ?? .95), f = (v: number) => (v + (l < 1e-5 ? 0 : v / l * .1)) * k; e.vx = f(e.vx); e.vy = f(e.vy); e.vz = f(e.vz); },
  hit: (w, e, _from, at, out) => { if (typeof out === 'number') w.env.ignite?.(at[4] + FACE[out][0], at[5] + FACE[out][1], at[6] + FACE[out][2], e.own); },
};
/** бросил ифрит или гаст: из точки at в сторону d */
export function spit(w: Shots, e: Ent, at: number[], d: number[], kind: Ball | 'blue_skull' = 'small_fireball') {
  const blue = kind === 'blue_skull', what = blue ? 'wither_skull' : kind;
  const n = (v: number[]) => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return l < 1e-5 ? [0, 0, 0] : v.map(q => q / l); }; // normalize дважды, как в игре
  return w.add<Thrown>({ own: e.id, ...w.base(w.taped(what)?.[0] ?? 0, at[0], at[1], at[2], n(n(d)).map(q => q * .1)), kind: 'bottle', wet: false, what, fire: 0, ...blue && { blue }, wide: BALL[what] / 2, tall: BALL[what] });
}
