// Икра (FrogspawnBlock): держится на воде, через 3–10 минут из неё выходят 2–5 головастиков. ponytail: упавший сверху блок её не давит
import type { Block } from './block.ts';
import type { Redstone } from '../redstone.ts';
import { fluidOf } from '../fluid.ts';

/** canSurvive: под ней вода, а сама не залита */
const holds = (r: Redstone, x: number, y: number, z: number) => fluidOf(r.get(x, y - 1, z))?.t === 'water';
export const frogspawn: Block = {
  arrive: (r, _x, _y, _z, _i, k) => r.schedule(k, 3600 + Math.floor(Math.random() * 8400)),
  shaped: (r, x, y, z, _i, _k, d) => { if (d === 'down' && !holds(r, x, y, z)) r.setBlockAndUpdate(x, y, z, null); },
  tick: (r, x, y, z) => { if (holds(r, x, y, z)) r.onSpawn?.(x, y, z); else r.setBlockAndUpdate(x, y, z, null); },
};
