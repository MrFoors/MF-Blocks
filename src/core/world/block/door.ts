// Дверь (DoorBlock), люк (TrapDoorBlock), калитка (FenceGateBlock): открывает и закрывает сигнал; соседи не узнают (флаг 2)
import { quiet, type Block } from './block.ts';

export const door: Block = {
  notify: quiet, clicked: () => true, // рукой — флаги 2 и 10: соседи не узнают (поршень под квази-сигналом рядом не проснётся)
  changed: (r, x, y, z, i) => { // обе половины — вместе
    const oy = y + (i.p.half === 'lower' ? 1 : -1), sg = r.hasNeighborSignal(x, y, z) || r.hasNeighborSignal(x, oy, z); if (sg === (i.p.powered === 'true')) return;
    const v = { powered: String(sg), open: String(sg) }; r.setState(x, y, z, i, v); const o = r.of(r.get(x, oy, z)); if (o?.n === i.n) r.setState(x, oy, z, o, v);
  },
  shaped: (r, x, y, z, i, _k, d, s) => { const o = r.of(r.get(x, y + 1, z)); if (d === 'up' && i.p.half === 'lower' && !(o?.n === i.n && o.p.half === 'upper')) { r.onBreak?.(x, y, z, s); r.setBlockAndUpdate(x, y, z, null); } }, // верх сломали — пропадает и низ
};
export const hatch: Block = { notify: quiet, clicked: () => true, changed: (r, x, y, z, i) => { const sg = r.hasNeighborSignal(x, y, z); if (sg !== (i.p.powered === 'true')) r.setState(x, y, z, i, { powered: String(sg), open: String(sg) }); } };
