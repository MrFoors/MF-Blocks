// Нить (TripWireBlock)
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { AXIS, K, OPP, next, type Block, type Info } from './block.ts';
import { measure } from './tripwireHook.ts';

const on = (i: Info) => i.p.powered === 'true';
/** updateSource: нить поставили, убрали или нажали — крюки по линии на юг и на запад пересчитывают натяжение; pre — что было до правки */
function tell(r: Redstone, x: number, y: number, z: number, s: string, pre?: Map<string, string | null>) {
  for (const d of ['south', 'west'] as const) for (let n = 1; n < 42; n++) {
    const c = next(x, y, z, d, n), b = r.of(r.get(...c)); if (b?.n === 'tripwire_hook') { if (b.p.facing === OPP[d]) measure(r, K(...c), r.get(...c)!, false, true, n, s, pre); break; } if (b?.n !== 'tripwire') break;
  }
}
/** checkPressed: powered (setBlockAndUpdate), крюки пересчитывают; нажата — проверка через 10, отпустили — через 1 */
function press(r: Redstone, x: number, y: number, z: number, i: Info, now: boolean) {
  if (now !== on(i)) { const ns = str(i.n, { ...i.p, powered: String(now) }); r.setBlockAndUpdate(x, y, z, ns); tell(r, x, y, z, ns); }
  if (now) r.schedule(K(x, y, z), 10); else if (on(i)) r.schedule(K(x, y, z), 1);
}
export const tripwire: Block = {
  placed: (r, x, y, z, _i, _k, s, pre) => tell(r, x, y, z, s, pre), removed: (r, x, y, z, i, _k, _s, pre) => tell(r, x, y, z, str(i.n, { ...i.p, powered: 'true' }), pre),
  tick: (r, x, y, z, i) => { if (on(i)) press(r, x, y, z, i, (r.entityCount?.(i.p.attached === 'true' ? [x, y + 1 / 16, z, x + 1, y + 2.5 / 16, z + 1] : [x, y, z, x + 1, y + .5, z + 1], false) ?? 0) > 0); },
  inside: (r, x, y, z, i, k) => { if (!on(i) && !r.waits(k, i.n)) press(r, x, y, z, i, true); },
  shaped: (r, x, y, z, i, k, d) => { // соединение с соседом сбоку: к нити и к крюку, который смотрит на неё; флаг без 1 — соседи не узнают
    if (AXIS[d] === 'y') return; const t = r.of(r.get(...next(x, y, z, d))), c = String(t?.n === 'tripwire' || t?.n === 'tripwire_hook' && t.p.facing === OPP[d]); if (i.p[d] !== c) r.setQuiet(k, str(i.n, { ...i.p, [d]: c }));
  },
};
