// Лампа (RedstoneLampBlock): загорается сразу, гаснет через 4 тика. Медная (CopperBulbBlock): каждый новый сигнал переключает
import { quiet, type Block } from './block.ts';

export const lamp: Block = {
  notify: quiet,
  changed: (r, x, y, z, i, k) => { const lit = i.p.lit === 'true'; if (lit === r.hasNeighborSignal(x, y, z)) return; if (lit) r.schedule(k, 4); else r.setState(x, y, z, i, { lit: 'true' }); },
  tick: (r, x, y, z, i) => { if (i.p.lit === 'true' && !r.hasNeighborSignal(x, y, z)) r.setState(x, y, z, i, { lit: 'false' }); },
};
export const copperBulb: Block = {
  analog: (_r, _x, _y, _z, i) => i.p.lit === 'true' ? 15 : 0,
  changed: (r, x, y, z, i) => { const sg = r.hasNeighborSignal(x, y, z), was = i.p.powered === 'true'; if (sg !== was) r.setState(x, y, z, i, { powered: String(sg), ...(was ? {} : { lit: String(i.p.lit !== 'true') }) }); },
};
