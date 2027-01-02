// Автокрафтер (CrafterBlockEntity, CrafterBlock.dispenseFrom). own — сколько ещё «крафтит»
import { craft, type Slot } from '../../crafting.ts';
import { parse } from '../../blocks.ts';
import { maxStack, type Container } from '../../containers.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { D, OPP, put, same, type Box, type Cont, type Item, type Part } from './box.ts';

const disabled = (r: BlockEntities, p: Part): number[] => (r.env.data(p.k) as { disabled_slots?: number[] } | undefined)?.disabled_slots || [];
export const crafter: Box = {
  load: () => 0, busy: h => h.own > 0, tick: (r, p, s, h) => { if (h.own > 0 && --h.own === 0) r.env.place(p.x, p.y, p.z, put(s, 'crafting', false)); }, // «крафтит» гаснет через 6 тиков (setBlockAndUpdate)
  canPlace: (r, c, slot) => { // не в отключённый, не в полный; в занятый — только если дальше нет пустого или меньшей такой же стопки
    const off = disabled(r, c.parts[0]); if (off.includes(slot)) return false; const cur = r.item(c, slot); if (!cur) return true; if (cur.count >= maxStack(cur.id)) return false;
    for (let i = slot + 1; i < 9; i++) { if (off.includes(i)) continue; const o = r.item(c, i); if (!o || o.count < cur.count && same(o, cur)) return false; } return true;
  },
  set: (r, p, slot, it) => { const off = disabled(r, p); if (off.includes(slot)) { r.env.setData(p.k, { ...(r.env.data(p.k) || {}), disabled_slots: off.filter(i => i !== slot) } as Container); r.notify(p); } r.write(p, slot, it); r.notify(p); }, // отключённый — включить
};
/** тик сработавшего крафтера (через 4 после сигнала): рецепт по сетке, результат и остатки — в контейнер перед ним (нет — выпадают), из каждого занятого слота — минус один;
 *  «крафтит» на 6 тиков (флаг 2: соседи не узнают, но форма — наблюдатель видит) */
export function fire(r: BlockEntities, p: Part, s: string) {
  const { x, y, z } = p, self: Cont = { parts: [p], size: 9 }, grid: Slot[] = Array.from({ length: 9 }, (_, i) => r.read(p, i)), made = craft(grid); r.env.sound?.(x, y, z, made ? 'block.crafter.craft' : 'block.crafter.fail', 1); if (!made) return; // нет рецепта — щелчок
  if (made.result.id === 'minecraft:crafter') r.env.feat?.('crafter_recipe_crafted', { name: 'crafter' }, [x, y, z], 17);
  const h = r.entry(p.k); if (h) h.own = 6; r.env.quiet(x, y, z, put(s, 'crafting', true)); const front = (parse(s).props.orientation || 'north_up').split('_')[0], [a, b, c] = D[front] || D.north;
  const out = (it: Item) => { // dispenseItem: нет контейнера или не влезло — выпадает
    const into = r.containerAt(x + a, y + b, z + c), face = OPP[front]; let rest: Item | null = { ...it };
    if (into && (into.parts[0].box === crafter || it.count > Math.min(99, maxStack(it.id)))) { while (rest && r.addStack(self, into, { ...rest, count: 1 }, face) === null) rest = rest.count > 1 ? { ...rest, count: rest.count - 1 } : null; }
    else if (into) while (rest) { const was: number = rest.count; rest = r.addStack(self, into, rest, face); if (rest && rest.count === was) break; }
    if (rest && rest.count > 0) r.env.spawnItem(x, y, z, [a, b, c], rest);
  };
  out(made.result); for (const it of made.rest) if (it) out(it); for (let i = 0; i < 9; i++) { const it = r.read(p, i); if (it) r.write(p, i, { ...it, count: it.count - 1 }); } r.notify(p);
}
