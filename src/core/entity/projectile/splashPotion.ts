// Взрывное и туманное зелье (AbstractThrownPotion). Взрывное (ThrownSplashPotion) действует на всех в 4 блоках, чем дальше, тем слабее; туманное (ThrownLingeringPotion)
// оставляет облако (areaEffectCloud.ts); вода тушит огонь и ранит тех, кто её боится. Бросают игрок, раздатчик, ведьма
import { brewOf, INSTANT, type Brew } from '../../world/potion.ts';
import { box, f32, type Ent } from '../base.ts';
import { linger } from './areaEffectCloud.ts';
import type { Shots } from './projectile.ts';
import type { Throw, Thrown } from './throw.ts';

export type Potion = Thrown & { brew: Brew };
const gone = (a: number[], b: number[], m: number) => [0, 1, 2].reduce((d, i) => d + Math.max(b[i] - m - a[i + 3], a[i] - b[i + 3] - m, 0) ** 2, 0);
function water(w: Shots, e: Potion, reach: number[], at: number[], out: number | number[]) {
  if (typeof out === 'number') { // onHitBlock: клетка у грани, сам блок и соседи по сторонам (at — точка, грань, клетка)
    const d = [0, 0, 0]; d[out >> 1] = out & 1 ? 1 : -1; const c = [0, 1, 2].map(i => at[4 + i] + d[i]);
    for (const q of [[0, 0, 0], d.map(v => -v), [0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]]) w.env.douse?.(c[0] + q[0], c[1] + q[1], c[2] + q[2]);
  }
  for (const t of w.env.near?.(reach) ?? []) w.env.soak?.(e, t, (t.x - e.x) ** 2 + (t.y - e.y) ** 2 + (t.z - e.z) ** 2 < 16);
}
const burst = (then: (w: Shots, e: Potion, at: number[], t?: Ent) => void): Throw => ({
  gravity: .05, power: .5, lift: -20, spread: 3, jet: f32(f32(1.1) * f32(1.25)),
  hit: (w, thrown, _from, at, out, t) => {
    const e = thrown as Potion, { brew } = e, b = box(e); if (brew.id === 'water' && !brew.list.length) water(w, e, [b[0] - 4, b[1] - 2, b[2] - 4, b[3] + 4, b[4] + 2, b[5] + 4], at, out);
    if (brew.list.length) then(w, e, at, t); w.env.sound?.(e, 'entity.splash_potion.break', 1, Math.random() * .1 + .9); w.env.shatter?.(e, brew.color, brew.list.some(d => INSTANT.test(d[0])));
  },
});
export const splash_potion = burst((w, e, at) => {
  const m = w.margin(e), a = box({ ...e, x: at[0], y: at[1], z: at[2] } as Ent);
  for (const t of w.env.near?.([a[0] - 4, a[1] - 2, a[2] - 4, a[3] + 4, a[4] + 2, a[5] + 4]) ?? []) {
    const d = gone(a, box(t), m); if (d >= 16) continue; const k = 1 - Math.sqrt(d) / 4;
    for (const [id, ticks, amp] of e.brew.list) if (INSTANT.test(id)) w.env.hex?.(e, t, 0, [id, k, amp]); else { const n = Math.trunc(k * ticks * (e.long ?? 1) + .5); if (n > 20) w.env.hex?.(e, t, 0, [id, n, amp]); }
  }
});
export const lingering_potion = burst((w, e, at, t) => { linger(w, e, t ? [t.x, t.y, t.z] : at, e.brew); });
/** Witch.performRangedAttack: с упреждением; чем дальше, тем выше; разброс 8 */
export function lob(w: Shots, e: Ent, eye: number, t: Ent, teye: number, potion: string) {
  const R = w.env.random, tri = () => .0172275 * 8 * (R() - R()), xd = t.x + t.vx - e.x, zd = t.z + t.vz - e.z, far = Math.sqrt(xd * xd + zd * zd), yd = t.y + teye - f32(1.1) - e.y + far * .2, l = Math.hypot(xd, yd, zd) || 1, k = far <= 2 ? f32(.45) : .75;
  let p = [e.x, e.y + eye - f32(.1), e.z], v = [xd, yd, zd].map(q => (q / l + tri()) * k), id = 0; const s = w.taped('splash_potion'); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  return w.add<Potion>({ own: e.id, ...w.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what: 'splash_potion', fire: 0, brew: brewOf(potion) });
}
