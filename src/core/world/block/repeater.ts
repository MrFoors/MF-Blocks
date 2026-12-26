// Повторитель (RepeaterBlock): задержка 1…4, сбоку запитан другим — заперт
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { AXIS, type Block, type Dir, type Info } from './block.ts';
import { alternate, diode, first, input } from './diode.ts';

const on = (i: Info) => i.p.powered === 'true', delay = (i: Info) => (+i.p.delay || 1) * 2;
const locked = (r: Redstone, x: number, y: number, z: number, i: Info) => alternate(r, x, y, z, i) > 0;
export const repeater: Block = {
  ...diode(() => 15), seated: (r, x, y, z, i, k) => { if (input(r, x, y, z, i) > 0) r.schedule(k, 1); },
  changed: (r, x, y, z, i, k) => { // checkTickOnNeighbor: запертость — по миру сейчас, свойство locked меняет форма
    if (locked(r, x, y, z, i)) return; if (on(i) !== input(r, x, y, z, i) > 0 && !r.thisTick.has(k)) r.schedule(k, delay(i), first(r, x, y, z, i) ? -3 : on(i) ? -2 : -1);
  },
  tick: (r, x, y, z, i, k) => {
    if (locked(r, x, y, z, i)) return; const should = input(r, x, y, z, i) > 0;
    if (on(i)) { if (!should) r.setState(x, y, z, i, { powered: 'false' }); } else { r.setState(x, y, z, i, { powered: 'true' }); if (!should) r.schedule(k, delay(i), -2); } // короткий импульс растягивается до задержки
  },
  shaped: (r, x, y, z, i, k, d) => { // сосед сбоку — запертость (setBlock: onPlace — клетка спереди и её соседи)
    if (AXIS[d] === AXIS[i.p.facing as Dir]) return; const v = String(locked(r, x, y, z, i)); if (v === i.p.locked) return;
    r.write(k, str(i.n, { ...i.p, locked: v })); r.front(x, y, z, i.p.facing as Dir); r.shape(k);
  },
};
