// LeavesBlock: рядом сменилось расстояние до бревна — через тик пересчитать своё; опадение — случайный тик (../grow.ts)
import { str } from '../blocks.ts';
import { away, distance } from '../leaves.ts';
import { next, type Block } from './block.ts';

export const leaves: Block = {
  shaped: (r, x, y, z, i, k, d) => { const n = away(r.get(...next(x, y, z, d))) + 1; if (n !== 1 || +i.p.distance !== n) r.schedule(k, 1); },
  tick: (r, x, y, z, i) => r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, distance: distance((a, b, c) => r.get(x + a, y + b, z + c)) })),
};
