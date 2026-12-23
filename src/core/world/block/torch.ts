// Факел редстоуна (RedstoneTorchBlock, RedstoneWallTorchBlock): гаснет, если заряжен блок, к которому приделан; часто мигал — перегорает
import type { Redstone } from '../redstone.ts';
import { OPP, around, next, type Block, type Dir, type Info } from './block.ts';

const lit = (i: Info) => i.p.lit === 'true';
const powered = (r: Redstone, x: number, y: number, z: number, i: Info) => { const o = i.n === 'redstone_torch' ? 'down' : OPP[i.p.facing as Dir]; return r.hasSignal(...next(x, y, z, o), o); };
const base: Block = {
  side: true, notify: (r, x, y, z, i, k) => { around(r, x, y, z, i, k); r.multi(x, y, z); }, placed: around, removed: around, clicked: around,
  changed: (r, x, y, z, i, k) => { if (lit(i) === powered(r, x, y, z, i) && !r.thisTick.has(k)) r.schedule(k, 2); },
  tick: (r, x, y, z, i, k) => {
    const sg = powered(r, x, y, z, i), t = r.toggles; while (t.length && r.time - t[0].t > 60) t.shift(); // 8 переключений за 60 тиков
    const often = (add: boolean) => { if (add) t.push({ k, t: r.time }); return t.filter(q => q.k === k).length >= 8; };
    // гаснет (setBlockAndUpdate — соседи узнают сразу, до проверки выгорания); перегорел — тик через 8 с. Если сосед уже поставил
    // факелу тик (провод от факела вернулся в его блок), второй тик не ставится — факел ждёт обновления рядом (MC-120938, как в игре)
    if (lit(i)) { if (sg) { r.setState(x, y, z, i, { lit: 'false' }); if (often(true)) { r.onBurnout?.(x, y, z); r.schedule(k, 160); } } }
    else if (!sg && !often(false)) r.setState(x, y, z, i, { lit: 'true' });
  },
};
const make = (from: (i: Info, dir: Dir) => boolean): Block => { const signal: Block['signal'] = (_r, i, _k, dir) => lit(i) && from(i, dir) ? 15 : 0; return { ...base, signal, direct: (r, i, k, dir) => dir === 'down' ? signal(r, i, k, dir) : 0 }; };
export const torch = make((_i, dir) => dir !== 'up');
export const wallTorch = make((i, dir) => i.p.facing !== dir);
