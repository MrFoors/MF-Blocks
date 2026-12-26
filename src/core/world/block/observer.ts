// Наблюдатель (ObserverBlock): увидел смену перед собой — через 2 тика мигнул на 2 тика; оповещает только блок сзади и его соседей
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { K, OPP, next, type Block, type Dir, type Info } from './block.ts';

const on = (i: Info) => i.p.powered === 'true', off = (i: Info) => str(i.n, { ...i.p, powered: 'false' });
const signal: Block['signal'] = (_r, i, _k, dir) => on(i) && i.p.facing === dir ? 15 : 0;
const behind = (r: Redstone, x: number, y: number, z: number, i: Info) => { const b = K(...next(x, y, z, OPP[i.p.facing as Dir])); r.queueAt(b); r.updateAt(b); };
export const observer: Block = {
  side: true, signal, direct: signal,
  tick: (r, x, y, z, i, k) => { if (on(i)) r.setQuiet(k, off(i)); else { r.setQuiet(k, str(i.n, { ...i.p, powered: 'true' })); r.schedule(k, 2); } behind(r, x, y, z, i); },
  shaped: (r, _x, _y, _z, i, k, d) => { if (i.p.facing === d && !on(i) && !r.waits(k, i.n)) r.schedule(k, 2); },
  removed: (r, x, y, z, i) => { if (on(i)) r.front(x, y, z, i.p.facing as Dir); },
  // горел и ещё ждёт своего «погаснуть», а его увозят, — оповещает то, что перед ним: иначе блок, который он питал, так и остаётся под сигналом (дверь 6×6 — провод на камне)
  pushed: (r, x, y, z, i, k) => { if (on(i) && r.waits(k, i.n)) { r.src = 'observer'; r.front(x, y, z, i.p.facing as Dir); } },
  // приехал — смотрит на соседей заново и срабатывает (на этом летают машины). Приехал горящим, а своего «погаснуть» здесь нет (onPlace) — гаснет сразу (флаг 18) и оповещает
  // то, что перед ним; состояние сменилось внутри setBlock — тогда сам setBlock соседей и формы уже не оповещает, остаётся neighborChanged клетки
  landed: (r, x, y, z, i, k) => {
    if (!on(i)) return r.schedule(k, 2); if (r.waits(k, i.n)) return;
    r.write(k, off(i)); r.src = 'observer'; behind(r, x, y, z, i); r.src = 'moving_piston'; r.queueAt(k); return true;
  },
};
