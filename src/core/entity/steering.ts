// Верхом с приманкой на удочке (ItemSteerable, ItemBasedSteering): страйдер и свинья идут сами, игрок только поворачивает; удочкой — рывок
import { mcos, msin } from '../mth.ts';
import { boxesNear, f32 } from './base.ts';
import { info } from '../world/game.ts';
import { fluidOf } from '../world/fluid.ts';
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
/** где встать в клетке (DismountHelper): пол не выше блока и место под рост h; нет — null */
export function room(w: Mobs, X: number, Y: number, Z: number, h: number, [x, z] = [X + .5, Z + .5], wide = .6): number[] | null {
  const { get, minY } = w.env, top = (y: number) => { if (y < minY) return 1; const s = get(X, y, Z), c = s ? info(s)?.collision : null; return c?.length ? Math.max(...c.map(b => b[4] + .5)) : -Infinity; };
  const own = top(Y), under = top(Y - 1), fl = own > -Infinity ? own : under >= 1 ? under - 1 : -Infinity; if (fl === -Infinity || fl >= 1) return null;
  const y = Y + fl, r = wide / 2, c = [x - r, y, z - r, x + r, y + h, z + r]; return boxesNear(get, minY, c, [0, 0, 0]).some(b => b[0] < c[3] - 1e-7 && b[3] > c[0] + 1e-7 && b[1] < c[4] - 1e-7 && b[4] > c[1] + 1e-7 && b[2] < c[5] - 1e-7 && b[5] > c[2] + 1e-7) ? null : [x, y, z];
}
const TALL = [1.8, 1.5, .6]; // Player.getDismountPoses: стоя, присев, ползком
/** Animal.getDismountLocationForPassenger: в клетку справа, слева, сзади наискось… — стоя, присев, ползком; некуда — на спину */
export function getOff(w: Mobs, e: Mob): number[] {
  const STEP = [[0, 1], [-1, 0], [0, -1], [1, 0]], fwd = Math.floor(e.rot / 90 + .5) & 3, R = STEP[(fwd + 1) & 3], L = STEP[(fwd + 3) & 3], F = STEP[fwd], B = STEP[(fwd + 2) & 3], sum = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1]], [X, Y, Z] = [e.x, e.y, e.z].map(Math.floor);
  for (const h of TALL) for (const [dx, dz] of [R, L, sum(B, R), sum(B, L), sum(F, R), sum(F, L), B, F]) { const p = room(w, X + dx, Y, Z + dz, h); if (p) return p; }
  return [e.x, e.y + e.tall!, e.z];
}
/** Strider.getDismountLocationForPassenger: вперёд, куда смотрит седок, и чуть в стороны; сверху вниз, но не в лаву; некуда — на спину */
export function stepOff(w: Mobs, e: Mob): number[] {
  const yaw = e.rider?.yaw ?? e.rot, far = (f32(e.wide! * 2) + f32(.6) + f32(1e-5)) / 2, top = e.y + e.tall!, seen = new Set<string>();
  for (const turn of [0, -22.5, 22.5, -45, 45]) {
    const a = f32(f32(yaw + turn) * f32(Math.PI / 180)), dx = -msin(a), dz = mcos(a), k = Math.max(Math.abs(dx), Math.abs(dz)), X = Math.floor(e.x + dx * far / k), Z = Math.floor(e.z + dz * far / k);
    for (let y = top, Y = Math.floor(top); y > e.y - .5; y--, Y--) seen.add([X, Y, Z].join());
  }
  for (const c of seen) { const [X, Y, Z] = c.split(',').map(Number); if (fluidOf(w.env.get(X, Y, Z) ?? undefined)?.t === 'lava') continue; for (const h of TALL) { const p = room(w, X, Y, Z, h); if (p) return p; } }
  return [e.x, top, e.z];
}
