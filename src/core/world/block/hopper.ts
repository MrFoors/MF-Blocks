// Воронка (HopperBlock.checkPoweredState): под сигналом выключена — флаг 2 (соседи не узнают, наблюдатель видит). Предметы — ../blockEntities.ts
import { str } from '../blocks.ts';
import type { Block } from './block.ts';
import { container } from './container.ts';

export const hopper: Block = { ...container, changed: (r, x, y, z, i, k) => { const on = !r.hasNeighborSignal(x, y, z); if (on !== (i.p.enabled !== 'false')) r.setQuiet(k, str(i.n, { ...i.p, enabled: String(on) })); } };
