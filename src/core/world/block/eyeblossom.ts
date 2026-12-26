// Глазалия (EyeblossomBlock): ночью раскрыта, днём закрыта. Меняется случайным тиком (../aging.ts), и волной: каждая такая же в 3 клетках — чуть позже, чем дальше, тем позже
import type { Dice } from '../aging.ts';
import type { Block, Info } from './block.ts';

type Field = { get: (x: number, y: number, z: number) => string | null | undefined, set: (x: number, y: number, z: number, s: string) => void, wait: (x: number, y: number, z: number, delay: number) => void, dice: () => Pick<Dice, 'int' | 'double'> };
const parts = (from: number, to: number) => { const out: number[][] = []; for (let a = from; a <= to; a = (a >> 4) + 1 << 4) out.push([a, Math.min(to, a | 15)]); return out; };
/** tryChangingState: night — пора ли раскрыться; true — сменилась */
export function turn(f: Field, x: number, y: number, z: number, night: boolean): 'open' | 'close' | null {
  const s = f.get(x, y, z), n = s?.replace(/^minecraft:|\[.*$/g, ''), pot = n?.startsWith('potted_') ? 'potted_' : ''; if (!s || !n || (n === pot + 'open_eyeblossom') === night) return null;
  const r = f.dice(); f.set(x, y, z, `minecraft:${pot}${night ? 'open' : 'closed'}_eyeblossom`); for (let i = 0; i < 4; i++) r.double(); // искра
  if (!pot) for (const [x0, x1] of parts(x - 3, x + 3)) for (const [z0, z1] of parts(z - 3, z + 3)) for (const [y0, y1] of parts(y - 2, y + 2)) // по кускам 16×16×16, как игра
    for (let b = y0; b <= y1; b++) for (let c = z0; c <= z1; c++) for (let a = x0; a <= x1; a++) if (f.get(a, b, c) === s) { const d = Math.sqrt((a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2), lo = Math.trunc(d * 5); f.wait(a, b, c, lo + r.int(Math.trunc(d * 10) - lo + 1)); }
  return night ? 'open' : 'close';
}
export const eyeblossom: Block = { tick: (r, x, y, z, _i: Info) => { if (r.night) { const t = turn({ get: (a, b, c) => r.get(a, b, c), set: (a, b, c, s) => r.setBlockAndUpdate(a, b, c, s), wait: (a, b, c, d) => r.schedule(`${a},${b},${c}`, d), dice: () => r.bloomDice?.(x, y, z) ?? { int: n => Math.floor(Math.random() * n), double: Math.random } }, x, y, z, r.night(x, y, z)); if (t) r.onBloom?.(x, y, z, t, false); } } };
