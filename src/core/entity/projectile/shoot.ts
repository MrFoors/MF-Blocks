// Кто и как запускает снаряды: раздатчик (ProjectileDispenseBehavior), игрок (shootFromRotation). Скелет — в arrow.ts (mobShot), удочка — в fishingHook.ts
import { charmsOf, type Levels } from '../../player/charms.ts';
import { mcos, msin } from '../../mth.ts';
import { f32, type Ent } from '../base.ts';
import { loaded, charmed, type Arrow } from './arrow.ts';
import type { Shots } from './projectile.ts';
import { plain, type Thrown } from './throw.ts';
import { THROWN } from './throwable.ts';
import { brewIn } from '../../world/potion.ts';
import { fuse } from './fireworkRocket.ts';
import { small } from './windCharge.ts';
import { BALL } from './fireball.ts';

/** зелье помнит, что внутри */
const filled = (what: string, components: unknown): Partial<Thrown> => { if (!what.endsWith('_potion')) return {}; const long = (components as Record<string, unknown> | undefined)?.['minecraft:potion_duration_scale']; return { brew: brewIn(components), ...(typeof long === 'number' ? { long } : {}) }; };
/** ProjectileDispenseBehavior: из центра + 0.7 по направлению и 0.1 вверх; Projectile.shoot — направление (вверх не прибавляется)
 *  + разброс triangle(0, 0.0172275 × разброс) по осям, × сила. Снежок и яйцо: разброс 6, сила 1.1; пузырёк: 3 и 1.1 × 1.25 */
export function dispense(w: Shots, x: number, y: number, z: number, d: number[], what = 'experience_bottle', components?: unknown, /** точно отсюда, а не из блока */ at?: number[]): Arrow | Thrown {
  if (what === 'fire_charge') return dispense(w, x, y, z, d, 'small_fireball', undefined, [x + .5 + d[0], y + .5 + d[1], z + .5 + d[2]]); // из раздатчика — на целый блок вперёд
  const R = w.env.random, { spread, jet: pow, reach } = THROWN[what] ?? plain, far = reach ?? .7, tri = () => .0172275 * f32(spread) * (R() - R());
  let p = [x + .5 + far * d[0], y + .5 + far * d[1] + (reach ? 0 : .1), z + .5 + far * d[2]], v = [(d[0] + tri()) * pow, (d[1] + tri()) * pow, (d[2] + tri()) * pow], id = 0;
  if (at) p = at; const ball = what === 'small_fireball'; if (ball) { v = [d[0] + tri() * 1.1111, d[1] + tri() * 1.1111, d[2] + tri() * 1.1111]; const l = Math.hypot(...v); v = v.map(q => q / l * .1); } // FireChargeItem.asProjectile
  const s = w.taped(what === 'tipped_arrow' ? 'arrow' : what); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  if (/(^|_)arrow$/.test(what)) return w.add<Arrow>({ ...w.base(id, p[0], p[1], p[2], v), kind: 'arrow', inGround: false, life: 0, last: null, wet: false, fire: 0, dir: [...v], ...loaded({ id: what, count: 1, components }) });
  return w.add<Thrown>({ ...w.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what, fire: 0, ...(what === 'wind_charge' ? small : {}), ...filled(what, components), ...(ball ? { wide: BALL.small_fireball / 2, tall: BALL.small_fireball } : {}), ...(what === 'firework_rocket' ? { ...fuse(w, components, s), angle: true } : {}) });
}
/** Тройной выстрел: ещё две стрелы на 10° в стороны от взгляда — вокруг оси «вверх» самого взгляда (CrossbowItem.shootProjectile); боковые не подобрать */
export function volley(w: Shots, ...a: Tail<Parameters<typeof shootFrom>>) { const out = [shootFrom(w, ...a)]; if (a[0] === 'crossbow' && a[11]?.multishot) for (const s of [-10, 10]) { a[12] = s; const e = shootFrom(w, ...a) as Arrow; e.free = true; out.push(e); } return out; }
type Tail<T extends unknown[]> = T extends [unknown, ...infer R] ? R : never;
/** игрок бросает или стреляет (Projectile.spawnProjectileFromRotation → shootFromRotation): из глаз −0.1 (ThrowableItemProjectile, AbstractArrow), направление по
 *  повороту (Mth.sin/cos — таблица), разброс (getMovementToShoot: triangle 0.0172275 · неточность), плюс движение игрока (по вертикали — только в воздухе).
 *  Снежок и яйцо — сила 1.5, пузырёк — 0.7 и на 20° выше, лук — 3 · натяжение (BowItem.getPowerForTime) */
