// Большой капельник (BigDripleafBlock): наступили — шатается → наполовину → совсем → обратно; сигнал выпрямляет
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import type { Block, Info } from './block.ts';

const NEXT: Record<string, string> = { unstable: 'partial', partial: 'full', full: 'none' }, WAIT: Record<string, number> = { unstable: 10, partial: 10, full: 100 };
/** setTiltAndScheduleTick: флаг 2 — соседи не узнают, форма меняется */
function tilt(r: Redstone, k: string, i: Info, t: string) { if (i.p.tilt !== t) r.setQuiet(k, str(i.n, { ...i.p, tilt: t })); if (WAIT[t]) r.schedule(k, WAIT[t]); }
export const dripleaf: Block = {
  changed: (r, x, y, z, i, k) => { if (r.hasNeighborSignal(x, y, z)) tilt(r, k, i, 'none'); },
  tick: (r, x, y, z, i, k) => { const t = r.hasNeighborSignal(x, y, z) ? 'none' : NEXT[i.p.tilt]; if (t) tilt(r, k, i, t); },
  inside: (r, x, y, z, i, k, standing) => { if (standing && i.p.tilt === 'none' && !r.hasNeighborSignal(x, y, z)) tilt(r, k, i, 'unstable'); }, // стоит сверху (на земле, выше 11/16)
  hit: (r, _x, _y, _z, i, k) => tilt(r, k, i, 'full'),
};
