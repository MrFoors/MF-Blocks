// CoralBlock, CoralPlantBlock, CoralFanBlock, CoralWallFanBlock: без воды рядом через 60–99 тиков умирает
import { parse, str } from '../blocks.ts';
import { fluidOf } from '../fluid.ts';
import type { Redstone } from '../redstone.ts';
import { DIRS, next, type Block, type Info } from './block.ts';

const wet = (r: Redstone, x: number, y: number, z: number, i: Info) => i.p.waterlogged === 'true' || DIRS.some(d => fluidOf(r.get(...next(x, y, z, d)) ?? undefined)?.t === 'water');
const dry = (r: Redstone, x: number, y: number, z: number, i: Info, k: string) => { if (!wet(r, x, y, z, i)) r.schedule(k, 60 + (r.dries?.(x, y, z) ?? Math.floor(Math.random() * 40))); };
export const coral: Block = {
  shaped: dry, placed: dry,
  tick: (r, x, y, z, i, k) => { if (wet(r, x, y, z, i)) return; const s = str('dead_' + i.n, i.p); if (parse(s).name !== i.n) { r.write(k, s); r.shape(k); } },
};
