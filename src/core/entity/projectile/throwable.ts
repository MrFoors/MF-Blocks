// Брошенное (ThrowableProjectile, ThrowableItemProjectile): летит по дуге и кончается от первого попадания. Что именно — в своём файле, список — THROWN
import { f32, fluidPush } from '../base.ts';
import { egg } from './egg.ts';
import { ender_pearl } from './enderPearl.ts';
import { experience_bottle } from './experienceBottle.ts';
import { fireball } from './fireball.ts';
import { dragon_fireball } from './dragonFireball.ts';
import { llama_spit } from './llamaSpit.ts';
import type { Shots } from './projectile.ts';
import { small_fireball } from './smallFireball.ts';
import { snowball } from './snowball.ts';
import { lingering_potion, splash_potion } from './splashPotion.ts';
import { wither_skull } from './witherSkull.ts';
import { breeze_wind_charge, repelled, wind_charge } from './windCharge.ts';
import { plain, type Throw, type Thrown } from './throw.ts';

/** ракета — только как вылетает из раздатчика; полёт свой (fireworkRocket.ts) */
const firework_rocket: Throw = { ...plain, spread: 1, jet: .5, reach: .5000099999997474 };
export const THROWN: Record<string, Throw> = { firework_rocket, snowball, egg, ender_pearl, experience_bottle, small_fireball, fireball, dragon_fireball, llama_spit, splash_potion, lingering_potion, wind_charge, breeze_wind_charge, wither_skull };

/** ThrowableProjectile.tick */
export function tickThrown(w: Shots, e: Thrown) {
  const m = THROWN[e.what]; e.xo = e.x; e.yo = e.y; e.zo = e.z;
  if (m.late) { /* после шага */ } else if (m.speed) m.speed(e); else { e.vy -= m.gravity; const k = e.wet ? f32(.8) : f32(.99); e.vx *= k; e.vy *= k; e.vz *= k; } // applyGravity, applyInertia
  const from = [e.x, e.y, e.z], to = [e.x + e.vx, e.y + e.vy, e.z + e.vz], hit = w.clip(from, to), bt = hit ? hit.slice(0, 3) : to;
  const ent = w.nearestTarget(e, from, bt); // getHitResultOnMoveVector: сущность ближе блока (коробка шире на computeMargin) — попадание в неё
  const p = m.late ? to : ent ? ent.p : hit ?? to; e.x = p[0]; e.y = p[1]; e.z = p[2];
  w.effects(e, from, p.slice(0, 3)); // applyEffectsFromBlocks: огонь, лава, вода; плиты и нить
  e.wet = fluidPush(e, w.env.get, false).water > 0; // baseTick: в воде ли
  if (e.fire > 0) e.fire--; if (m.burns) e.fire = Math.max(e.fire, 20);
  w.changed.add(e); if (ent && repelled(w, e, ent.t)) return w.leave(e);
  if (ent && m.late) { w.env.hitEntity?.(e, ent.t, m.dmg ?? 0); w.env.struck?.(e); m.late(e); w.leave(e); } // плевок летит дальше сквозь того, в кого попал
  else if (ent) { if (m.taps) w.env.hitEntity?.(e, ent.t, m.dmg ?? 0); m.hit?.(w, e, from, ent.p, [-e.vx, -e.vy, -e.vz], ent.t); w.env.struck?.(e); w.remove(e); } // onHitEntity, потом onHit — как об блок, но без onProjectileHit
  else if (hit) { w.env.hit?.(hit[4], hit[5], hit[6], hit[3], hit, e); m.hit?.(w, e, from, hit, hit[3]); w.remove(e); } // onHitBlock → onProjectileHit
  else if (m.late) { if (e.wet || w.env.get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))) return w.remove(e); m.late(e); w.leave(e); } // ponytail: «вокруг нет воздуха» — по одной клетке
  else w.leave(e);
}
// коричневое и голубое летят, как обычное
THROWN.brown_egg = THROWN.blue_egg = egg;
