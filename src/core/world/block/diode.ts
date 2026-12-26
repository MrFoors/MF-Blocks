// Общее у повторителя и компаратора (DiodeBlock)
import type { Redstone } from '../redstone.ts';
import { CCW, CW, OPP, next, type Block, type Dir, type Info } from './block.ts';
import { powerOf } from './wire.ts';

/** getInputSignal: сила сзади */
export function input(r: Redstone, x: number, y: number, z: number, i: Info) { const f = i.p.facing as Dir, c = next(x, y, z, f), v = r.signal(...c, f); return v >= 15 ? v : Math.max(v, powerOf(r, r.get(...c))); }
/** getAlternateSignal: сила сбоку */
export function alternate(r: Redstone, x: number, y: number, z: number, i: Info) { const cw = CW[i.p.facing], ccw = CCW[i.p.facing], only = i.n === 'repeater'; return Math.max(r.control(...next(x, y, z, cw), cw, only), r.control(...next(x, y, z, ccw), ccw, only)); }
/** shouldPrioritize: впереди другой такой же, не навстречу */
export function first(r: Redstone, x: number, y: number, z: number, i: Info) { const o = OPP[i.p.facing as Dir], s = r.of(r.get(...next(x, y, z, o))); return !!s?.b.diode && s.p.facing !== o; }
const front = (r: Redstone, x: number, y: number, z: number, i: Info) => r.front(x, y, z, i.p.facing as Dir);
/** signal — выход вперёд; сменился — узнают клетка спереди и её соседи (updateNeighborsInFront) */
export const diode = (out: (r: Redstone, i: Info, k: string) => number): Block => {
  const signal: Block['signal'] = (r, i, k, dir) => i.p.powered === 'true' && i.p.facing === dir ? out(r, i, k) : 0;
  return { numb: true, diode: true, side: true, signal, direct: signal, notify: front, placed: front, removed: front, clicked: front };
};
