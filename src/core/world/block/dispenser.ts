// Раздатчик и выбрасыватель (DispenserBlock), автокрафтер (CrafterBlock): сигнал — «сработал» (флаг 2: без оповещения соседей, но форма меняется —
// наблюдатель видит; на этом держатся двери с наблюдателями), тик через 4 — выбросить или скрафтить (предметы — ../blockEntities.ts)
import { str } from '../blocks.ts';
import type { Block } from './block.ts';
import { container } from './container.ts';

const machine = (above: boolean, off: Record<string, string>): Block => ({
  ...container, tick: (r, x, y, z) => { r.onDispense?.(x, y, z, r.get(x, y, z)!); },
  changed: (r, x, y, z, i, k) => {
    const sg = r.hasNeighborSignal(x, y, z) || above && r.hasNeighborSignal(x, y + 1, z), on = i.p.triggered === 'true'; if (sg === on) return;
    if (sg) { r.schedule(k, 4); r.setQuiet(k, str(i.n, { ...i.p, triggered: 'true' })); } else r.setQuiet(k, str(i.n, { ...i.p, triggered: 'false', ...off }));
  },
});
export const dispenser: Block = { ...machine(true, {}), numb: true }; // сигнал рядом или (квази-связь) над ним
/** CrafterBlockEntity.getRedstoneSignal: занятые и отключённые слоты */
export const crafter: Block = {
  ...machine(false, { crafting: 'false' }),
  analog: (r, x, y, z) => { const d = r.data(x, y, z) as { Items?: { Slot: number, count: number }[], disabled_slots?: number[] } | undefined; let c = 0; for (let n = 0; n < 9; n++) if (d?.Items?.some(t => t.Slot === n && t.count > 0) || d?.disabled_slots?.includes(n)) c++; return c; },
};
