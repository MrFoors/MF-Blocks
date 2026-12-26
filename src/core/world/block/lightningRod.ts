// Громоотвод (LightningRodBlock): ударила молния — 8 тиков даёт сигнал 15; сильный — только в блок, на котором стоит
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { K, OPP, next, type Block, type Dir, type Info } from './block.ts';

const on = (i: Info) => i.p.powered === 'true', base = (r: Redstone, x: number, y: number, z: number, i: Info) => r.multi(...next(x, y, z, OPP[i.p.facing as Dir]));
export const lightningRod: Block = {
  side: true, signal: (_r, i) => on(i) ? 15 : 0, direct: (_r, i, _k, dir) => on(i) && i.p.facing === dir ? 15 : 0,
  tick: (r, x, y, z, i) => { if (!on(i)) return; r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, powered: 'false' })); base(r, x, y, z, i); },
  removed: (r, x, y, z, i) => { if (on(i)) base(r, x, y, z, i); },
  placed: (r, x, y, z, i) => { const k = K(x, y, z); if (on(i) && !r.waits(k, i.n)) r.schedule(k, 8); },
};
/** onLightningStrike */
export function charge(r: Redstone, x: number, y: number, z: number) {
  const i = r.of(r.get(x, y, z)); if (!i || !/lightning_rod$/.test(i.n)) return false; r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, powered: 'true' })); base(r, x, y, z, i); r.schedule(K(x, y, z), 8); return true;
}
