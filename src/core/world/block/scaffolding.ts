// Подмостки (ScaffoldingBlock): сосед сменился — через тик пересчитать, далеко ли опора; дальше шести — ломаются, а кто уже был без опоры — падает
import { str } from '../blocks.ts';
import { reach } from '../support.ts';
import type { Block } from './block.ts';

export const scaffolding: Block = {
  arrive: (r, _x, _y, _z, _i, k) => r.schedule(k, 1), shaped: (r, _x, _y, _z, _i, k) => r.schedule(k, 1),
  tick: (r, x, y, z, i) => {
    const n = y === r.min ? 0 : reach((a, b, c) => r.get(x + a, y + b, z + c) ?? undefined), s = str(i.n, { ...i.p, distance: String(n), bottom: String(n > 0 && r.of(r.get(x, y - 1, z))?.n !== 'scaffolding') });
    if (n < 7) { if (s !== r.get(x, y, z)) { r.schedule(x + ',' + y + ',' + z, 1); r.setBlockAndUpdate(x, y, z, s); } return; } // onPlace: сменил вид — ещё тик и себе
    if (i.p.distance === '7') return void r.onFall?.(x, y, z, s, 0); const was = r.get(x, y, z)!; r.onBreak?.(x, y, z, was); r.setBlockAndUpdate(x, y, z, i.p.waterlogged === 'true' ? 'minecraft:water[level=0]' : null);
  },
};
