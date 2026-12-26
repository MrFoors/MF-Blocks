// Контейнеры: число для компаратора — заполненность слотов (AbstractContainerMenu.getRedstoneSignalFromContainer); убрали — компараторы рядом узнают (Containers.updateNeighboursAfterDestroy)
import { str } from '../blocks.ts';
import { chestPartner, containerSignal, slotsOf, type Container } from '../containers.ts';
import { opens } from './daylight.ts';
import type { Redstone } from '../redstone.ts';
import { AXIS, CCW, CW, next, type Block } from './block.ts';

const part = (r: Redstone, x: number, y: number, z: number, s: string) => ({ size: slotsOf(s), items: (r.data(x, y, z) as Container | undefined)?.Items || [] });
export const container: Block = { analog: (r, x, y, z, _i, s) => containerSignal([part(r, x, y, z, s)]), removed: (r, x, y, z, _i, _k, s) => r.forOutput(x, y, z, s) };
/** ChestBlock.combine (getContainer): сверху проводящий блок — сундука «нет» (0); пара — обе половины, правая первой */
export const chest: Block = {
  ...container,
  analog: (r, x, y, z, i, s) => {
    const shut = (X: number, Z: number) => r.conductor(r.get(X, y + 1, Z)), one = () => containerSignal([part(r, x, y, z, s)]); if (shut(x, z)) return 0; const d = chestPartner(s); if (!d) return one();
    const X = x + d[0], Z = z + d[1], ns = r.get(X, y, Z), j = r.of(ns); if (!ns || !j || j.n !== i.n || j.p.type === 'single' || j.p.type === i.p.type || j.p.facing !== i.p.facing) return one();
    if (shut(X, Z)) return 0; const me = part(r, x, y, z, s), other = part(r, X, y, Z, ns); return containerSignal(i.p.type === 'right' ? [me, other] : [other, me]);
  },
};
/** сундук-ловушка */
export const trappedChest = (): Block => ({ ...pairedChest, side: true, signal: (r, _i, k) => opens(r, k), direct: (r, _i, k, dir) => dir === 'up' ? opens(r, k) : 0, tick: (r, x, y, z) => r.recount?.(x, y, z) });
/** ChestBlock.updateShape: половина пары пропала — одиночный; флаг без 1 */
export const pairedChest: Block = {
  ...chest,
  shaped: (r, x, y, z, i, k, d) => { const t = i.p.type; if (AXIS[d] === 'y' || t !== 'left' && t !== 'right' || (t === 'left' ? CW : CCW)[i.p.facing] !== d || r.of(r.get(...next(x, y, z, d)))?.n === i.n) return; r.setQuiet(k, str(i.n, { ...i.p, type: 'single' })); },
};
