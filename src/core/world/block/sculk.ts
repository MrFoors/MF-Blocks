// Датчики и крикун скалка как блоки (SculkSensorBlock, CalibratedSculkSensorBlock, SculkShriekerBlock): сигнал, фазы, компаратор. Кто их включает — entity/sculk.ts
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { type Block, type Info } from './block.ts';

const power = (i: Info) => +i.p.power || 0, both = (r: Redstone, x: number, y: number, z: number, n: string) => { r.src = n; r.multi(x, y, z); r.multi(x, y - 1, z); };
export const sensor: Block = {
  side: true, signal: (_r, i) => power(i), direct: (r, i, k, dir) => dir === 'up' ? i.b.signal!(r, i, k, dir) : 0,
  /** частота последней вибрации, пока датчик активен */ analog: (r, x, y, z, i) => i.p.sculk_sensor_phase === 'active' ? (r.data(x, y, z) as { last_vibration_frequency?: number } | undefined)?.last_vibration_frequency ?? 0 : 0,
  tick: (r, x, y, z, i, k) => {
    if (i.p.sculk_sensor_phase === 'cooldown') { r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, sculk_sensor_phase: 'inactive' })); return; }
    if (i.p.sculk_sensor_phase !== 'active') return; r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, sculk_sensor_phase: 'cooldown', power: '0' })); r.schedule(k, 10); both(r, x, y, z, i.n);
  },
  placed: (r, x, y, z, i, k) => { if (power(i) && !r.waits(k, i.n)) r.setQuiet(k, str(i.n, { ...i.p, power: '0' })); },
  removed: (r, x, y, z, i) => { if (i.p.sculk_sensor_phase === 'active') both(r, x, y, z, i.n); },
};
/** сигнал — со всех сторон, кроме той, куда смотрит; сзади у него вход */
export const calibrated: Block = { ...sensor, signal: (_r, i, _k, dir) => dir === i.p.facing ? 0 : power(i) };
export const shrieker: Block = { tick: (r, x, y, z, i) => { if (i.p.shrieking !== 'true') return; r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, shrieking: 'false' })); r.onShriek?.(x, y, z); } };
/** вспышка гаснет через 8 тиков */
export const catalyst: Block = { tick: (r, x, y, z, i) => { if (i.p.bloom === 'true') r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, bloom: 'false' })); } };
