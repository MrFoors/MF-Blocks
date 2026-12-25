// Верхом с приманкой на удочке (ItemSteerable, ItemBasedSteering): страйдер и свинья идут сами, игрок только поворачивает; удочкой — рывок
import { msin } from '../mth.ts';
import { boxesNear, f32 } from './base.ts';
import { info } from '../world/game.ts';
import type { Mob } from './mob.ts';
import type { Mobs } from './mobs.ts';
import { STICKS, state, type Brain } from './ai/brain.ts';

export { STICKS };
const S = state(() => ({ /** рывок: сколько уже, сколько всего (0 — нет) */ rush: 0, long: 0 }));
/** ItemBasedSteering.boost: рывок, если уже не рвётся */
export function spur(b: Brain) { const s = S(b); if (!s.long && b.e.saddle) { s.rush = 0; s.long = b.rnd.int(841) + 140; } }
/** travelRidden: поворот — как у всадника, вперёд всегда; pace — getRiddenSpeed без рывка (double, до приведения к float) */
export const steered = (pace: (e: Mob, b: Brain) => number) => (w: Mobs, e: Mob, b: Brain) => {
  const r = e.rider, s = S(b); b.air = f32(.02); if (!r) { if (e.saddle) e.step = w.kind(e).step ?? .6; return; }
  const on = b.led; e.step = on ? 1 : w.kind(e).step ?? .6; /* maxUpStep: под всадником — на целый блок */ if (!on || e.hp <= 0) return; b.jumping = false; b.path = null; b.xxa = 0; b.zza = 1; e.rot = e.yaw = e.head = f32(r.yaw % 360); e.pitch = f32(r.pitch * .5);
  if (s.long && s.rush++ > s.long) s.long = 0; const k = s.long ? f32(1 + f32(f32(1.15) * msin(f32(f32(s.rush / s.long) * f32(Math.PI))))) : 1;
  b.speed = f32(pace(e, b) * k); b.air = f32(b.speed * f32(.1));
};
/** Animal.getDismountLocationForPassenger: в клетку справа, слева, сзади наискось… — стоя, присев, ползком; некуда — на спину */
export function getOff(w: Mobs, e: Mob): number[] {
  const { get, minY } = w.env, STEP = [[0, 1], [-1, 0], [0, -1], [1, 0]], fwd = Math.floor(e.rot / 90 + .5) & 3, R = STEP[(fwd + 1) & 3], L = STEP[(fwd + 3) & 3], F = STEP[fwd], B = STEP[(fwd + 2) & 3], sum = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1]];
  const top = (x: number, y: number, z: number) => { if (y < minY) return 1; const s = get(x, y, z), c = s ? info(s)?.collision : null; return c?.length ? Math.max(...c.map(b => b[4] + .5)) : -Infinity; }, [X, Y, Z] = [e.x, e.y, e.z].map(Math.floor);
  for (const h of [1.8, 1.5, .6]) for (const [dx, dz] of [R, L, sum(B, R), sum(B, L), sum(F, R), sum(F, L), B, F]) {
    const own = top(X + dx, Y, Z + dz), under = top(X + dx, Y - 1, Z + dz), fl = own > -Infinity ? own : under >= 1 ? under - 1 : -Infinity; if (fl === -Infinity || fl >= 1) continue;
    const x = X + dx + .5, y = Y + fl, z = Z + dz + .5, c = [x - .3, y, z - .3, x + .3, y + h, z + .3]; if (!boxesNear(get, minY, c, [0, 0, 0]).some(b => b[0] < c[3] - 1e-7 && b[3] > c[0] + 1e-7 && b[1] < c[4] - 1e-7 && b[4] > c[1] + 1e-7 && b[2] < c[5] - 1e-7 && b[5] > c[2] + 1e-7)) return [x, y, z];
  }
  return [e.x, e.y + e.tall!, e.z];
}
