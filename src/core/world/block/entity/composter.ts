// Компостер (ComposterBlock — без блок-сущности, контейнер по уровню): до 7 сверху принимает то, что компостируется (слой — с шансом, первый — всегда),
// на 7 через 20 тиков — 8 (костная мука), её снизу забирают — снова 0
import { parse } from '../../blocks.ts';
import { COMPOST } from '../../gen/items.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { base, put, type Box, type Item, type Part } from './box.ts';

/** шанс слоя по правилу игры (ContextIntProviders.compostable: 30, 50, 65, 85, 100 %) */
const CHANCE: Record<string, number> = { 'compostable/low': 30, 'compostable/low_medium': 50, 'compostable/medium': 65, 'compostable/medium_high': 85, 'compostable/always_add_one': 100 };
type Cell = { x: number, y: number, z: number };
const level = (r: BlockEntities, p: Cell) => { const s = r.env.get(p.x, p.y, p.z); return s ? +(parse(s).props.level || 0) : 0; };
const setLevel = (r: BlockEntities, p: Cell, n: number) => r.env.place(p.x, p.y, p.z, put(r.env.get(p.x, p.y, p.z)!, 'level', n));
/** addLayer: пустой — всегда +1, иначе с шансом (LootContext: лента игры); стал 7 — через 20 тиков костная мука */
export function add(r: BlockEntities, p: Cell, it: Item) {
  const lv = level(r, p), c = COMPOST[base(it.id)], rnd = r.env.lootRnd?.(p.x, p.y, p.z), n = typeof c === 'number' ? c : lv === 0 || CHANCE[c] >= 100 ? 1 : (rnd ? rnd.int(100) : Math.floor(r.env.random() * 100)) < (CHANCE[c] ?? 0) ? 1 : 0;
  if (n <= 0) return; const to = Math.min(7, lv + n); setLevel(r, p, to); if (to === 7) r.env.schedule(p.x, p.y, p.z, 20);
}
export const composter: Box = { // соседи узнают от смены уровня, setChanged у него нет
  single: true, mute: true, slots: (r, c, face) => { const lv = level(r, c.parts[0]); return lv < 7 && face === 'up' || lv === 8 && face === 'down' ? [0] : []; }, // getContainer
  canPlace: (r, c, _slot, it) => !c.used && level(r, c.parts[0]) < 7 && COMPOST[base(it.id)] !== undefined, canTake: (_r, c, _slot, it, face) => !c.used && face === 'down' && base(it.id) === 'bone_meal',
  read: (r, p, slot) => slot === 0 && level(r, p) === 8 ? { id: 'minecraft:bone_meal', count: 1 } : null,
  set: (r, p, _slot, it) => { const lv = level(r, p); if (it && lv < 7) add(r, p, it); else if (lv === 8) setLevel(r, p, 0); }, take: (r, p, slot, c) => { c.used = true; r.set(p, slot, null); },
};
