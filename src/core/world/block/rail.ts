// Рельсы: развилка (RailBlock), с питанием и активирующие (PoweredRailBlock), нажимные (DetectorRailBlock). Форма при постановке — ../rails.ts
import { str } from '../blocks.ts';
import { railLinks, switchRail } from '../rails.ts';
import type { Redstone } from '../redstone.ts';
import { K, SOURCE, type Block, type Info } from './block.ts';

const on = (i: Info) => i.p.powered === 'true';
/** BaseRailBlock.affectNeighborsAfterRemoval */
const gone: Block['removed'] = (r, x, y, z, i) => { if (i.p.shape.startsWith('ascending')) r.multi(x, y + 1, z); r.multi(x, y, z); r.multi(x, y - 1, z); };
/** updateState: рельсы ровно с трёх сторон — от источника сигнала выбирает форму заново */
export const rail: Block = { changed: (r, x, y, z) => { if (SOURCE.test(r.src)) switchRail((a, b, c) => r.get(a, b, c), (a, b, c, v) => r.setBlockAndUpdate(a, b, c, v), [x, y, z], r.hasNeighborSignal(x, y, z)); } };

/** findPoweredRailSignal: следующий рельс по линии (вперёд или назад; на наклоне — вверх или вниз), не дальше 8 */
function find(r: Redstone, x: number, y: number, z: number, i: Info, fwd: boolean, depth: number): boolean {
  if (depth >= 8) return false; let below = true, sh = i.p.shape;
  switch (sh) {
    case 'north_south': z += fwd ? 1 : -1; break;
    case 'east_west': x += fwd ? -1 : 1; break;
    case 'ascending_east': if (fwd) x--; else { x++; y++; below = false; } sh = 'east_west'; break;
    case 'ascending_west': if (fwd) { x--; y++; below = false; } else x++; sh = 'east_west'; break;
    case 'ascending_north': if (fwd) z++; else { z--; y++; below = false; } sh = 'north_south'; break;
    case 'ascending_south': if (fwd) { z++; y++; below = false; } else z--; sh = 'north_south'; break;
  }
  return same(r, x, y, z, i.n, fwd, depth, sh) || (below && same(r, x, y - 1, z, i.n, fwd, depth, sh));
}
function same(r: Redstone, x: number, y: number, z: number, n: string, fwd: boolean, depth: number, dir: string): boolean {
  const j = r.of(r.get(x, y, z)); if (j?.n !== n) return false; const m = j.p.shape;
  if (dir === 'east_west' && (m === 'north_south' || m === 'ascending_north' || m === 'ascending_south')) return false;
  if (dir === 'north_south' && (m === 'east_west' || m === 'ascending_east' || m === 'ascending_west')) return false;
  return on(j) && (r.hasNeighborSignal(x, y, z) || find(r, x, y, z, j, fwd, depth + 1));
}
export const poweredRail: Block = {
  removed: gone,
  changed: (r, x, y, z, i) => { // сменилось — setBlockAndUpdate, потом блок под рельсом (и над наклонным)
    const should = r.hasNeighborSignal(x, y, z) || find(r, x, y, z, i, true, 0) || find(r, x, y, z, i, false, 0); if (should === on(i)) return;
    r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, powered: String(should) })); r.multi(x, y - 1, z); if (i.p.shape.startsWith('ascending')) r.multi(x, y + 1, z);
  },
};

/** getSearchBB */
const box = (x: number, y: number, z: number) => [x + .2, y, z + .2, x + .8, y + .8, z + .8];
/** checkPressed: есть вагонетка — powered (setBlockAndUpdate), соединённые рельсы узнают, соседи свои и блока под ним; нажат — проверка снова через 20 тиков;
 *  компараторы перечитывают (updateNeighbourForOutputSignal) при каждой проверке */
function check(r: Redstone, x: number, y: number, z: number, i: Info) {
  const has = (r.carts?.(box(x, y, z)).count ?? 0) > 0;
  if (has !== on(i)) {
    const ns = str(i.n, { ...i.p, powered: String(has) }); r.setBlockAndUpdate(x, y, z, ns);
    for (const [X, Y, Z] of railLinks((a, b, c) => r.get(a, b, c) ?? undefined, [x, y, z], ns)) r.queueAt(K(X, Y, Z)); r.multi(x, y, z); r.multi(x, y - 1, z);
  }
  if (has) r.schedule(K(x, y, z), 20); r.forOutput(x, y, z, r.get(x, y, z));
}
export const detectorRail: Block = {
  signal: (_r, i) => on(i) ? 15 : 0, direct: (_r, i, _k, dir) => dir === 'up' && on(i) ? 15 : 0, removed: gone, placed: check /* вагонетка уже на нём */,
  tick: (r, x, y, z, i) => { if (on(i)) check(r, x, y, z, i); }, inside: (r, x, y, z, i) => { if (!on(i)) check(r, x, y, z, i); },
  analog: (r, x, y, z, i) => on(i) ? r.carts?.(box(x, y, z)).fill ?? 0 : 0, // заполненность вагонетки на нём
};
