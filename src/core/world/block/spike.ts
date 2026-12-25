// SpeleothemBlock: капельник и серный шип. Толщина — по соседям сразу; без опоры — остриём вверх ломается через тик, сосулька через 2 падает целиком
import { str } from '../blocks.ts';
import { spike as thick, spikeHolds } from '../support.ts';
import { next, type Block, type Info } from './block.ts';

const down = (i: Info | null | undefined) => i?.b === spike && i.p.vertical_direction === 'down';
export const spike: Block = {
  shaped: (r, x, y, z, i, k, d) => {
    if (d !== 'up' && d !== 'down') return; const tip = i.p.vertical_direction, nb = (a: number, b: number, c: number) => r.get(x + a, y + b, z + c); if (tip === 'down' && r.sched.has(k)) return;
    if (d !== tip && !spikeHolds(i.n, tip, nb, y - r.min)) r.schedule(k, tip === 'down' ? 2 : 1);
    else { const t = thick(i.n, tip, nb, i.p.thickness === 'tip_merge'); if (t !== i.p.thickness) r.setQuiet(k, str(i.n, { ...i.p, thickness: t })); }
  },
  tick: (r, x, y, z, i) => {
    if (i.p.vertical_direction === 'up') { if (!spikeHolds(i.n, 'up', (a, b, c) => r.get(x + a, y + b, z + c), y - r.min)) { r.onBreak?.(x, y, z, r.get(x, y, z)!); r.setBlockAndUpdate(x, y, z, i.p.waterlogged === 'true' ? 'minecraft:water[level=0]' : null); } return; }
    // spawnFallingStalactite: вниз до кончика; ранит только он — тем сильнее, чем длиннее сосулька (но не слабее 6 за блок)
    for (let c = [x, y, z] as [number, number, number], q = r.of(r.get(...c)); down(q); c = next(...c, 'down'), q = r.of(r.get(...c))) {
      const tip = /^tip/.test(q!.p.thickness); if (!r.onFall) return; r.onFall(...c, r.get(...c)!, tip ? Math.max(1 + y - c[1], 6) : 0); if (tip) return;
    }
  },
};
