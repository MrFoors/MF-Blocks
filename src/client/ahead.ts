// В каком порядке просить куски бесконечного мира (tiles.ts, pump). Чистый счёт — без мира и страницы
import { CH } from '../core/world/world.ts';

/** от точки до куска 64×64 */ export const near = (cx: number, cz: number, x: number, z: number) => { const a = cx * CH, b = cz * CH; return Math.hypot(Math.max(a - x, 0, x - a - CH), Math.max(b - z, 0, z - b - CH)); };
/** блоков в секунду, с которых важен путь, а не взгляд: бег — 5,6, полёт в творческом — 11 и 22, элитры с ракетой — 33 */ export const FAST = 16;
/** два самых скорых: [кусок, цена] в любом порядке → номера */ export const first2 = (l: [number, number][]) => [...l].sort((a, b) => a[1] - b[1]).slice(0, 2).map(q => q[0]);
/** чем меньше, тем раньше. look — куда смотрит игрок (или нули), v — скорость, блоков в секунду.
 *  Идёт — сначала ближние, и те, куда смотрит. Летит быстро — сначала полоса вдоль пути: бока на телефоне всё равно не успеть, а в пустоту впереди он упирался (пользователь, 2026-12-31).
 *  Модель (90 с полёта, 33 блока в секунду, кусок за 0,86 с): стоял у пустоты 13 % времени → 0; кусок за 1,3 с: 32 → 11 % */
export function cost(cx: number, cz: number, at: number[], look: number[], v: number[]) {
  const s = Math.hypot(v[0], v[1]); if (s < FAST) { const d = near(cx, cz, at[0], at[1]); return d - (d > CH ? .4 * ((cx * CH + 32 - at[0]) * look[0] + (cz * CH + 32 - at[1]) * look[1]) : 0); }
  let c = Infinity; for (let q = 0; q <= 320; q += 16) c = Math.min(c, near(cx, cz, at[0] + v[0] / s * q, at[1] + v[1] / s * q) * 8 + q); return c;
}
