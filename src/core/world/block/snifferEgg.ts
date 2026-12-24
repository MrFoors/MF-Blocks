// Яйцо нюхача (SnifferEggBlock): трескается дважды и лопается — по 6–7 минут на каждый шаг, на блоке мха — вдвое быстрее. ponytail: блёсток над мхом нет
import { K, quiet, type Block } from './block.ts';
import type { Redstone } from '../redstone.ts';

const wait = (r: Redstone, x: number, y: number, z: number) => r.schedule(K(x, y, z), (/^minecraft:moss_block\b/.test(r.get(x, y - 1, z) ?? '') ? 4000 : 8000) + Math.floor(Math.random() * 300));
export const snifferEgg: Block = {
  notify: quiet, arrive: (r, x, y, z) => wait(r, x, y, z),
  tick: (r, x, y, z, i) => { if (i.p.hatch === '2') return r.onSpawn?.(x, y, z); r.setState(x, y, z, i, { hatch: String(+(i.p.hatch ?? 0) + 1) }); wait(r, x, y, z); },
};
