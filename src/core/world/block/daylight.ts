// Датчик дневного света (DaylightDetectorBlock): сила — свет неба, вечером и утром слабее по высоте солнца; обратный — 15 минус свет. Меряет раз в секунду
// (block/entity/daylight.ts) и когда его переключили
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { K, type Block, type Info } from './block.ts';

const f32 = Math.fround;
/** сила: sky — свет неба с учётом ночи и погоды, sun — угол солнца в градусах */
export function daylight(sky: number, sun: number, inverted: boolean) {
  if (inverted) sky = 15 - sky; else if (sky > 0) { let a = f32(f32(sun) * f32(Math.PI / 180)); a = f32(a + f32(f32((a < f32(Math.PI) ? 0 : f32(Math.PI * 2)) - a) * f32(.2))); sky = Math.round(sky * Math.cos(a)); }
  return Math.max(0, Math.min(15, sky));
}
/** updateSignalStrength */
export function measure(r: Redstone, x: number, y: number, z: number, i: Info | null = r.of(r.get(x, y, z)) ?? null) {
  const d = i?.n === 'daylight_detector' && r.sun?.(x, y, z); if (!d) return; const n = String(daylight(d[0], d[1], i.p.inverted === 'true')); if (n !== i.p.power) r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, power: n }));
}
export const daylightDetector: Block = { side: true, signal: (_r, i) => +i.p.power || 0, clicked: (r, x, y, z, i, k) => { r.shape(k); measure(r, x, y, z, i); return true; } };

/** сундук-ловушка (TrappedChestBlock): сила — сколько его открыли, сильный — в блок под ним. Пока открыт, раз в 5 тиков пересчитывает (ContainerOpenersCounter) */
export const opens = (r: Redstone, k: string) => Math.min(15, r.open.get(k) ?? 0);
/** открывших стало n */
export function recount(r: Redstone, x: number, y: number, z: number, n: number) {
  const k = K(x, y, z), i = r.of(r.get(x, y, z)), was = r.open.get(k) ?? 0; if (n > 0) r.open.set(k, n); else r.open.delete(k);
  if (i?.n === 'trapped_chest' && was !== n) { r.src = i.n; r.multi(x, y, z); r.multi(x, y - 1, z); } if (i && n > 0) r.schedule(k, 5);
}
