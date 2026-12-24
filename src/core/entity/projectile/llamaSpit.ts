// Плевок ламы (LlamaSpit): летит по дуге, урон 1; скорость меняется после шага, а не до него
import { mcos, msin } from '../../mth.ts';
import { f32, type Ent } from '../base.ts';
import type { Shots } from './projectile.ts';
import { plain, type Throw, type Thrown } from './throw.ts';

export const llama_spit: Throw = { ...plain, dmg: 1, late: e => { const k = f32(.99); e.vx *= k; e.vy = e.vy * k - .06; e.vz *= k; } };
/** Llama.spit: от морды в треть роста цели, чем дальше — тем выше; сила 1.5, разброс 10 */
export function spew(w: Shots, e: Ent & { yaw: number }, eye: number, t: Ent) {
  const R = w.env.random, tri = () => .0172275 * 10 * (R() - R()), a = f32(e.yaw * f32(Math.PI / 180)), far = f32(e.wide! * 2 + 1) * .5; let p = [e.x - far * msin(a), e.y + eye - f32(.1), e.z + far * mcos(a)];
  const xd = t.x - e.x, zd = t.z - e.z, yd = t.y + (t.tall ?? 1.8) / 3 - p[1] + Math.sqrt(xd * xd + zd * zd) * f32(.2), l = Math.hypot(xd, yd, zd) || 1; let v = [xd, yd, zd].map(q => (q / l + tri()) * 1.5), id = 0;
  const s = w.taped('llama_spit'); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  return w.add<Thrown>({ own: e.id, ...w.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what: 'llama_spit', fire: 0 });
}
