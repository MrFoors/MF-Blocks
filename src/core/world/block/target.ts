// Мишень (TargetBlock): слабый сигнал во все стороны; сила — по расстоянию точки от центра грани, 8 тиков, от стрелы — 20
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import type { Block, Info } from './block.ts';

/** onPlace: приехала с поршнем или поставлена горящей, а своего тика нет — гаснет */
const off = (r: Redstone, i: Info, k: string) => { if (!+i.p.power || r.waits(k, i.n)) return false; r.write(k, str(i.n, { ...i.p, power: '0' })); return true; }; // флаги 18: ни соседи, ни формы
export const target: Block = {
  placed: (r, _x, _y, _z, i, k) => { off(r, i, k); }, landed: (r, _x, _y, _z, i, k) => { if (!off(r, i, k)) return; r.queueAt(k); return true; },
  side: true, signal: (_r, i) => +i.p.power || 0, tick: (r, x, y, z, i) => { if (+i.p.power) r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, power: '0' })); },
  hit: (r, x, y, z, i, k, face, pt, arrow) => {
    if (r.waits(k, i.n)) return; const far = Math.max(...[0, 1, 2].filter(a => a !== face >> 1).map(a => Math.abs(pt[a] - Math.floor(pt[a]) - .5)));
    r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, power: String(Math.max(1, Math.ceil(15 * Math.min(1, Math.max(0, (.5 - far) / .5))))) })); r.schedule(k, arrow ? 20 : 8);
  },
};
