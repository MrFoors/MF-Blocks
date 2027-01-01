// Око Эндера (EyeOfEnder): летит к крепости сквозь всё, через 80 тиков падает предметом (4 из 5) или разбивается. Где крепость, ищет клиент (item/enderEye.ts)
import { fluidPush } from '../base.ts';
import type { Shots } from './projectile.ts';
import type { Thrown } from './throw.ts';

export type Eye = Thrown & { aim: number[], age: number, /** упадёт целым */ whole: boolean };
/** далёкая цель — точка в 12 блоках к ней и на 8 выше (signalTo) */
export function eye(w: Shots, at: number[], to: number[]) {
  const s = w.taped('eye_of_ender'); if (s) at = [s[2], s[3], s[4]]; const dx = to[0] - at[0], dz = to[2] - at[2], d = Math.sqrt(dx * dx + dz * dz);
  return w.add<Eye>({ mine: true, ...w.base(s?.[0] ?? 0, at[0], at[1], at[2], [0, 0, 0]), kind: 'bottle', wet: false, what: 'ender_eye', fire: 0, age: 0,
    aim: d > 12 ? [at[0] + dx / d * 12, at[1] + 8, at[2] + dz / d * 12] : to, whole: s ? s[8] === 'whole:true' : Math.floor(w.env.random() * 5) > 0 });
}
export function tickEye(w: Shots, e: Eye) {
  e.xo = e.x; e.yo = e.y; e.zo = e.z; e.wet = fluidPush(e, w.env.get, false).water > 0; const v = [e.vx, e.vy, e.vz]; e.x += v[0]; e.y += v[1]; e.z += v[2];
  const dx = e.aim[0] - e.x, dz = e.aim[2] - e.z, d = Math.sqrt(dx * dx + dz * dz), was = Math.sqrt(v[0] * v[0] + v[2] * v[2]); let go = was + .0025 * (d - was), vy = v[1]; if (d < 1) { go *= .8; vy *= .8; } // updateDeltaMovement
  const k = go / d; e.vx = dx * k; e.vy = vy + ((e.y - v[1] < e.aim[1] ? 1 : -1) - vy) * .015; e.vz = dz * k; w.changed.add(e);
  w.env.fx?.(['eye', e.x, e.y, e.z, e.vx, e.vy, e.vz, +e.wet]); if (++e.age <= 80) return;
  w.env.sound?.(e, 'entity.ender_eye.death', 1, 1); w.remove(e); if (e.whole) w.env.fish?.(e.x, e.y, e.z, { id: 'minecraft:ender_eye', count: 1 }); else w.env.fx?.(['eyeBreak', Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)]);
}
