// Ракета (FireworkRocketEntity): летит вверх и разгоняется, пока не кончится запал (10 тиков на порох и случайные 0…11); со звёздами взрывается и об стену, и об моба.
// Из раздатчика летит прямо (angle). Взрыв ранит живых ближе 5 блоков, кого не загораживает стена: 5 + 2 за звезду, дальше — слабее. ponytail: из арбалета не стреляет
import { box, f32, fluidPush, move, type Ent } from '../base.ts';
import type { Shots, Spawn } from './projectile.ts';
import type { Thrown } from './throw.ts';

export type Star = { shape?: string, colors?: number[], fade_colors?: number[], has_trail?: boolean, has_twinkle?: boolean };
export type Rocket = Thrown & { life: number, span: number, stars: Star[], /** летит прямо, куда пустили */ angle?: boolean };
const works = (components: unknown) => (components as Record<string, any> | undefined)?.['minecraft:fireworks'] as { flight_duration?: number, explosions?: Star[] } | undefined;
export const starsOf = (components: unknown): Star[] => works(components)?.explosions ?? [];
/** сколько тиков летит: у обычной ракеты порох — 1 */
export const spanOf = (components: unknown, R: () => number) => 10 * (1 + (works(components)?.flight_duration ?? 1)) + Math.floor(R() * 6) + Math.floor(R() * 7);
/** чем ракета отличается от прочего брошенного; s — появление из записи */
export const fuse = (w: Shots, components: unknown, s?: Spawn | null) => { const span = +(String(s?.[8] ?? '').split(':')[1] ?? NaN); return { life: 0, stars: starsOf(components), span: span >= 0 ? span : spanOf(components, w.env.random) }; };
/** игрок пустил с земли (FireworkRocketItem.useOn) */
export function launch(w: Shots, at: number[], components: unknown) {
  const R = w.env.random, tri = () => .002297 * (R() - R()), s = w.taped('firework_rocket'); let v = [tri(), .05, tri()], id = 0; if (s) { id = s[0]; at = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  return w.add<Rocket>({ mine: !s, ...w.base(id, at[0], at[1], at[2], v), kind: 'bottle', wet: false, what: 'firework_rocket', fire: 0, ...fuse(w, components, s) });
}
/** взорвалась: искры — клиенту, урон — живым рядом; own — чья */
export function blast(w: Shots, e: Ent, stars: Star[], v: number[], skip?: Ent) {
  w.env.fx?.(['rocket', e.x, e.y, e.z, v[0], v[1], v[2], stars]); if (!stars.length) return; const b = box(e), from = [e.x, e.y, e.z], full = f32(5 + stars.length * 2);
  for (const t of w.env.near?.([b[0] - 5, b[1] - 5, b[2] - 5, b[3] + 5, b[4] + 5, b[5] + 5]) ?? []) {
    const d = [t.x - e.x, t.y - e.y, t.z - e.z], h = box(t)[4] - t.y; if (t === skip || d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > 25 || [0, .5].every(k => w.clip(from, [t.x, t.y + h * k, t.z]))) continue;
    const l = f32(Math.sqrt(f32(f32(f32(d[0]) ** 2 + f32(d[1]) ** 2) + f32(d[2]) ** 2))); w.env.scorch?.(e, t, f32(full * f32(Math.sqrt((5 - l) / 5))));
  }
}
export function tickRocket(w: Shots, e: Rocket) {
  e.xo = e.x; e.yo = e.y; e.zo = e.z; if (!e.angle) { const k = e.hcol ? 1 : 1.15; e.vx *= k; e.vz *= k; e.vy += .04; }
  const v = [e.vx, e.vy, e.vz], from = [e.x, e.y, e.z], to = from.map((q, i) => q + v[i]), hit = w.clip(from, to), ent = w.nearestTarget(e, from, hit ? hit.slice(0, 3) : to); // getHitResultOnMoveVector
  move(e, w.env.get, w.env.minY, 0); w.effects(e, from, [e.x, e.y, e.z]); e.wet = fluidPush(e, w.env.get, false).water > 0; [e.vx, e.vy, e.vz] = v; w.changed.add(e);
  const end = () => { blast(w, e, e.stars, v); w.remove(e); };
  if (e.life === 0) w.env.sound?.(e, 'entity.firework_rocket.launch', 3, 1); w.env.fx?.(['trail', e.x, e.y, e.z, e.vy]);
  if (ent) { w.env.struck?.(e); return end(); }
  if (hit) { w.env.hit?.(hit[4], hit[5], hit[6], hit[3], hit, e); if (e.stars.length) return end(); }
  if (++e.life > e.span) return end(); w.leave(e);
}
