// Нажимные плиты (BasePressurePlateBlock, PressurePlateBlock, WeightedPressurePlateBlock)
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { K, type Block, type Info } from './block.ts';

const LIVING = /^(stone|polished_blackstone)_pressure_plate$/; // каменные — только от живых (BlockSetType: MOBS)
const power = (i: Info) => i.p.power !== undefined ? +i.p.power || 0 : i.p.powered === 'true' ? 15 : 0;
const both: Block['placed'] = (r, x, y, z, i) => { if (power(i) > 0) { r.multi(x, y, z); r.multi(x, y - 1, z); } };
/** checkPressed: сила по сущностям на плите (деревянная — любые, каменная — живые, утяжелённые — по числу); сменилась — флаг 2 и соседи
 *  (свои и блока под ней); нажата — проверка снова через 20 тиков (утяжелённые — 10) */
function check(r: Redstone, x: number, y: number, z: number, i: Info) {
  const n = r.entityCount?.([x + 1 / 16, y, z + 1 / 16, x + 15 / 16, y + .25, z + 15 / 16], LIVING.test(i.n)) ?? 0, k = K(x, y, z);
  const w = i.n === 'light_weighted_pressure_plate' ? 15 : i.n === 'heavy_weighted_pressure_plate' ? 150 : 0, sg = !n ? 0 : w ? Math.ceil(Math.fround(Math.fround(Math.min(w, n) / w) * 15)) : 15;
  if (sg !== power(i)) { r.src = i.n; r.setQuiet(k, str(i.n, w ? { ...i.p, power: String(sg) } : { ...i.p, powered: String(sg > 0) })); r.multi(x, y, z); r.multi(x, y - 1, z); }
  if (sg > 0) r.schedule(k, w ? 10 : 20);
}
export const plate: Block = {
  signal: (_r, i) => power(i), direct: (_r, i, _k, dir) => dir === 'up' ? power(i) : 0 /* сильный — в блок под ней */, placed: both, removed: both,
  tick: (r, x, y, z, i) => { if (power(i) > 0) check(r, x, y, z, i); }, inside: (r, x, y, z, i) => { if (!power(i)) check(r, x, y, z, i); },
};
