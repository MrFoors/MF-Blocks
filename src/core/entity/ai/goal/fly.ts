// Полёт на месте и поиск точки в воздухе (FlyingMoveControl, HoverRandomPos, AirAndWaterRandomPos, AirRandomPos) — для пчелы.
// ponytail: у попугая (animal/parrot.ts) пока свои такие же — перевести его сюда, когда будет кто-то третий
import { f32 } from '../../base.ts';
import { fluidOf } from '../../../world/fluid.ts';
import { DEG, atan2, turnTo, yawTo } from '../angles.ts';
import { malusOf, pathType } from '../path.ts';
import type { Brain } from '../brain.ts';

/** куда искать: сторона (x, z), насколько далеко и высоко, на сколько выше или ниже себя, разброс угла */
export type Aim = { x: number, z: number, h: number, v: number, up?: number, wide?: number };
export const HALF = f32(Math.PI / 2);
const bad = (b: Brain, p: number[]) => malusOf(b.walker(), pathType(b.env.get, b.env.minY, p[0], p[1], p[2])) !== 0;
const water = (b: Brain, p: number[]) => fluidOf(b.env.get(p[0], p[1], p[2]) ?? undefined)?.t === 'water';
/** RandomPos.generateRandomDirectionWithinRadians: наугад в сторону */
function dir(b: Brain, { x, z, h, v, up = 0, wide = HALF }: Aim) {
  const { e, rnd: r } = b, a = atan2(z, x) - HALF + f32(f32(2 * r.float()) - 1) * wide, d = Math.sqrt(r.double()) * h * f32(Math.sqrt(2)), X = -d * Math.sin(a), Z = d * Math.cos(a);
  if (Math.abs(X) > h || Math.abs(Z) > h) return null; const dy = r.int(2 * v + 1) - v + up, [q, w] = b.homing(Math.floor(X), Math.floor(Z), h), p = [Math.floor(q + e.x), Math.floor(dy + e.y), Math.floor(w + e.z)]; return b.strays(h) || b.atHome(p) ? p : null;
}
/** 10 попыток, лучшая по весу клетки */
function best(b: Brain, make: () => number[] | null) { let top = -Infinity, to: number[] | null = null; for (let i = 0; i < 10; i++) { const p = make(); if (!p) continue; const v = b.value(p[0], p[1], p[2]); if (v > top) { top = v; to = p; } } return to; }
/** HoverRandomPos: над землёй на 1…3 блока */
export const hover = (b: Brain, aim: Aim) => best(b, () => {
  const p = dir(b, aim); if (!p || p[1] < b.env.minY || !b.solidUnder(p[0], p[1], p[2])) return null; const k = b.rnd.int(3) + 1, solid = () => b.solid(p[0], p[1], p[2]);
  if (solid()) { p[1]++; while (solid()) p[1]++; for (const y = p[1]; p[1] - y < k;) { p[1]++; if (solid()) { p[1]--; break; } } } return water(b, p) || bad(b, p) ? null : p;
});
/** AirAndWaterRandomPos; dry — не в воду (AirRandomPos) */
export const air = (b: Brain, aim: Aim, dry = false) => best(b, () => { const p = dir(b, aim); if (!p || p[1] < b.env.minY) return null; while (b.solid(p[0], p[1], p[2])) p[1]++; return bad(b, p) || dry && water(b, p) ? null : p; });
/** FlyingMoveControl, hoversInPlace: замер — висит; tilt — на сколько за тик наклоняется; walk, fly — скорость на земле и в воздухе */
export function glide(b: Brain, tilt: number, walk: number, fly: number, /** остановился — опускается */ falls = false) {
  const { e } = b, still = () => { b.yya = b.zza = 0; }; if (b.op !== 'move') { if (falls) b.light = false; return still(); } b.op = 'wait'; b.light = true;
  const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z; if (x * x + y * y + z * z < f32(2.5000003e-7)) return still();
  e.rot = turnTo(e.rot, yawTo(x, z), 90); const v = f32(b.wantSpeed * (e.onGround ? walk : fly)), h = Math.sqrt(x * x + z * z); b.setSpeed(v);
  if (Math.abs(y) > f32(1e-5) || Math.abs(h) > f32(1e-5)) { e.pitch = Math.max(-90, Math.min(90, turnTo(e.pitch, f32(-(atan2(y, h) * DEG)), tilt))); /* setXRot: вверх (340°) становится 90 — так и в игре */ b.yya = y > 0 ? v : -v; }
}
