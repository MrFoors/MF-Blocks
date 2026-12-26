// Компаратор (ComparatorBlock): сравнивает или вычитает; сзади читает «счёт» блока (лампа, торт, сундук…)
import type { Redstone } from '../redstone.ts';
import { P, next, type Block, type Dir, type Info } from './block.ts';
import { alternate, diode, first, input } from './diode.ts';

const on = (i: Info) => i.p.powered === 'true';
/** getInputSignal: блок сзади со «счётом» — его число; проводящий блок — число блока за ним */
function back(r: Redstone, x: number, y: number, z: number, i: Info) {
  const v = input(r, x, y, z, i), f = i.p.facing as Dir, c = next(x, y, z, f), own = r.analog(...c, f); if (own !== null) return own;
  return v < 15 && r.conductor(r.get(...c)) ? r.analog(...next(x, y, z, f, 2), f) ?? v : v;
}
function shouldOn(r: Redstone, x: number, y: number, z: number, i: Info) { const v = back(r, x, y, z, i); if (!v) return false; const s = alternate(r, x, y, z, i); return v > s || v === s && i.p.mode === 'compare'; }
function output(r: Redstone, x: number, y: number, z: number, i: Info) { const v = back(r, x, y, z, i); if (!v) return 0; const s = alternate(r, x, y, z, i); return s > v ? 0 : i.p.mode === 'subtract' ? v - s : v; }
/** ComparatorBlockEntity.output: посчитанный или из данных блока (OutputSignal — постройка из схемы) */
function outOf(r: Redstone, k: string) { const v = r.out.get(k); if (v !== undefined) return v; const [x, y, z] = P(k); return (r.data(x, y, z) as { OutputSignal?: number } | undefined)?.OutputSignal ?? 0; }
export const comparator: Block = {
  ...diode((r, _i, k) => outOf(r, k)), seated: (r, x, y, z, i, k) => { if (shouldOn(r, x, y, z, i)) r.schedule(k, 1); },
  changed: (r, x, y, z, i, k) => { if (!r.waits(k, i.n) && !r.thisTick.has(k) && (output(r, x, y, z, i) !== outOf(r, k) || on(i) !== shouldOn(r, x, y, z, i))) r.schedule(k, 2, first(r, x, y, z, i) ? -1 : 0); },
  tick: (r, x, y, z, i, k) => { // refreshOutputState
    const o = output(r, x, y, z, i), old = outOf(r, k); r.out.set(k, o); if (old === o && i.p.mode !== 'compare') return;
    const should = shouldOn(r, x, y, z, i); if (on(i) !== should) r.setState(x, y, z, i, { powered: String(should) }); else { r.changed.add(k); r.front(x, y, z, i.p.facing as Dir); }
  },
  switched: (r, _x, _y, _z, _i, k) => { r.shape(k); r.tickAt(k); }, // useWithoutItem (сменили режим): флаг 2, выход пересчитывается сразу, сохранённый выход — тот же
};
