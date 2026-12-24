// Углы как в игре: float, повороты Mth и Control, atan2 — по таблице игры
import { f32 } from '../base.ts';

/** 180F / (float) Math.PI — одно число float */
export const DEG = f32(180 / f32(Math.PI));
/** Mth.wrapDegrees, rotateIfNecessary, Control.rotateTowards */
export const wrap = (a: number) => { a = f32(a % 360); if (a >= 180) a = f32(a - 360); if (a < -180) a = f32(a + 360); return a; };
export const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
export const limit = (base: number, target: number, max: number) => f32(target - clamp(wrap(f32(target - base)), max));
/** MoveControl.rotlerp: повернуть не больше чем на max, ответ — 0…360 */
export const turnTo = (from: number, to: number, max: number) => { const r = f32(from + clamp(wrap(f32(to - from)), max)); return r < 0 ? f32(r + 360) : r > 360 ? f32(r - 360) : r; };
export const towards = (from: number, to: number, max: number) => f32(from + clamp(wrap(f32(to - from)), max));
/** Mth.atan2 — по таблице игры */
const ASIN = Array.from({ length: 257 }, (_, i) => Math.asin(i / 256)), COS = ASIN.map(Math.cos), BIAS = 2 ** 44, B = new DataView(new ArrayBuffer(8));
export function atan2(y: number, x: number) {
  const d2 = x * x + y * y, ny = y < 0, nx = x < 0; if (ny) y = -y; if (nx) x = -x; const steep = y > x; if (steep) [x, y] = [y, x];
  B.setFloat64(0, d2); B.setBigInt64(0, 6910469410427058090n - (B.getBigInt64(0) >> 1n)); const q = B.getFloat64(0), rinv = q * (1.5 - .5 * d2 * q * q); x *= rinv; y *= rinv;
  const yp = BIAS + y; B.setFloat64(0, yp); const i = B.getInt32(4), sd = y * COS[i] - x * (yp - BIAS); let t = ASIN[i] + (6 + sd * sd) * sd * .16666666666666666;
  if (steep) t = Math.PI / 2 - t; if (nx) t = Math.PI - t; return ny ? -t : t;
}
export const yawTo = (dx: number, dz: number) => f32(f32(atan2(dz, dx) * DEG) - 90);
