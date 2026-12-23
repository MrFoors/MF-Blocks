// Рычаг (LeverBlock) и общее у приделанных к грани (FaceAttachedHorizontalDirectionalBlock)
import { OPP, next, type Block, type Dir, type Info } from './block.ts';
import type { Redstone } from '../redstone.ts';

const on = (i: Info) => i.p.powered === 'true';
/** getConnectedDirection */
const attached = (i: Info): Dir => i.p.face === 'ceiling' ? 'down' : i.p.face === 'floor' ? 'up' : i.p.facing as Dir;
/** updateNeighbours: сам и блок опоры */
const both = (r: Redstone, x: number, y: number, z: number, i: Info) => { r.multi(x, y, z); r.multi(...next(x, y, z, OPP[attached(i)])); };
export const lever: Block = {
  side: true, signal: (_r, i) => on(i) ? 15 : 0, direct: (_r, i, _k, dir) => on(i) && attached(i) === dir ? 15 : 0,
  notify: (r, x, y, z, i) => { r.multi(x, y, z); both(r, x, y, z, i); }, // флаг 3 и updateNeighbours
  placed: (r, x, y, z, i) => { if (on(i)) both(r, x, y, z, i); }, removed: (r, x, y, z, i) => { if (on(i)) both(r, x, y, z, i); }, clicked: (r, x, y, z, i) => { r.multi(x, y, z); both(r, x, y, z, i); return true; },
};
