// Полка (ShelfBlock, SideChainPartBlock): запитанные полки одной стороны — в цепочку до трёх
import { str } from '../blocks.ts';
import type { Container } from '../containers.ts';
import type { Redstone } from '../redstone.ts';
import { CCW, CW, K, next, type Block, type Dir } from './block.ts';
import { container } from './container.ts';

const isShelf = (n: string) => /^[a-z_]+_shelf$/.test(n);
/** setBlockAndUpdate: onPlace — внутри смены блока, раньше оповещения соседей */
function set(r: Redstone, x: number, y: number, z: number, s: string) {
  const k = K(x, y, z), old = r.get(x, y, z); if (old === s) return; r.write(k, s); link(r, x, y, z, s, old); r.multi(x, y, z); r.forOutput(x, y, z, s); r.shape(k);
}
/** сосед для цепочки: часть цепочки (side_chain), если полка запитана и смотрит туда же, иначе null */
function part(r: Redstone, x: number, y: number, z: number, f: string) { const i = r.of(r.get(x, y, z)); return i && isShelf(i.n) && i.p.powered === 'true' && i.p.facing === f ? i.p.side_chain : null; }
/** getAllBlocksConnectedTo: сколько полок в цепочке с этой (влево и вправо, не дальше 2 шагов) */
function chain(r: Redstone, x: number, y: number, z: number) {
  const i = r.of(r.get(x, y, z)); if (!i || !isShelf(i.n) || i.p.powered !== 'true') return 0; const f = i.p.facing; let n = 1;
  for (const [d, end] of [[CW[f], 'left'], [CCW[f], 'right']] as [Dir, string][]) for (let st = 1; st < 3; st++) { const p = part(r, ...next(x, y, z, d, st), f); if (p === 'center' || p === end) n++; if (p !== 'center') break; }
  return n;
}
function setPart(r: Redstone, x: number, y: number, z: number, p: string) { const i = r.of(r.get(x, y, z)); if (i && i.p.side_chain !== p) set(r, x, y, z, str(i.n, { ...i.p, side_chain: p })); }
/** onPlace: запитали — пристроиться к цепочкам слева и справа (если вместе не больше трёх); погасла — соседи отцепляются */
function link(r: Redstone, x: number, y: number, z: number, s: string, old: string | undefined) {
  const i = r.of(s)!, f = i.p.facing, L = next(x, y, z, CW[f]), R = next(x, y, z, CCW[f]), lp = part(r, ...L, f), rp = part(r, ...R, f);
  if (i.p.powered !== 'true') { // updateNeighborsAfterPoweringDown
    if (lp !== null) setPart(r, ...L, lp === 'right' || lp === 'center' ? 'right' : 'unconnected'); if (rp !== null) setPart(r, ...R, rp === 'center' || rp === 'left' ? 'left' : 'unconnected'); return;
  }
  const o = old ? r.of(old) : null; if (i.p.side_chain !== 'unconnected' || o && isShelf(o.n) && o.p.powered === 'true' && o.p.side_chain !== 'unconnected') return; // isBeingUpdatedByNeighbor: уже в цепочке или была в ней
  const left = lp !== null ? chain(r, ...L) : 0, right = rp !== null ? chain(r, ...R) : 0; let self = 'unconnected', cur = 1;
  if (left > 0 && cur + left <= 3) { self = 'right'; setPart(r, ...L, lp === 'unconnected' || lp === 'left' ? 'left' : 'center'); cur += left; }
  if (right > 0 && cur + right <= 3) { self = self === 'right' ? 'center' : 'left'; setPart(r, ...R, rp === 'unconnected' || rp === 'right' ? 'right' : 'center'); }
  setPart(r, x, y, z, self);
}
export const shelf: Block = {
  ...container,
  changed: (r, x, y, z, i) => { const sg = r.hasNeighborSignal(x, y, z); if (sg !== (i.p.powered === 'true')) set(r, x, y, z, str(i.n, { ...i.p, powered: String(sg), ...(sg ? {} : { side_chain: 'unconnected' }) })); },
  analog: (r, x, y, z, i, _s, f) => { if (f && f !== i.p.facing) return 0; let n = 0; for (const t of (r.data(x, y, z) as Container | undefined)?.Items || []) if (t.count > 0 && t.Slot < 3) n |= 1 << t.Slot; return n; }, // биты занятых слотов, только сзади
};
