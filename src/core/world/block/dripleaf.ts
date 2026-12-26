// Большой капельник (BigDripleafBlock): наступили — шатается → наполовину → совсем → обратно; сигнал выпрямляет
import { str } from '../blocks.ts';
import { survives } from '../support.ts';
import type { Redstone } from '../redstone.ts';
import type { Block, Info } from './block.ts';

const NEXT: Record<string, string> = { unstable: 'partial', partial: 'full', full: 'none' }, WAIT: Record<string, number> = { unstable: 10, partial: 10, full: 100 };
const holds = (r: Redstone, x: number, y: number, z: number, s: string) => survives(s, (a, b, c) => r.get(x + a, y + b, z + c) ?? undefined, y - r.min);
/** setTiltAndScheduleTick: флаг 2 — соседи не узнают, форма меняется */
function tilt(r: Redstone, k: string, i: Info, t: string) { if (i.p.tilt !== t) r.setQuiet(k, str(i.n, { ...i.p, tilt: t })); if (WAIT[t]) r.schedule(k, WAIT[t]); }
/** стебель: сломали лист или низ — ломается своим тиком, по блоку */
export const dripleafStem: Block = {
  shaped: (r, x, y, z, _i, k, d, s) => { if ((d === 'down' || d === 'up') && !holds(r, x, y, z, s)) r.schedule(k, 1); },
  tick: (r, x, y, z) => { const s = r.get(x, y, z)!; if (holds(r, x, y, z, s)) return; r.onBreak?.(x, y, z, s); r.setBlockAndUpdate(x, y, z, /waterlogged=true/.test(s) ? 'minecraft:water[level=0]' : null); },
};
export const dripleaf: Block = {
  shaped: (r, x, y, z, i, k, d) => { if (d === 'up' && r.of(r.get(x, y + 1, z))?.n === 'big_dripleaf') r.setQuiet(k, str('big_dripleaf_stem', { facing: i.p.facing, waterlogged: i.p.waterlogged })); },
  changed: (r, x, y, z, i, k) => { if (r.hasNeighborSignal(x, y, z)) tilt(r, k, i, 'none'); },
  tick: (r, x, y, z, i, k) => { const t = r.hasNeighborSignal(x, y, z) ? 'none' : NEXT[i.p.tilt]; if (t) tilt(r, k, i, t); },
  inside: (r, x, y, z, i, k, standing) => { if (standing && i.p.tilt === 'none' && !r.hasNeighborSignal(x, y, z)) tilt(r, k, i, 'unstable'); }, // стоит сверху (на земле, выше 11/16)
  hit: (r, _x, _y, _z, i, k) => tilt(r, k, i, 'full'),
};