export function shootFrom(w: Shots, what: string, x: number, y: number, z: number, eye: number, yaw: number, pitch: number, move: number[], onGround: boolean, held = 20, item?: Arrow['trident'], /** чары лука */ charms: Levels = {}, /** на сколько градусов в сторону (арбалет) */ aside = 0) { // what: снаряд, 'bow' или 'crossbow' (заряженный)
  const R = w.env.random, rad = f32(Math.PI / 180), xbow = what === 'crossbow', bow = what === 'bow' || xbow, trident = what === 'trident', m = THROWN[what] ?? plain;
  let pow = m.power, crit = xbow;
  if (trident) pow = 2.5; // TridentItem: PROJECTILE_SHOOT_POWER
  else if (xbow) pow = f32(3.15); // CrossbowItem: ARROW_POWER
  else if (bow) { let k = f32(held / f32(20)); k = f32(f32(f32(k * k) + f32(k * f32(2))) / f32(3)); if (k > 1) k = 1; if (k < .1) return null; crit = k === 1; pow = f32(k * f32(3)); }
  const yOff = m.lift ?? 0, xr = f32(pitch), yr = f32(yaw);
  let xd = f32(-msin(f32(yr * rad)) * mcos(f32(xr * rad))), yd = -msin(f32(f32(xr + yOff) * rad)), zd = f32(mcos(f32(yr * rad)) * mcos(f32(xr * rad)));
  if (xbow) { const rx = f32(xr * rad), ry = f32(-yr * rad); xd = f32(msin(ry) * mcos(rx)); yd = -msin(rx); zd = f32(mcos(ry) * mcos(rx)); move = [0, 0, 0];
    if (aside) { const ux = f32(f32(xr - 90) * rad), u = [msin(ry) * mcos(ux), -msin(ux), mcos(ry) * mcos(ux)], t = aside * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), q = xd * u[0] + yd * u[1] + zd * u[2]; [xd, yd, zd] = [xd * c + (u[1] * zd - u[2] * yd) * s + u[0] * q * (1 - c), yd * c + (u[2] * xd - u[0] * zd) * s + u[1] * q * (1 - c), zd * c + (u[0] * yd - u[1] * xd) * s + u[2] * q * (1 - c)]; } } // арбалет: getViewVector (calculateViewVector), projectile.shoot — без скорости стрелка
  const l = Math.sqrt(xd * xd + yd * yd + zd * zd), n = l < 1e-5 ? [0, 0, 0] : [xd / l, yd / l, zd / l], tri = () => .0172275 * (R() - R());
  let v = [(n[0] + tri()) * pow + move[0], (n[1] + tri()) * pow + (onGround ? 0 : move[1]), (n[2] + tri()) * pow + move[2]], p = [x, y + f32(eye) - (m.brow ? 0 : f32(.1)), z], id = 0;
  const kind = bow ? item?.id === 'minecraft:spectral_arrow' ? 'spectral_arrow' : 'arrow' : what;
  const s = w.taped(kind); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  if (bow || trident) return w.add<Arrow>({ mine: true, ...w.base(id, p[0], p[1], p[2], v), kind: 'arrow', inGround: false, life: 0, last: null, wet: false, fire: 0, dir: [...v], ...(trident ? { trident: item ?? { id: 'minecraft:trident', count: 1 }, ...(charmsOf(item).loyalty ? { loyal: charmsOf(item).loyalty } : {}) } : { ...loaded(item), ...(xbow ? { cross: true } : {}), crit, ...charmed(charms) }) });
  return w.add<Thrown>({ mine: true, ...w.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what: kind, fire: 0, ...(kind === 'wind_charge' ? small : {}), ...filled(kind, item?.components) });
}
/** снежный голем бросает (SnowGolem.performRangedAttack): от глаз − 0.1 туда, где глаза цели − 1.1, чем дальше — тем выше; сила 1.6, разброс 12 */
export function mobThrow(w: Shots, what: string, e: Ent, eye: number, t: Ent, teye: number) {
  const R = w.env.random, tri = () => .0172275 * f32(12) * (R() - R()), y = e.y + eye - f32(.1), xd = t.x - e.x, zd = t.z - e.z, yd = teye - f32(1.1) + Math.sqrt(xd * xd + zd * zd) * f32(.2) - y, l = Math.hypot(xd, yd, zd) || 1;
  let p = [e.x, y, e.z], v = [xd, yd, zd].map(q => (q / l + tri()) * f32(1.6)), id = 0; const s = w.taped(what); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; }
  return w.add<Thrown>({ own: e.id, ...w.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what, fire: 0 });
}
