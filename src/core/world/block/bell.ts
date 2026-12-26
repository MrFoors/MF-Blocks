// Колокол (BellBlock): висел между двух стен и одной не стало — висит на другой; у второй стороны появилась стена — держится за обе. Опора — ../support.ts, звон — entity/bell.ts
import { str } from '../blocks.ts';
import { faceFull } from '../shapes.ts';
import { AXIS, OPP, next, type Block, type Dir } from './block.ts';

export const bell: Block = {
  shaped: (r, x, y, z, i, k, d) => {
    const f = i.p.facing as Dir; if (AXIS[d] !== AXIS[f]) return; const wall = faceFull(r.get(...next(x, y, z, d)) ?? undefined, OPP[d]);
    if (i.p.attachment === 'double_wall' && !wall) r.setQuiet(k, str('bell', { ...i.p, attachment: 'single_wall', facing: OPP[d] }));
    else if (i.p.attachment === 'single_wall' && d === OPP[f] && wall) r.setQuiet(k, str('bell', { ...i.p, attachment: 'double_wall' }));
  },
};
