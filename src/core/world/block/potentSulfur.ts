// Активная сера как блок (PotentSulfurBlock): сменился сосед — другое состояние. Газ, отсчёт и струя — entity/potentSulfur.ts
import { brew } from '../geyser.ts';
import type { Block } from './block.ts';

export const potentSulfur: Block = { shaped: (r, x, y, z, _i, k, _d, s) => { const n = brew(s, r.get(x, y + 1, z), r.get(x, y - 1, z)); if (n !== s) r.setQuiet(k, n); } };
