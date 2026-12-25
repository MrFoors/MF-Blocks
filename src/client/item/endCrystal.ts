// Кристалл Края (EndCrystalItem): ставится только на обсидиан и коренную породу, если над ними пусто; занято ли место кем-то — решает ядро
import { K, sendCrystal, world } from '../../editor/edit.ts';
import type { Item } from './item.ts';

const spot = (k?: string) => { if (!k || !/^minecraft:(obsidian|bedrock)\b/.test(world.get(k) ?? '')) return null; const [x, y, z] = k.split(',').map(Number); return world.get(K(x, y + 1, z)) ? null : k; };
export const endCrystal: Item = { place: h => { const k = spot(h.key); if (k) sendCrystal(k); } };
