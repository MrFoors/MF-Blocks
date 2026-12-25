// Верхом с приманкой на удочке (ItemSteerable, ItemBasedSteering): страйдер и свинья идут сами, игрок только поворачивает; удочкой — рывок
import { msin } from '../mth.ts';
import { f32 } from './base.ts';
import type { Mob } from './mob.ts';
import type { Mobs } from './mobs.ts';
import { state, type Brain } from './ai/brain.ts';

/** чем правят (клиенту и ядру) */
export const STICKS: Record<string, string> = { strider: 'warped_fungus_on_a_stick', pig: 'carrot_on_a_stick' };
const S = state(() => ({ /** рывок: сколько уже, сколько всего (0 — нет) */ rush: 0, long: 0 }));
/** getControllingPassenger: в седле и удочка в руке */
const led = (w: Mobs, e: Mob) => !!e.rider && !!e.saddle && w.env.hold().includes(STICKS[e.type]);
/** travelRidden: поворот — как у всадника, вперёд всегда; pace — getRiddenSpeed без рывка (double, до приведения к float) */
export const steered = (pace: (e: Mob, b: Brain) => number) => (w: Mobs, e: Mob, b: Brain) => {
  const r = e.rider, s = S(b); b.air = f32(.02); if (!r) return; if (r.jump !== undefined) { if (!s.long && e.saddle) { s.rush = 0; s.long = b.rnd.int(841) + 140; } r.jump = undefined; }
  if (!led(w, e) || e.hp <= 0) return; b.jumping = false; b.path = null; b.xxa = 0; b.zza = 1; e.rot = e.yaw = e.head = f32(r.yaw % 360); e.pitch = f32(r.pitch * .5);
  if (s.long && s.rush++ > s.long) s.long = 0; const k = s.long ? f32(1 + f32(f32(1.15) * msin(f32(f32(s.rush / s.long) * f32(Math.PI))))) : 1;
  b.speed = f32(pace(e, b) * k); b.air = f32(b.speed * f32(.1));
};
