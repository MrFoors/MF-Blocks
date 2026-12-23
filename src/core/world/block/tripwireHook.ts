// Крюк растяжки (TripWireHookBlock)
import { str } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';
import { K, OPP, P, next, type Block, type Dir, type Info } from './block.ts';

/** notifyNeighbors: сам и блок, на котором висит */
function notify(r: Redstone, x: number, y: number, z: number, f: Dir) { r.src = 'tripwire_hook'; r.multi(x, y, z); r.multi(...next(x, y, z, OPP[f])); }
/** calculateState: натянута ли нить до второго крюка (до 41 клетки), тронута ли — оба крюка и нить.
 *  pre — что было до правки: в игре onPlace нити идёт раньше подгонки форм соседей, крюк видит соседние нити ещё старыми и записывает
 *  их такими (соединение с новой нитью у дальней соседки теряется — как в игре) */
export function measure(r: Redstone, k: string, s: string, destroyed: boolean, canUpdate: boolean, source: number, sourceState: string | null, pre?: Map<string, string | null>) {
  const [x, y, z] = P(k), hook = r.of(s)!, f = hook.p.facing as Dir, was = hook.p.attached === 'true', wires: (Info | null)[] = []; let attached = !destroyed, powered = false, far = 0;
  for (let n = 1; n < 42; n++) {
    const c = next(x, y, z, f, n), pk = pre && K(...c); let w = r.of(pk && pre!.has(pk) && n !== source ? pre!.get(pk) || undefined : r.get(...c));
    if (w?.n === 'tripwire_hook') { if (w.p.facing === OPP[f]) far = n; break; }
    if (w?.n !== 'tripwire' && n !== source) { wires[n] = null; attached = false; continue; }
    if (n === source && sourceState) w = r.of(sourceState);
    const armed = w!.p.disarmed !== 'true'; powered ||= armed && w!.p.powered === 'true'; wires[n] = w; if (n === source) { r.schedule(k, 10); attached &&= armed; }
  }
  attached &&= far > 1; powered &&= attached; const state = (face: Dir) => str('tripwire_hook', { attached: String(attached), facing: face, powered: String(powered) });
  if (far > 0) {
    const c = next(x, y, z, f, far); r.setBlockAndUpdate(...c, state(OPP[f])); notify(r, ...c, OPP[f]);
    if (r.of(r.get(x, y, z))?.n !== 'tripwire_hook') { if (attached || powered) measure(r, k, state(f), true, false, -1, null); if (powered) notify(r, x, y, z, f); return; }
  }
  if (!destroyed) { r.setBlockAndUpdate(x, y, z, state(f)); if (canUpdate) notify(r, x, y, z, f); }
  if (was !== attached) for (let n = 1; n < far; n++) { const w = wires[n]; if (!w) continue; const c = next(x, y, z, f, n), cur = r.of(r.get(...c))?.n; if (cur === 'tripwire' || cur === 'tripwire_hook') r.setBlockAndUpdate(...c, str(w.n, { ...w.p, attached: String(attached) })); }
}
export const tripwireHook: Block = {
  signal: (_r, i) => i.p.powered === 'true' ? 15 : 0, direct: (_r, i, _k, dir) => i.p.powered === 'true' && i.p.facing === dir ? 15 : 0, // сильный — в блок, на котором висит
  tick: (r, x, y, z, _i, k) => measure(r, k, r.get(x, y, z)!, false, true, -1, null),
  removed: (r, x, y, z, i, k, s) => { const on = i.p.powered === 'true'; if (!on && i.p.attached !== 'true') return; measure(r, k, s, true, false, -1, null); if (on) notify(r, x, y, z, i.p.facing as Dir); },
};
