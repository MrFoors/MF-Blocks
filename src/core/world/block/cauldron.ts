// AbstractCauldronBlock.tick: капля с сосульки долетела — котёл наполняется. Уровень — счёт для компаратора
import { dripped } from '../cauldron.ts';
import { dripsInto } from '../drip.ts';
import type { Block } from './block.ts';

const tick: Block['tick'] = (r, x, y, z) => { const f = dripsInto(r.get, [x, y, z]), to = f && dripped(r.get(x, y, z)!, f); if (!to) return; r.setBlockAndUpdate(x, y, z, to); r.onDrip?.(x, y, z, f); };
export const cauldron: Block = { analog: (_r, _x, _y, _z, i) => +i.p.level || 0, tick };
