// Земля под постройкой (Beardifier): к плотности добавляется насыпь под каждой жёсткой частью и выемка над её полом, у стыков частей — вдвое слабее.
// Крепость и руины троп засыпаны: у её частей плотность только растёт (bury). Древний город — в пещере по размеру частей (cave, в игре beard_box). Камеры испытаний завёрнуты в камень со всех сторон (wrap, в игре encapsulate)
import type { Box } from '../structure/site.ts';
import type { R } from './rust.ts';

/** жёсткие части: коробка и насколько пол выше её низа; стыки: x, y пола, z. Простые данные — уходят в потоки */
export type Beard = { boxes: [box: Box, floor: number, how?: 'bury' | 'cave' | 'wrap'][], joints: [number, number, number][] };
export const REACH = 12; const f = Math.fround, SIZE = REACH * 2, K8 = f(.8), K4 = f(.4);
export const KERNEL = Float32Array.from({ length: SIZE ** 3 }, (_, i) => { const y = i % SIZE - REACH + .5, x = Math.floor(i / SIZE) % SIZE - REACH, z = Math.floor(i / SIZE / SIZE) - REACH; return Math.E ** (-(x * x + y * y + z * z) / 16); });
/** Mth.fastInvSqrt: приближение через биты числа */
const D = new Float64Array(1), W = new Uint32Array(D.buffer);
function inv(x: number) { D[0] = x; const lo = (W[0] >>> 1 | W[1] << 31) >>> 0, hi = W[1] >>> 1, a = 0xc7b537aa - lo; W[0] = a; W[1] = 0x5fe6eb50 - hi - (a < 0 ? 1 : 0); const v = D[0]; return v * (1.5 - .5 * x * v * v); }
/** вклад в клетке: dx, dy, dz — от −12 до 11 */
function push(dx: number, dy: number, dz: number, /** над полом, если не то же */ up = dy) { const y = up + .5; return f(f(f(-y * f(inv(f(f(dx * dx + y * y + dz * dz) / 2)))) / 2) * KERNEL[((dz + REACH) * SIZE + dx + REACH) * SIZE + dy + REACH]); }

/** то же модулем land.rs: плотность уже в его памяти */
export function beardFast(r: NonNullable<typeof R>, b: Beard) {
  for (const [q, up, how] of b.boxes) { const floor = q[1] + up; if (how === 'bury') r.bury(q[0], q[2], q[3], q[5], floor); else if (how === 'cave') r.cave(q[0], q[2], q[3], q[5], floor, q[4], K8); else if (how) r.wrap(q[0], q[1], q[2], q[3], q[4], q[5], K8); else r.each(q[0], q[2], q[3], q[5], floor, K8, 1); }
  for (const [x, y, z] of b.joints) r.each(x, z, x, z, y, K4, 0); r.end();
}
/** добавить к плотности чанка p: (z · 16 + x) · высота + (y − min) */
export function beardify(p: Float32Array, b: Beard, X: number, min: number, Z: number, height: number) {
  const sum = new Float32Array(p.length); // сначала вся добавка, потом к плотности: от порядка зависит последний знак
  const each = (x0: number, z0: number, x1: number, z1: number, floor: number, k: number, box: boolean) => {
    for (let z = Math.max(0, z0 - REACH - Z); z <= Math.min(15, z1 + REACH - 1 - Z); z++) for (let x = Math.max(0, x0 - REACH - X); x <= Math.min(15, x1 + REACH - 1 - X); x++) {
      const dx = box ? Math.max(0, x0 - X - x, X + x - x1) : X + x - x0, dz = box ? Math.max(0, z0 - Z - z, Z + z - z1) : Z + z - z0; if (dx >= REACH || dz >= REACH) continue; const col = (z * 16 + x) * height;
      for (let y = Math.max(0, floor - REACH - min); y <= Math.min(height - 1, floor + REACH - 1 - min); y++) sum[col + y] += f(push(dx, min + y - floor, dz) * k); } };
  const bury = (q: Box, floor: number) => { for (let z = Math.max(0, q[2] - 5 - Z); z <= Math.min(15, q[5] + 5 - Z); z++) for (let x = Math.max(0, q[0] - 5 - X); x <= Math.min(15, q[3] + 5 - X); x++) { const dx = Math.max(0, q[0] - X - x, X + x - q[3]), dz = Math.max(0, q[2] - Z - z, Z + z - q[5]), col = (z * 16 + x) * height;
    for (let y = Math.max(0, floor - 11 - min); y <= Math.min(height - 1, floor + 11 - min); y++) { const dy = (min + y - floor) / 2, far = f(dx * dx + dy * dy + dz * dz); if (far < 36) sum[col + y] += f(1 - f(f(Math.sqrt(far)) / 6)); } } };
  const cave = (q: Box, floor: number) => { for (let z = Math.max(0, q[2] - REACH + 1 - Z); z <= Math.min(15, q[5] + REACH - 1 - Z); z++) for (let x = Math.max(0, q[0] - REACH + 1 - X); x <= Math.min(15, q[3] + REACH - 1 - X); x++) { const dx = Math.max(0, q[0] - X - x, X + x - q[3]), dz = Math.max(0, q[2] - Z - z, Z + z - q[5]), col = (z * 16 + x) * height;
    for (let y = Math.max(0, floor - REACH + 1 - min); y <= Math.min(height - 1, q[4] + REACH - 1 - min); y++) { const h = min + y; sum[col + y] += f(push(dx, Math.max(0, floor - h, h - q[4]), dz, h - floor) * K8); } } };
  const wrap = (q: Box) => { for (let z = Math.max(0, q[2] - REACH + 1 - Z); z <= Math.min(15, q[5] + REACH - 1 - Z); z++) for (let x = Math.max(0, q[0] - REACH + 1 - X); x <= Math.min(15, q[3] + REACH - 1 - X); x++) { const dx = Math.max(0, q[0] - X - x, X + x - q[3]) / 2, dz = Math.max(0, q[2] - Z - z, Z + z - q[5]) / 2, col = (z * 16 + x) * height;
    for (let y = Math.max(0, q[1] - REACH + 1 - min); y <= Math.min(height - 1, q[4] + REACH - 1 - min); y++) { const dy = Math.max(0, q[1] - min - y, min + y - q[4]) / 2, far = f(dx * dx + dy * dy + dz * dz); if (far < 36) sum[col + y] += f(f(1 - f(f(Math.sqrt(far)) / 6)) * K8); } } };
  for (const [q, floor, how] of b.boxes) if (how) ({ bury, cave, wrap })[how](q, q[1] + floor); else each(q[0], q[2], q[3], q[5], q[1] + floor, K8, true); for (const [x, y, z] of b.joints) each(x, z, x, z, y, K4, false);
  for (let i = 0; i < p.length; i++) if (sum[i]) p[i] += sum[i];
}
