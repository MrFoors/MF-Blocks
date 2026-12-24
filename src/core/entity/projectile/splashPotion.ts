// Взрывное зелье (ThrownSplashPotion): разбилось — действует на всех в 4 блоках, чем дальше, тем слабее. Бросает ведьма.
// ponytail: только её зелья; игрок зелья пока не бросает
import { box, f32, type Ent } from '../base.ts';
import type { Shots } from './projectile.ts';
import type { Throw, Thrown } from './throw.ts';

export type Potion = Thrown & { potion: string };
/** цвет зелья; сколько тиков (вред — сразу) */
export const POTIONS: Record<string, { color: number, ticks?: number }> = { harming: { color: 0xa9656a }, slowness: { color: 0x8bafe0, ticks: 1800 }, poison: { color: 0x87a363, ticks: 900 }, weakness: { color: 0x484d48, ticks: 1800 } };

export const splash_potion: Throw = {
  gravity: .05, power: .5, lift: -20, spread: 3, jet: f32(f32(1.1) * f32(1.25)),
  hit: (w, e, _from, at) => {
    const id = (e as Potion).potion, p = POTIONS[id]; if (!p) return; const m = w.margin(e), a = box({ ...e, x: at[0], y: at[1], z: at[2] } as Ent);
    for (const t of w.env.near?.([a[0] - 4, a[1] - 2, a[2] - 4, a[3] + 4, a[4] + 2, a[5] + 4]) ?? []) {
      const q = box(t), gap = [0, 1, 2].map(i => Math.max(q[i] - m - a[i + 3], a[i] - q[i + 3] - m, 0)), d = gap[0] ** 2 + gap[1] ** 2 + gap[2] ** 2; if (d >= 16) continue;
      const k = 1 - Math.sqrt(d) / 4, n = Math.trunc(k * (p.ticks ?? 6) + .5); if (!p.ticks) w.env.hex?.(e, t, n); else if (n > 20) w.env.hex?.(e, t, 0, [id, n]);
    }
    w.env.sound?.(e, 'entity.splash_potion.break', 1, Math.random() * .1 + .9); w.env.shatter?.(e, p.color, !p.ticks);
  },
};
/** Witch.performRangedAttack: с упреждением; чем дальше, тем выше; разброс 8 */
export function lob(w: Shots, e: Ent, eye: number, t: Ent, teye: number, potion: string) {
  const R = w.env.random, tri = () => .0172275 * 8 * (R() - R()), xd = t.x + t.vx - e.x, zd = t.z + t.vz - e.z, far = Math.sqrt(xd * xd + zd * zd), yd = t.y + teye - f32(1.1) - e.y + far * .2, l = Math.hypot(xd, yd, zd) || 1, k = far <= 2 ? f32(.45) : .75;
  let p = [e.x, e.y + eye - f32(.1), e.z], v = [xd, yd, zd].map(q => (q / l + tri()) * k), id = 0; const s = w.taped('splash_potion'); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  return w.add<Potion>({ own: e.id, ...w.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what: 'splash_potion', fire: 0, potion });
}
